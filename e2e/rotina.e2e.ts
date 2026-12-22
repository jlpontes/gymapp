import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, openApp, readDb, restoreSampleBackup } from './helpers.ts'

const names = (page: Page) => page.locator('[data-drag-handle]').locator('xpath=../..').locator('span.truncate').allTextContents()

/** Ordem das fichas já gravada no banco do app. */
const savedOrder = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const get = req.result.transaction('kv', 'readonly').objectStore('kv').get('workouts')
          get.onsuccess = () => { req.result.close(); resolve(((get.result?.value ?? []) as { name: string }[]).map((w) => w.name)) }
          get.onerror = () => reject(get.error)
        }
      }),
  )

async function openFichas(page: Page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Rotina' }).click()
  await expect(page.getByText('Treino C — Costas, Ombros e Braços', { exact: true })).toBeVisible()
}

test('arrastar a ficha C para o topo muda a ordem e o próximo treino', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  const handles = page.locator('[data-drag-handle]')
  await expect(handles).toHaveCount(3)
  const from = (await handles.nth(2).boundingBox())!
  const to = (await handles.nth(0).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, to.y - 10, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => names(page)).toEqual(['Treino C — Costas, Ombros e Braços', 'Treino A — Ombros e Tronco', 'Treino B — Pernas e Braços'])

  // a ordem nova vale depois de recarregar e define o próximo treino
  // (espera a gravação automática chegar ao banco: recarregar antes disso testaria o relógio, não o app)
  await expect.poll(() => savedOrder(page)).toEqual(['Treino C — Costas, Ombros e Braços', 'Treino A — Ombros e Tronco', 'Treino B — Pernas e Braços'])
  await page.reload()
  await expect(page.getByText('Próximo treino')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Treino C — Costas, Ombros e Braços' })).toBeVisible()
  noErrors()
})

test('VoiceOver: botões Mover para cima/baixo reordenam sem arrastar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  // o VoiceOver foca o botão (invisível na tela) e o ativa com dois toques
  const btn = page.getByRole('button', { name: 'Mover Treino A — Ombros e Tronco para baixo' })
  await btn.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => names(page)).toEqual(['Treino B — Pernas e Braços', 'Treino A — Ombros e Tronco', 'Treino C — Costas, Ombros e Braços'])
  noErrors()
})

test('arrastar exercícios dentro da ficha', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
  const handles = page.locator('[data-drag-handle]')
  await expect(handles).toHaveCount(3)
  const from = (await handles.nth(0).boundingBox())!
  const last = (await handles.nth(2).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, last.y + last.height + 40, { steps: 15 })
  await page.mouse.up()
  const order = page.locator('button.block.w-full.rounded-xl p.font-semibold')
  await expect(order.first()).toContainText('Supino Inclinado com Halteres')
  await expect(order.last()).toContainText('Desenvolvimento com Halteres')
  noErrors()
})

/** Volta do editor para a lista (a seta "‹ Fichas" do editor, não a aba Fichas). */
const backToList = (page: Page) => page.getByRole('button', { name: 'Fichas' }).last().click()

// ── Modelos e rotinas (0.5) ────────────────────────────────────────────────────────────

test('duplicar o Treino A: cópia logo abaixo, mesmos exercícios e o histórico continua valendo', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await restoreSampleBackup(page)
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
  await page.getByRole('button', { name: 'Duplicar este treino' }).click()
  await expect(page.getByText('Cópia criada logo abaixo do original', { exact: false })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Nome do treino' })).toHaveValue('Treino A — Ombros e Tronco (cópia)')
  await expect(page.locator('button.block.w-full.rounded-xl p.font-semibold').first()).toContainText('Desenvolvimento com Halteres')
  await backToList(page)
  await expect.poll(() => names(page)).toEqual([
    'Treino A — Ombros e Tronco',
    'Treino A — Ombros e Tronco (cópia)',
    'Treino B — Pernas e Braços',
    'Treino C — Costas, Ombros e Braços',
  ])

  // começar a cópia: o exercício traz o recorde e a sugestão do histórico do original (não começa do zero)
  await page.getByRole('button', { name: 'Hoje', exact: true }).click()
  await page.getByRole('button', { name: 'Treino A — Ombros e Tronco (cópia)' }).click()
  await page.getByRole('button', { name: /^Estou bem/ }).click()
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  const active = (await readDb(page)).active
  expect(active.workoutName).toBe('Treino A — Ombros e Tronco (cópia)')
  expect(active.blocks[0].exercises[0].exerciseId).toBe('ex-desenv-halter')
  expect(active.blocks[0].exercises[0].suggestion?.pr).toBeTruthy()
  noErrors()
})

