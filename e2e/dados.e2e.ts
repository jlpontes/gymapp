import { expect, test, type Page } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { strFromU8, unzipSync, zipSync } from 'fflate'
import { failOnErrors, fixture, fixtureText, openApp, readDb } from './helpers.ts'

const BACKUPS = [
  'backup-formato1-app-v1.json',
  'backup-formato1-app-v2.json',
  'backup-formato2-app-v3.json',
  'backup-formato3-app-v4.json',
]

for (const name of BACKUPS) {
  test(`importar ${name} com prévia e Mesclar`, async ({ page }) => {
    const noErrors = failOnErrors(page)
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.locator('input[type=file]').setInputFiles(fixture(name))
    // prévia antes de mudar qualquer coisa
    await expect(page.getByText(/Arquivo:.*5 treinos/)).toBeVisible()
    await expect(page.getByText(/Neste iPhone:.*0 treinos/)).toBeVisible()
    expect((await readDb(page)).sessions).toHaveLength(0)

    await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
    await expect(page.getByText('Backup mesclado: agora são 5 treinos.')).toBeVisible()
    await expect(page.getByText('Antes de mesclar um backup')).toBeVisible()

    // sobrevive a fechar e abrir o app
    await page.reload()
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await expect(page.getByText(/Neste app:\s*5 treinos/)).toBeVisible()
    const db = await readDb(page)
    expect(db.schema).toBe(3)
    expect(db.sessions).toHaveLength(5)
    noErrors()
  })
}

test('importar arquivo que não é backup não altera nada', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"workouts": 3') })
  await expect(page.getByText(/Não deu para ler o arquivo.*Nada foi alterado/)).toBeVisible()
  noErrors()
})

test('dados antigos do localStorage (app v1) migram ao abrir, com o treino em andamento', async ({ page }) => {
  const noErrors = failOnErrors(page)
  const legacy = fixtureText('backup-formato1-app-v1.json')
  const original = JSON.parse(legacy)
  // simula um iPhone que ainda tem os dados da v1 e nunca abriu a versão nova
  await page.addInitScript((raw) => {
    if (!localStorage.getItem('gymapp:v1')) localStorage.setItem('gymapp:v1', raw)
  }, legacy)
  await page.goto('./')

  // o treino C que estava em andamento continua aberto
  await expect(page.getByRole('heading', { name: original.active.workoutName })).toBeVisible()
  const db = await readDb(page)
  expect(db.schema).toBe(3)
  expect(db.sessions.map((s) => s.id).sort()).toEqual(original.sessions.map((s: { id: string }) => s.id).sort())
  expect(db.active.id).toBe(original.active.id)
  // a chave antiga continua guardada, intacta
  expect(db.legacy).toBe(legacy)
  noErrors()
})

/**
 * O navegador de teste consegue guardar foto (Blob) no IndexedDB? A sessão anônima do WebKit do
 * Playwright não consegue (o Safari em aba privada também não); o app instalado no iPhone consegue.
 */
const blobsInIndexedDb = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const req = indexedDB.open('teste-blob')
        req.onupgradeneeded = () => req.result.createObjectStore('x')
        req.onerror = () => resolve(false)
        req.onsuccess = () => {
          const tx = req.result.transaction('x', 'readwrite')
          tx.objectStore('x').put(new Blob(['ok'], { type: 'text/plain' }), 'k')
          tx.oncomplete = () => { req.result.close(); resolve(true) }
          tx.onerror = () => { req.result.close(); resolve(false) }
          tx.onabort = () => { req.result.close(); resolve(false) }
        }
      }),
  )

/** Põe fotos direto no banco do app (como se tivessem sido tiradas no iPhone). */
async function seedPhotos(page: Page, photos: { id: string; date: number; pose: string; color: string }[]) {
  test.skip(!(await blobsInIndexedDb(page)), 'este navegador de teste não guarda fotos no IndexedDB (WebKit anônimo); no iPhone instalado guarda')
  await page.evaluate(async (list) => {
    const rows = await Promise.all(
      list.map(async (p) => {
        const c = new OffscreenCanvas(30, 40)
        const g = c.getContext('2d')!
        g.fillStyle = p.color
        g.fillRect(0, 0, 30, 40)
        return { id: p.id, date: p.date, pose: p.pose, w: 30, h: 40, blob: await c.convertToBlob({ type: 'image/jpeg' }) }
      }),
    )
    await new Promise<void>((resolve, reject) => {
      const req = indexedDB.open('gymapp')
      req.onerror = () => reject(req.error)
      req.onsuccess = () => {
        const tx = req.result.transaction('photos', 'readwrite')
        for (const r of rows) tx.objectStore('photos').put(r)
        tx.oncomplete = () => { req.result.close(); resolve() }
        // o erro vem no pedido (tx.error ainda é null enquanto o evento de erro corre)
        tx.onerror = (e) => reject((e.target as IDBRequest).error ?? tx.error)
      }
    })
  }, photos)
}

