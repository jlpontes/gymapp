import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { COACH_ANALYSIS, fakePush, fixture, mockCoach, mockTimer, openApp, presetCoach, restoreSampleBackup, skipTimer } from './helpers.ts'

/**
 * Revisão de acessibilidade automática:
 * - axe (WCAG 2.2 A/AA): nomes para o VoiceOver, contraste, estrutura;
 * - alvos de toque com pelo menos 44 × 44 pt (recomendação da Apple).
 */
const REPORT = !!process.env.A11Y_REPORT

async function audit(page: Page, screen: string) {
  await page.waitForTimeout(250) // espera as transições de cor terminarem
  // Espera também as animações de entrada (folha subindo, fade): no CI o WebKit é mais lento e o axe media o
  // contraste com a folha ainda meio transparente. Só animações CSS finitas e curtas: transições (como o fio do
  // descanso, que anda o tempo todo) e o "carregando" infinito ficam de fora.
  await page.waitForFunction(
    () =>
      document.getAnimations().every((a) => {
        const t = a.effect?.getTiming()
        if (a.playState !== 'running' || !t || !(a instanceof CSSAnimation)) return true
        return t.iterations === Infinity || Number(t.duration) > 1000
      }),
    undefined,
    { timeout: 5000 },
  )
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const violations = axe.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  const small = await page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"], summary')) {
      if (el.closest('.sr-only') || el.classList.contains('sr-only') || el.matches(':disabled') || el.hasAttribute('data-small-target-ok')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const st = getComputedStyle(el)
      if (st.visibility === 'hidden' || st.display === 'none') continue
      if (r.width < 44 || r.height < 44) out.push(`${Math.round(r.width)}×${Math.round(r.height)} ${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`)
    }
    return [...new Set(out)]
  })
  if (REPORT) console.log(`\n### ${screen}\naxe: ${violations.length ? '\n  ' + violations.join('\n  ') : 'ok'}\nalvos < 44pt: ${small.length ? '\n  ' + small.join('\n  ') : 'ok'}`)
  else {
    expect(violations, `${screen}: problemas de acessibilidade`).toEqual([])
    expect(small, `${screen}: alvos de toque menores que 44 pt`).toEqual([])
  }
}

test('todas as telas passam na revisão de acessibilidade', async ({ page }) => {
  test.setTimeout(90_000)
  await openApp(page)
  // com histórico, para os painéis terem conteúdo
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await audit(page, 'Ajustes')
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await audit(page, 'Ajustes · prévia do backup')
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  // o backup traz um treino em andamento: descarta para ver o Hoje
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await audit(page, 'Treino em andamento (do backup)')
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
  await audit(page, 'Hoje')
  for (const tab of ['Progresso', 'Histórico', 'Rotina']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await audit(page, tab)
  }
  for (const seg of ['Exercícios', 'Corpo', 'Jornada']) {
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()
    await page.getByRole('button', { name: seg, exact: true }).click()
    await audit(page, `Progresso · ${seg}`)
  }
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  for (const seg of ['Biblioteca', 'Versões']) {
    await page.getByRole('button', { name: seg, exact: true }).click()
    await audit(page, `Rotina · ${seg}`)
  }
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await page.getByRole('button', { name: /Treino [ABC] —/ }).first().click()
  await audit(page, 'Histórico · treino aberto')
  await page.keyboard.press('Escape')
  await page.goto('./')
  // treino A (tem Cluster, para aparecer a micropausa)
  await page.getByRole('button', { name: /Treino A — Ombros e Tronco/ }).click()
  // check-in "como estou hoje?" (só aparece com histórico)
  await page.getByRole('button', { name: 'Dor ou lesão' }).click()
  await audit(page, 'Check-in do dia')
  await page.getByRole('button', { name: 'Dor ou lesão' }).click()
  await page.getByRole('button', { name: /^Estou bem/ }).click()
  await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
  await audit(page, 'Treino · com timer')
  await skipTimer(page)
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await audit(page, 'Treino · confirmar')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await audit(page, 'Resumo do treino')
})