test('copiar um exercício para outra ficha; a ficha que já tem fica desativada', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
  await page.getByRole('button', { name: 'Copiar para… Desenvolvimento com Halteres' }).click()
  const sheet = page.getByRole('dialog', { name: 'Copiar para qual treino?' })
  await expect(sheet.getByRole('button', { name: /Treino A/ })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Treino B — Pernas e Braços' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByText('Copiado para Treino B — Pernas e Braços (no fim da ficha).')).toBeVisible()

  // de novo: o Treino B já tem, então fica desativado
  await page.getByRole('button', { name: 'Copiar para… Desenvolvimento com Halteres' }).click()
  await expect(sheet.getByRole('button', { name: /^Treino B — Pernas e Braços/ })).toBeDisabled()
  await expect(sheet.getByText('já tem Desenvolvimento com Halteres')).toBeVisible()
  await sheet.getByRole('button', { name: 'Fechar' }).click()

  // a cópia está no fim do Treino B, com o mesmo método (Cluster) e descanso
  await backToList(page)
  await page.getByText('Treino B — Pernas e Braços', { exact: true }).click()
  const last = page.locator('button.block.w-full.rounded-xl').last()
  await expect(last).toContainText('Desenvolvimento com Halteres')
  await expect(last).toContainText('Cluster Set · 3× (2+2+2)')
  noErrors()
})

test('nome repetido: avisa ao renomear uma ficha', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  await page.getByText('Treino B — Pernas e Braços', { exact: true }).click()
  const name = page.getByRole('textbox', { name: 'Nome do treino' })
  await name.fill('treino a — ombros e tronco')
  await expect(page.getByText('Já existe uma ficha com este nome.', { exact: false })).toBeVisible()
  await expect(name).toHaveAttribute('aria-describedby', 'nome-repetido')
  await name.fill('Treino B — Pernas')
  await expect(page.getByText('Já existe uma ficha com este nome.', { exact: false })).toBeHidden()
  noErrors()
})

test('compartilhar a ficha como texto: folha do iPhone ou, sem ela, copiar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await page.addInitScript(() => {
    const w = window as unknown as { shared: unknown[]; copied: string[] }
    w.shared = []
    w.copied = []
    Object.defineProperty(navigator, 'share', { configurable: true, value: async (data: unknown) => { w.shared.push(data) } })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { w.copied.push(t) } } })
  })
  await openFichas(page)
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
  await page.getByRole('button', { name: 'Compartilhar' }).click()
  const shared = await page.evaluate(() => (window as unknown as { shared: { title: string; text: string }[] }).shared)
  expect(shared).toHaveLength(1)
  expect(shared[0].title).toBe('Treino A — Ombros e Tronco')
  expect(shared[0].text.split('\n')).toEqual([
    'Treino A — Ombros e Tronco',
    '1. Desenvolvimento com Halteres: Cluster 3× (2+2+2), micropausa 15 s. Descanso 120 s',
    '2. Supersérie. Descanso 120 s',
    '   A1 Supino Inclinado com Halteres: 3× 6-8',
    '   A2 Puxada Alta Pronada: 3× 6-8',
    '3. Elevação Lateral na Polia: Myo-Reps 12-15 + 4×4, pausa 15 s. Descanso 90 s',
  ])

  // sem folha de compartilhar: copia e avisa
  await page.evaluate(() => Object.defineProperty(navigator, 'share', { configurable: true, value: undefined }))
  await page.getByRole('button', { name: 'Compartilhar' }).click()
  await expect(page.getByText('Texto da ficha copiado', { exact: false })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { copied: string[] }).copied[0])).toContain('Treino A — Ombros e Tronco\n1. Desenvolvimento')
  noErrors()
})