/** Id e tamanho das fotos guardadas no banco do app. */
const readPhotos = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<{ id: string; size: number }[]>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const get = req.result.transaction('photos').objectStore('photos').getAll()
          get.onsuccess = () => {
            req.result.close()
            resolve((get.result as { id: string; blob: Blob }[]).map((p) => ({ id: p.id, size: p.blob.size })).sort((a, b) => a.id.localeCompare(b.id)))
          }
        }
      }),
  )

/**
 * Planilha de compartilhamento do iPhone de mentira: guarda o arquivo em vez de abrir a planilha.
 * `refuseFirst`: o primeiro pedido é recusado como o Safari faz quando preparar o arquivo demorou (NotAllowedError).
 */
async function fakeShareSheet(page: Page, refuseFirst = false) {
  await page.addInitScript((refuse) => {
    let calls = 0
    const w = window as unknown as { __shared?: File[] }
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => true })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: { files: File[] }) => {
        if (refuse && calls++ === 0) throw new DOMException('precisa de um toque', 'NotAllowedError')
        w.__shared = data.files
      },
    })
  }, refuseFirst)
}

/** Sem planilha de compartilhamento: o app baixa o arquivo. */
async function noShareSheet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined })
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
  })
}

/** Arquivo que o app mandou para a planilha de compartilhamento. */
async function sharedFile(page: Page) {
  const f = await page.evaluate(async () => {
    const file = (window as unknown as { __shared?: File[] }).__shared?.[0]
    return file ? { name: file.name, bytes: Array.from(new Uint8Array(await file.arrayBuffer())) } : null
  })
  if (!f) throw new Error('nada foi compartilhado')
  return { name: f.name, buffer: Buffer.from(f.bytes) }
}

/** "Apagar o app": some o banco inteiro e o que estava no localStorage. */
async function wipe(page: Page) {
  await page.goto('./manifest.webmanifest')
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        localStorage.clear()
        const req = indexedDB.deleteDatabase('gymapp')
        req.onsuccess = req.onerror = req.onblocked = () => resolve()
      }),
  )
  await openApp(page)
}

test('backup completo: exportar ZIP, apagar tudo, importar o ZIP e as fotos voltam', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await fakeShareSheet(page, true)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText('Backup mesclado: agora são 5 treinos.')).toBeVisible()
  // depois de restaurar, o último backup é a data do arquivo, não "nunca"
  await expect(page.getByText(/Último backup: nunca/)).toHaveCount(0)

  const now = Date.now()
  await seedPhotos(page, [
    { id: 'foto-frente', date: now - 40 * 86_400_000, pose: 'front', color: '#c33' },
    { id: 'foto-lado', date: now - 40 * 86_400_000, pose: 'side', color: '#3c3' },
  ])
  await page.reload()
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText('2 fotos ainda não estão em nenhum backup.')).toBeVisible()
  const before = await readPhotos(page)
  expect(before).toHaveLength(2)

  await page.getByRole('button', { name: 'Backup completo (com fotos)' }).click()
  // o iPhone pediu outro toque (preparar o arquivo demorou): o botão muda para "Salvar arquivo"
  await page.getByRole('button', { name: /^Salvar arquivo/ }).click()
  await expect(page.getByText('Tudo o que está neste iPhone já está num backup.')).toBeVisible()
  const shared = await sharedFile(page)
  expect(shared.name).toMatch(/^gymapp-backup-completo-\d{4}-\d{2}-\d{2}\.zip$/)
  const zipPath = test.info().outputPath(shared.name)
  writeFileSync(zipPath, shared.buffer)

  // o ZIP tem o backup.json (importável sozinho) e as fotos com manifesto
  const files = unzipSync(readFileSync(zipPath))
  expect(JSON.parse(strFromU8(files['backup.json'])).sessions).toHaveLength(5)
  const manifest = JSON.parse(strFromU8(files['fotos/manifesto.json']))
  expect(manifest.photos.map((p: { id: string }) => p.id).sort()).toEqual(['foto-frente', 'foto-lado'])

  // iPhone novo
  await wipe(page)
  expect((await readDb(page)).sessions).toHaveLength(0)
  expect(await readPhotos(page)).toEqual([])

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(zipPath)
  await expect(page.getByText(/Arquivo \(backup completo\):.*5 treinos.*2 fotos/)).toBeVisible()
  await expect(page.getByText('2 fotos novas serão acrescentadas.')).toBeVisible()
  expect(await readPhotos(page)).toEqual([]) // prévia: nada mudou ainda
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText('Backup mesclado: agora são 5 treinos. 2 fotos acrescentadas.')).toBeVisible()
  expect(await readPhotos(page)).toEqual(before)
  expect((await readDb(page)).sessions).toHaveLength(5)
  await expect(page.getByText('Tudo o que está neste iPhone já está num backup.')).toBeVisible()

  // importar de novo não duplica
  await page.locator('input[type=file]').setInputFiles(zipPath)
  await expect(page.getByText('Todas as fotos do arquivo já estão neste iPhone.')).toBeVisible()
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText('Backup mesclado: agora são 5 treinos.')).toBeVisible()
  expect(await readPhotos(page)).toEqual(before)

  // as fotos aparecem em Progresso › Corpo
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  await expect(page.getByRole('img', { name: 'Frente' })).toBeVisible()
  await expect(page.getByRole('img', { name: 'Lado' })).toBeVisible()
  noErrors()
})