/** Nada pode sair pela lateral da tela (440 pt) nem quebrar a linha de uma série. */
async function fitsWidth(page: Page, screen: string) {
  await page.waitForTimeout(200)
  const problems = await page.evaluate(() => {
    const out: string[] = []
    const vw = window.innerWidth
    if (document.documentElement.scrollWidth > vw) out.push(`página com ${document.documentElement.scrollWidth}px de largura`)
    for (const el of document.querySelectorAll<HTMLElement>('button, input, select, [role="button"]')) {
      if (el.closest('.sr-only') || el.classList.contains('sr-only')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)
      if (r.left < -1 || r.right > vw + 1) out.push(`fora da tela: "${name}"`)
      // texto maior que o próprio botão (sem reticências de propósito)
      if (el.tagName === 'BUTTON' && getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) out.push(`texto vaza do botão: "${name}"`)
    }
    // cada linha de série (onde está o campo de carga) continua numa linha só
    for (const input of document.querySelectorAll<HTMLElement>('input[aria-label="Carga"]')) {
      let row = input.parentElement
      while (row && !(getComputedStyle(row).display === 'flex' && getComputedStyle(row).flexDirection === 'row' && row.getBoundingClientRect().width > 300)) row = row.parentElement
      if (!row) continue
      const top = row.getBoundingClientRect().top
      for (const child of row.children) {
        const r = child.getBoundingClientRect()
        if (r.height > 0 && r.top - top > 40) out.push(`linha da série quebrou: "${(child.textContent ?? '').trim().slice(0, 20)}"`)
      }
    }
    return [...new Set(out)]
  })
  expect(problems, `${screen}: layout com texto maior`).toEqual([])
}

for (const scale of ['1.15', '1.3']) {
  test(`texto maior do iPhone (${Math.round(Number(scale) * 100)}%): telas e treino cabem na largura`, async ({ page }) => {
    test.setTimeout(90_000)
    // mesmo caminho do Dynamic Type: a escala vira --font-scale (ver src/lib/device.ts)
    await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await openApp(page)
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--font-scale').trim())).toBe(scale)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
    await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
    await expect(page.getByText('Backup restaurado.')).toBeVisible()
    await fitsWidth(page, 'Ajustes')
    await page.getByRole('button', { name: 'Voltar' }).click()
    if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
      await page.getByRole('button', { name: 'Descartar treino' }).click()
      await page.getByRole('button', { name: 'Descartar', exact: true }).click()
    }
    await fitsWidth(page, 'Hoje')
    for (const tab of ['Progresso', 'Histórico', 'Rotina']) {
      await page.getByRole('button', { name: tab, exact: true }).click()
      await fitsWidth(page, tab)
    }
    for (const seg of ['Exercícios', 'Corpo', 'Jornada']) {
      await page.getByRole('button', { name: 'Progresso', exact: true }).click()
      await page.getByRole('button', { name: seg, exact: true }).click()
      await fitsWidth(page, `Progresso · ${seg}`)
    }
    await page.getByRole('button', { name: 'Hoje', exact: true }).click()
    await page.getByRole('button', { name: /Treino A — Ombros e Tronco/ }).click()
    // com histórico, o check-in "Como você está hoje?" vem antes do treino
    await fitsWidth(page, 'Check-in do dia')
    await page.getByRole('button', { name: /^Estou bem/ }).click()
    await fitsWidth(page, 'Treino · Cluster')
    await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
    await fitsWidth(page, 'Treino · com timer')
    await audit(page, `Treino com texto ${scale}`)
    await skipTimer(page)
    // cada bloco do treino (supersérie, Myo-Reps)
    for (const b of [2, 3]) {
      await page.getByRole('button', { name: new RegExp(`^${b}/3:`) }).click()
      await fitsWidth(page, `Treino · bloco ${b}`)
    }
  })
}