test('versão antiga: copiar um treino inteiro e um exercício para as fichas atuais', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  await page.getByRole('button', { name: 'Versões', exact: true }).click()
  await page.getByRole('button', { name: 'Nova versão da ficha' }).click()
  // nome repetido também avisa na versão
  await page.getByRole('textbox', { name: 'Nome da nova versão' }).fill('ficha 1')
  await expect(page.getByText('Já existe uma versão chamada “ficha 1”', { exact: false })).toBeVisible()
  await page.getByRole('textbox', { name: 'Nome da nova versão' }).fill('Ficha 2')
  await page.getByRole('button', { name: 'Começar' }).click()

  // na ficha nova, o Treino C perde o Crucifixo Inverso
  await page.getByRole('button', { name: 'Fichas', exact: true }).click()
  await page.getByText('Treino C — Costas, Ombros e Braços', { exact: true }).click()
  await page.getByRole('button', { name: 'Remover exercício da ficha' }).last().click()
  await page.getByRole('button', { name: /^Remover\? Toque de novo para tirar Crucifixo Inverso Máquina/ }).click()
  await backToList(page)

  await page.getByRole('button', { name: 'Versões', exact: true }).click()
  await page.getByRole('button', { name: /^Ficha 1/ }).click()
  const version = page.getByRole('dialog', { name: 'Ficha 1' })
  await version.getByRole('button', { name: 'Copiar… Crucifixo Inverso Máquina para uma ficha atual' }).click()
  const pick = page.getByRole('dialog', { name: 'Copiar para qual treino?' })
  await pick.getByRole('button', { name: 'Treino C — Costas, Ombros e Braços' }).click()
  await expect(version.getByRole('status')).toHaveText('Crucifixo Inverso Máquina copiado para Treino C — Costas, Ombros e Braços (no fim da ficha).')
  await version.getByRole('button', { name: 'Copiar treino para as fichas atuais' }).first().click()
  await expect(version.getByRole('status')).toContainText('“Treino A — Ombros e Tronco (Ficha 1)” entrou no fim das fichas atuais')
  await version.getByRole('button', { name: 'Fechar' }).click()

  await page.getByRole('button', { name: 'Fichas', exact: true }).click()
  await expect.poll(() => names(page)).toEqual([
    'Treino A — Ombros e Tronco',
    'Treino B — Pernas e Braços',
    'Treino C — Costas, Ombros e Braços',
    'Treino A — Ombros e Tronco (Ficha 1)',
  ])
  await page.getByText('Treino C — Costas, Ombros e Braços', { exact: true }).click()
  await expect(page.locator('button.block.w-full.rounded-xl').last()).toContainText('Crucifixo Inverso Máquina')
  noErrors()
})

test('Hoje explica por que este treino', async ({ page }) => {
  const noErrors = failOnErrors(page)
  // dois dias depois do último treino do backup de exemplo (Treino B, 13/10)
  await page.clock.install({ time: new Date('2026-10-15T08:00:00-03:00') })
  await page.clock.resume()
  await openApp(page)
  await expect(page.getByText('Nenhum treino feito ainda: começa pela primeira ficha da lista.')).toBeVisible()
  await restoreSampleBackup(page)
  await expect(page.getByRole('heading', { name: 'Treino C — Costas, Ombros e Braços' })).toBeVisible()
  await expect(page.getByText('O último foi Treino B — Pernas e Braços (há 2 dias); este é o seguinte na ordem das fichas.')).toBeVisible()
  noErrors()
})