test('backup de uma versão mais nova do app é recusado e nada muda', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const future = { ...JSON.parse(fixtureText('backup-formato3-app-v4.json')), version: 99 }
  await page.locator('input[type=file]').setInputFiles({ name: 'novo.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(future)) })
  await expect(page.getByText(/versão mais nova do GymApp.*Atualize o app.*Nada foi alterado/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Mesclar (recomendado)' })).toHaveCount(0)
  expect((await readDb(page)).sessions).toHaveLength(0)
  noErrors()
})

test('ZIP que não é backup do GymApp: mensagem clara e nada muda', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const zip = Buffer.from(zipSync({ 'fotos/a.jpg': new Uint8Array([0xff, 0xd8, 0xff]) }))
  await page.locator('input[type=file]').setInputFiles({ name: 'fotos.zip', mimeType: 'application/zip', buffer: zip })
  await expect(page.getByText(/não tem o backup\.json.*Nada foi alterado/)).toBeVisible()
  expect((await readDb(page)).sessions).toHaveLength(0)
  noErrors()
})

test('lembrete no Hoje diz o que está em risco, some com "Agora não" e com o backup', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await noShareSheet(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  // os 5 treinos vieram de um arquivo: já estão num backup
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText('Backup mesclado')).toBeVisible()
  // foto tirada há 20 dias, nunca em backup completo
  await seedPhotos(page, [{ id: 'f1', date: Date.now() - 20 * 86_400_000, pose: 'front', color: '#888' }])
  await page.goto('./')
  const discard = page.getByRole('button', { name: 'Descartar treino' })
  if (await discard.isVisible()) {
    // durante o treino o lembrete nunca aparece
    await expect(page.getByText('Hora do backup')).toHaveCount(0)
    await discard.click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
  const card = page.getByRole('region', { name: 'Hora do backup' })
  await expect(card).toContainText('1 foto ainda não está em nenhum backup.')
  await card.getByRole('button', { name: 'Agora não' }).click()
  await expect(card).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Ajustes' })).toBeVisible()
  await expect(card).toHaveCount(0)

  // passados os dias do "Agora não", volta; salvar o backup completo faz sumir de vez
  await page.evaluate(() => localStorage.removeItem('gymapp:backup-depois'))
  await page.reload()
  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Salvar com fotos' }).click()
  await download
  await expect(card).toHaveCount(0)
  noErrors()
})

test('backup com 0 treinos pede confirmação (provavelmente é a cópia errada do app)', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await noShareSheet(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText(/Neste app:\s*0 treinos/)).toBeVisible()
  let downloads = 0
  page.on('download', () => downloads++)
  await page.getByRole('button', { name: 'Exportar backup (JSON)' }).click()
  await expect(page.getByText('Esta cópia do app não tem nenhum treino.')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(page.getByText('Esta cópia do app não tem nenhum treino.')).toHaveCount(0)
  expect(downloads).toBe(0)
  await page.getByRole('button', { name: 'Exportar backup (JSON)' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar mesmo assim' }).click()
  expect((await download).suggestedFilename()).toMatch(/^gymapp-backup-.*\.json$/)

  // com treinos, exporta direto
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText(/Neste app:\s*5 treinos/)).toBeVisible()
  const direct = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar backup (JSON)' }).click()
  await direct
  await expect(page.getByText('Esta cópia do app não tem nenhum treino.')).toHaveCount(0)
  noErrors()
})

test.describe('aberto numa aba do Safari no iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' })

  test('Ajustes avisa que os dados do ícone da Tela de Início ficam separados', async ({ page }) => {
    const noErrors = failOnErrors(page)
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await expect(page.getByText(/Os dados do app na Tela de Início ficam separados: para fazer backup dos seus treinos, abra pelo ícone/)).toBeVisible()
    noErrors()
  })
})

test('no app instalado (fora do iPhone ou na Tela de Início) não há aviso de Safari', async ({ page }) => {
  // o projeto WebKit simula um iPhone: aqui ele finge estar aberto pelo ícone da Tela de Início
  await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }))
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText(/Você abriu pelo Safari/)).toHaveCount(0)
})