/** Coach (IA): Ajustes configurado, carregando, resposta e erro (API simulada). Também com texto em 130%. */
for (const scale of [null, '1.3']) {
  test(`Coach (IA)${scale ? ' com texto em 130%' : ''}: Ajustes, carregando, resposta e erro passam na revisão`, async ({ page }) => {
    test.setTimeout(60_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await presetCoach(page)
    let release!: () => void
    let reply: { status?: number; body?: unknown; wait?: Promise<void> } = {}
    await mockCoach(page, () => reply)
    await openApp(page)
    await restoreSampleBackup(page)

    await page.getByRole('button', { name: 'Ajustes' }).click()
    await expect(page.getByLabel('Endereço da API')).toHaveValue(/^https:/)
    await audit(page, 'Ajustes · Coach configurado')
    if (scale) await fitsWidth(page, 'Ajustes · Coach configurado')

    await page.getByRole('button', { name: 'Histórico', exact: true }).click()
    reply = { body: COACH_ANALYSIS, wait: new Promise<void>((ok) => (release = ok)) }
    await page.getByRole('button', { name: 'Analisar com o Coach' }).click()
    await expect(page.getByText('O Coach está lendo seus treinos.')).toBeVisible()
    await audit(page, 'Coach · carregando')
    release()
    await expect(page.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
    await audit(page, 'Coach · resposta')
    if (scale) await fitsWidth(page, 'Coach · resposta')

    reply = { status: 401, body: { erro: 'x', codigo: 'nao_autorizado' } }
    await page.getByRole('button', { name: 'Analisar de novo com o Coach' }).click()
    await expect(page.getByRole('alert')).toBeVisible()
    await audit(page, 'Coach · erro')
    if (scale) await fitsWidth(page, 'Coach · erro')
  })
}

/** Aviso com o app fechado (Ajustes › Timer): sem Coach, ligado, com falha e testado. Também com texto em 130%. */
for (const scale of [null, '1.3']) {
  test(`Aviso com o app fechado${scale ? ' com texto em 130%' : ''}: Ajustes passa na revisão`, async ({ page }) => {
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await fakePush(page)
    let mode: 'ok' | 'abort' = 'ok'
    await mockTimer(page, () => mode)
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    const aviso = page.getByRole('switch', { name: 'Aviso com o app fechado' })
    await aviso.click()
    await expect(page.getByText('Configure o Coach (IA), mais abaixo nesta tela, e ligue de novo.')).toBeVisible()
    await audit(page, 'Ajustes · aviso sem Coach')
    if (scale) await fitsWidth(page, 'Ajustes · aviso sem Coach')

    await page.evaluate(({ url, token }) => {
      localStorage.setItem('gymapp:coach', JSON.stringify({ url, token }))
      window.dispatchEvent(new Event('gymapp:coach-config'))
    }, { url: 'https://coach.exemplo.dev', token: 'token-de-teste-e2e-1234567890abcdef' })
    await aviso.click()
    await expect(aviso).toHaveAttribute('aria-checked', 'true')
    mode = 'abort'
    await page.getByRole('button', { name: 'Testar aviso (10 s)' }).click()
    await expect(page.getByText('Não foi possível falar com o Coach. Confira a internet e tente de novo.')).toBeVisible()
    // a falha discreta aparece com a última tentativa do treino (simulada aqui)
    await page.evaluate(() => {
      const cfg = JSON.parse(localStorage.getItem('gymapp:aviso-fechado')!)
      localStorage.setItem('gymapp:aviso-fechado', JSON.stringify({ ...cfg, falhouEm: Date.now() }))
      window.dispatchEvent(new Event('gymapp:aviso-fechado'))
    })
    await expect(page.getByText(/A última tentativa de marcar o aviso não deu certo/)).toBeVisible()
    await audit(page, 'Ajustes · aviso ligado, com falha')
    if (scale) await fitsWidth(page, 'Ajustes · aviso ligado, com falha')
  })
}

/** Corpo (0.5): peso com tendência e meta, medidas, folhas e Ajustes › Corpo. Também com texto em 130%. */
for (const scale of [null, '1.3']) {
  test(`Corpo${scale ? ' com texto em 130%' : ''}: peso, medidas, folhas e meta passam na revisão`, async ({ page }) => {
    test.setTimeout(60_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await page.clock.install({ time: new Date('2026-12-21T08:00:00-03:00') })
    await page.clock.resume()
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v0.4.2.json'))
    await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
    await expect(page.getByText('Backup restaurado.')).toBeVisible()
    await page.getByRole('button', { name: 'Ganhar' }).click()
    await page.getByRole('textbox', { name: 'Peso-alvo (kg, opcional)' }).fill('84')
    await page.getByRole('textbox', { name: 'Altura (cm)' }).fill('178')
    await page.getByRole('button', { name: 'Homem' }).click()
    await audit(page, 'Ajustes · Corpo com meta')
    await fitsWidth(page, 'Ajustes · Corpo com meta')
    await page.getByRole('button', { name: 'Voltar' }).click()
    if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
      await page.getByRole('button', { name: 'Descartar treino' }).click()
      await page.getByRole('button', { name: 'Descartar', exact: true }).click()
    }
    await audit(page, 'Hoje · peso de hoje')
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()
    await page.getByRole('button', { name: 'Corpo', exact: true }).click()
    await page.getByRole('textbox', { name: 'Peso de hoje' }).fill('85')
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByRole('button', { name: 'Confere? 85 kg' })).toBeVisible()
    await audit(page, 'Corpo · Confere?')
    await fitsWidth(page, 'Corpo · Confere?')
    for (const [open, name] of [[/^Cintura \d/, 'Cintura'], [/^Como medir$/, 'Como medir'], [/^\+ Registrar$/, 'Novo registro']] as const) {
      await page.getByRole('button', { name: open }).click()
      const sheet = page.getByRole('dialog', { name })
      await expect(sheet).toBeVisible()
      await audit(page, `Corpo · ${name}`)
      await fitsWidth(page, `Corpo · ${name}`)
      await sheet.getByRole('button', { name: 'Fechar' }).click()
    }
    // composição estimada (pescoço + cintura), figura das medidas e "O que mudou" (cintura +3,5 cm em 3 dias)
    await page.getByRole('button', { name: 'Registrar medidas' }).click()
    const entry = page.getByRole('dialog', { name: 'Novo registro' })
    await entry.getByRole('textbox', { name: 'Pescoço (cm)' }).fill('38')
    await entry.getByRole('textbox', { name: 'Cintura (cm)' }).fill('89,5')
    await entry.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByRole('button', { name: /^≈ 20% de gordura/ })).toBeVisible()
    await expect(page.getByText('Confira uma medida')).toBeVisible()
    await audit(page, 'Corpo · composição e O que mudou')
    await fitsWidth(page, 'Corpo · composição e O que mudou')
    await page.getByRole('button', { name: /^≈ 20% de gordura/ }).click()
    await audit(page, 'Corpo · % de gordura estimada')
    await page.getByRole('dialog', { name: '% de gordura estimada' }).getByRole('button', { name: 'Fechar' }).click()
    // foto nova com data
    await page.locator('input[type=file][accept="image/*"]').setInputFiles({
      name: 'foto.png',
      mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64'),
    })
    await expect(page.getByRole('dialog', { name: 'Nova foto' })).toBeVisible()
    await audit(page, 'Corpo · Nova foto com data')
    await fitsWidth(page, 'Corpo · Nova foto com data')
  })
}

/** Rotina (0.5): editor da ficha com aviso de nome, "Copiar para…", versão antiga com cópia. Também com texto em 130%. */
for (const scale of [null, '1.3']) {
  test(`Rotina${scale ? ' com texto em 130%' : ''}: duplicar, copiar e versões passam na revisão`, async ({ page }) => {
    test.setTimeout(60_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await openApp(page)
    await restoreSampleBackup(page)
    await audit(page, 'Hoje · por que este treino')
    if (scale) await fitsWidth(page, 'Hoje · por que este treino')
    await page.getByRole('button', { name: 'Rotina', exact: true }).click()
    await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
    await page.getByRole('button', { name: 'Duplicar este treino' }).click()
    await page.getByRole('textbox', { name: 'Nome do treino' }).fill('Treino A — Ombros e Tronco')
    await expect(page.getByText('Já existe uma ficha com este nome.', { exact: false })).toBeVisible()
    await audit(page, 'Rotina · ficha duplicada com nome repetido')
    await fitsWidth(page, 'Rotina · ficha duplicada com nome repetido')
    await page.getByRole('button', { name: 'Copiar para… Desenvolvimento com Halteres' }).click()
    await expect(page.getByRole('dialog', { name: 'Copiar para qual treino?' })).toBeVisible()
    await audit(page, 'Rotina · Copiar para…')
    await fitsWidth(page, 'Rotina · Copiar para…')
    await page.getByRole('button', { name: 'Fechar' }).click()
    await page.getByRole('button', { name: 'Fichas' }).last().click()
    await page.getByRole('button', { name: 'Versões', exact: true }).click()
    await page.getByRole('button', { name: 'Nova versão da ficha' }).click()
    await page.getByRole('textbox', { name: 'Nome da nova versão' }).fill('Ficha 1')
    await audit(page, 'Rotina · Versões com nome repetido')
    await page.getByRole('textbox', { name: 'Nome da nova versão' }).fill('Ficha 2')
    await page.getByRole('button', { name: 'Começar' }).click()
    await page.getByRole('button', { name: /^Ficha 1/ }).click()
    const version = page.getByRole('dialog', { name: 'Ficha 1' })
    await version.getByRole('button', { name: 'Copiar treino para as fichas atuais' }).first().click()
    await expect(version.getByRole('status')).toBeVisible()
    await audit(page, 'Rotina · versão antiga')
    await fitsWidth(page, 'Rotina · versão antiga')
  })
}

/** Relatórios e Jornada (0.5): folha do relatório (mês com pausa, ano, ficha, prévia da imagem), filtros e por ficha. Também a 130%. */
for (const scale of [null, '1.3']) {
  test(`Relatórios e Jornada${scale ? ' com texto em 130%' : ''}: passam na revisão`, async ({ page }) => {
    test.setTimeout(90_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
    await page.clock.resume()
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.locator('input[type=file]').setInputFiles(new URL('./amostra/amostra-12-semanas.json', import.meta.url).pathname)
    await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
    await expect(page.getByText('Backup restaurado.')).toBeVisible()
    await page.getByRole('button', { name: 'Voltar' }).click()
    await audit(page, 'Hoje · sequência e "Sua semana"')
    await fitsWidth(page, 'Hoje · sequência e "Sua semana"')
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()
    await audit(page, 'Progresso · Relatórios')
    await fitsWidth(page, 'Progresso · Relatórios')
    await page.getByRole('group', { name: 'Abrir relatório' }).getByRole('button', { name: 'Mês' }).click()
    const sheet = page.getByRole('dialog', { name: 'Relatório' })
    await sheet.getByRole('button', { name: 'Mês anterior' }).click()
    await expect(sheet.getByText('Novembro de 2026', { exact: true })).toBeVisible()
    await audit(page, 'Relatório · novembro com pausa')
    await fitsWidth(page, 'Relatório · novembro com pausa')
    await sheet.getByRole('button', { name: 'Compartilhar imagem' }).click()
    await expect(sheet.getByRole('img', { name: /^Prévia da imagem/ })).toBeVisible({ timeout: 15_000 })
    await audit(page, 'Relatório · prévia da imagem')
    await fitsWidth(page, 'Relatório · prévia da imagem')
    for (const kind of ['Ano', 'Ficha', 'Semana']) {
      await sheet.getByRole('button', { name: kind, exact: true }).click()
      await audit(page, `Relatório · ${kind}`)
      await fitsWidth(page, `Relatório · ${kind}`)
    }
    await sheet.getByRole('button', { name: 'Fechar' }).click()
    await page.getByRole('button', { name: 'Jornada', exact: true }).click()
    await audit(page, 'Jornada · por mês')
    await fitsWidth(page, 'Jornada · por mês')
    await page.getByRole('button', { name: 'Pausas e lesões' }).click()
    await audit(page, 'Jornada · pausas e lesões')
    await page.getByRole('button', { name: 'Tudo', exact: true }).click()
    await page.getByRole('button', { name: 'Por ficha' }).click()
    await audit(page, 'Jornada · por ficha')
    await fitsWidth(page, 'Jornada · por ficha')
    await page.getByRole('button', { name: 'Histórico', exact: true }).click()
    await audit(page, 'Histórico · semanas na meta')

    // antes e depois a partir da Jornada: duas fotos de frente (28/09 e 07/12), gravadas direto no banco de fotos.
    // A sessão anônima do WebKit do Playwright não guarda Blob no IndexedDB (o app instalado no iPhone guarda):
    // nela esta parte fica de fora, como em e2e/dados.e2e.ts.
    const blobsOk = await page.evaluate(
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
    if (!blobsOk) return
    await page.evaluate(async () => {
      const jpeg = async (color: string) => {
        const c = document.createElement('canvas')
        c.width = 30
        c.height = 40
        const ctx = c.getContext('2d')!
        ctx.fillStyle = color
        ctx.fillRect(0, 0, 30, 40)
        return new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg'))
      }
      const rows = [
        { id: 'f1', date: new Date(2026, 8, 28, 10).getTime(), pose: 'front', blob: await jpeg('#556'), w: 30, h: 40 },
        { id: 'f2', date: new Date(2026, 11, 7, 10).getTime(), pose: 'front', blob: await jpeg('#665'), w: 30, h: 40 },
      ]
      await new Promise<void>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const tx = req.result.transaction('photos', 'readwrite')
          for (const r of rows) tx.objectStore('photos').put(r)
          tx.oncomplete = () => { req.result.close(); resolve() }
          tx.onerror = (e) => reject((e.target as IDBRequest).error ?? tx.error)
        }
      })
    })
    await page.reload()
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()
    await page.getByRole('button', { name: 'Jornada', exact: true }).click()
    await page.getByRole('button', { name: 'Comparar foto de frente de 07/12 com uma anterior' }).click()
    const cmp = page.getByRole('dialog', { name: 'Antes e depois' })
    await expect(cmp.getByRole('img', { name: 'Antes: frente, 28/09' })).toBeVisible()
    await expect(cmp.getByRole('row', { name: /^Data 28\/09 07\/12 70 dias$/ })).toBeVisible()
    await audit(page, 'Jornada · antes e depois')
    await fitsWidth(page, 'Jornada · antes e depois')
  })
}

/** Análises novas do Coach (exercício, semana/mês, corpo): botões, carregando e resposta. Também com texto em 130%. */
for (const scale of [null, '1.3']) {
  test(`Análises do Coach${scale ? ' com texto em 130%' : ''}: exercício, semana e corpo passam na revisão`, async ({ page }) => {
    test.setTimeout(90_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await presetCoach(page)
    let release!: () => void
    let reply: { body?: unknown; wait?: Promise<void> } = {}
    await mockCoach(page, () => reply)
    await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
    await page.clock.resume()
    await openApp(page)
    await page.getByRole('button', { name: 'Ajustes' }).click()
    await page.locator('input[type=file]').setInputFiles(join(import.meta.dirname, 'amostra/amostra-12-semanas.json'))
    await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
    await expect(page.getByText('Backup restaurado.')).toBeVisible()
    await page.getByRole('button', { name: 'Voltar' }).click()
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()

    // exercício: botões, carregando e resposta com um item
    await page.getByRole('button', { name: 'Exercícios', exact: true }).click()
    const more = page.getByRole('button', { name: /^Ver todos/ })
    if (await more.isVisible()) await more.click()
    await page.getByRole('button', { name: /^Supino Inclinado com Halteres/ }).first().click()
    const exBtn = page.getByRole('button', { name: 'Analisar este exercício com o Coach' })
    await exBtn.scrollIntoViewIfNeeded()
    await audit(page, 'Exercício · análise do Coach')
    reply = {
      body: { resumo: 'Voltou bem da pausa.', exercicios: [{ nome: 'Supino Inclinado com Halteres', acao: 'subir', motivo: 'Meta batida com RIR 2.' }], alertas: ['Observe o ombro.'] },
      wait: new Promise<void>((ok) => (release = ok)),
    }
    await exBtn.click()
    await expect(page.getByText('O Coach está lendo o histórico deste exercício.')).toBeVisible()
    await audit(page, 'Exercício · Coach carregando')
    release()
    await expect(page.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
    await audit(page, 'Exercício · resposta do Coach')
    if (scale) await fitsWidth(page, 'Exercício · resposta do Coach')

    // semana: destaques
    await page.getByRole('button', { name: 'Voltar' }).click()
    await page.getByRole('button', { name: 'Painel', exact: true }).click()
    reply = { body: COACH_ANALYSIS }
    await page.getByRole('group', { name: 'Abrir relatório' }).getByRole('button', { name: 'Semana' }).click()
    const sheet = page.getByRole('dialog', { name: 'Relatório' })
    if (await sheet.getByText('A semana ainda não acabou.', { exact: false }).isVisible()) await sheet.getByRole('button', { name: 'Semana anterior' }).click()
    await sheet.getByRole('button', { name: 'Analisar a semana com o Coach' }).click()
    await expect(sheet.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
    await audit(page, 'Relatório · análise da semana')
    if (scale) await fitsWidth(page, 'Relatório · análise da semana')
    await sheet.getByRole('button', { name: 'Fechar' }).click()

    // corpo: sem lista de exercícios
    await page.getByRole('button', { name: 'Corpo', exact: true }).click()
    reply = { body: { resumo: 'Peso no ritmo.', exercicios: [], alertas: ['Pese-se mais vezes.'] } }
    await page.getByRole('button', { name: 'Analisar meu corpo com o Coach' }).click()
    await expect(page.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
    await audit(page, 'Corpo · análise do Coach')
    if (scale) await fitsWidth(page, 'Corpo · análise do Coach')
  })
}

/** Fora da ficha (24/12/2026): treino livre, acrescentar exercício e registrar treino que já passou. Também a 130%. */
for (const scale of [null, '1.3']) {
  test(`Treino livre${scale ? ' com texto em 130%' : ''}: começar, acrescentar e registrar passam na revisão`, async ({ page }) => {
    test.setTimeout(90_000)
    if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
    await openApp(page)
    await page.getByRole('button', { name: 'Registrar treino que já fiz' }).click()
    const sheet = page.getByRole('dialog', { name: 'Registrar treino que já fiz' })
    await sheet.getByRole('button', { name: '+ Exercício' }).click()
    await audit(page, 'Acrescentar exercício')
    await page.getByRole('button', { name: /^Supino Inclinado com Halteres/ }).click()
    await sheet.getByRole('button', { name: '+ Aquecimento' }).click()
    await sheet.getByRole('textbox', { name: 'Reps, série 1' }).fill('8')
    await audit(page, 'Registrar treino que já fiz')
    await fitsWidth(page, 'Registrar treino que já fiz')
    await sheet.getByRole('button', { name: 'Fechar' }).click()

    await page.getByRole('button', { name: /^Treino livre/ }).click()
    await audit(page, 'Treino livre · vazio')
    // 4 exercícios com aquecimento = 8 passos no topo: a fila rola, o alvo continua com 44 pt
    for (const name of ['Supino Inclinado com Halteres', 'Puxada Alta Pronada', 'Stiff (RDL)', 'Leg Press 45° (Pés Altos)']) {
      await page.getByRole('button', { name: '+ Exercício' }).click()
      await page.getByPlaceholder('Buscar').fill(name)
      await page.getByRole('dialog').getByRole('button', { name }).last().click()
      await page.getByRole('switch', { name: /aquecimento antes/ }).click()
      if (name.startsWith('Supino')) {
        await audit(page, 'Acrescentar · séries e aquecimento')
        await fitsWidth(page, 'Acrescentar · séries e aquecimento')
      }
      await page.getByRole('button', { name: 'Acrescentar ao treino' }).click()
    }
    await audit(page, 'Treino livre · 8 passos')
    // a página não ganha rolagem lateral (só a fila de passos rola)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
  })
}
