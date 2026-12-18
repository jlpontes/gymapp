import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import {
  COACH_ANALYSIS,
  COACH_TOKEN,
  COACH_URL,
  dumpDb,
  failOnErrors,
  mockCoach,
  openApp,
  presetCoach,
  readDb,
  restoreSampleBackup,
  skipTimer,
} from './helpers.ts'

/**
 * Coach (IA): botão "Analisar com o Coach" com a API do gymcoach simulada (page.route).
 * Nenhum teste chama a API de verdade.
 */

const coachButton = (page: Page) => page.getByRole('button', { name: /Analisar (de novo )?com o Coach/ })

/** Sem a planilha de compartilhamento: o backup vira download (dá para ler o arquivo). */
async function noShareSheet(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: undefined })
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined })
  })
}

test('configurar em Ajustes, analisar no Histórico e ver a resposta; token fora dos dados e do backup', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await noShareSheet(page)
  let release!: () => void
  const requests = await mockCoach(page, () => ({ body: COACH_ANALYSIS, wait: new Promise<void>((ok) => (release = ok)) }))
  await openApp(page)
  await restoreSampleBackup(page)

  // sem configurar, o botão não existe
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await expect(page.getByRole('button', { name: '✳ Analisar com Claude' })).toBeVisible()
  await expect(coachButton(page)).toHaveCount(0)

  // Ajustes › Coach (IA)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const url = page.getByLabel('Endereço da API')
  const token = page.getByLabel('Token')
  await url.fill('http://coach.exemplo.dev')
  await token.fill(COACH_TOKEN)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Use o endereço completo, começando com https://')).toBeVisible()
  await url.fill(COACH_URL)
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByText('Coach configurado neste iPhone.')).toBeVisible()
  await expect(token).toHaveAttribute('type', 'password')

  // guardado só no localStorage, nunca no IndexedDB nem no backup
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('gymapp:coach')))!)).toEqual({ url: COACH_URL, token: COACH_TOKEN })
  expect(await dumpDb(page)).not.toContain(COACH_TOKEN)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Exportar backup (JSON)' }).click()
  const backup = readFileSync((await (await download).path())!, 'utf8')
  expect(backup).toContain('"sessions"')
  expect(backup).not.toContain(COACH_TOKEN)
  expect(backup).not.toContain(COACH_URL)

  // Histórico: analisa os últimos treinos
  const before = await readDb(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await coachButton(page).click()
  await expect(page.getByRole('button', { name: 'Analisando…' })).toBeDisabled()
  await expect(page.getByText('O Coach está lendo seus treinos.')).toBeVisible()
  await expect.poll(() => requests.length).toBe(1)
  release()
  const result = page.getByRole('region', { name: 'Análise do Coach' })
  await expect(result).toBeVisible()
  await expect(result).toContainText(COACH_ANALYSIS.resumo)
  const items = result.getByRole('list', { name: 'Ação por exercício' }).getByRole('listitem')
  await expect(items).toHaveCount(3)
  await expect(items.nth(0)).toContainText('Supino Inclinado com Halteres')
  await expect(items.nth(0)).toContainText('Subir')
  await expect(items.nth(1)).toContainText('Manter')
  await expect(items.nth(2)).toContainText('Reduzir')
  await expect(result).toContainText('Alertas')
  await expect(result).toContainText(COACH_ANALYSIS.alertas[0]!)
  await expect(result).toContainText('nada foi mudado no app')

  // mesmo texto do "Analisar com Claude", com o token no cabeçalho
  expect(requests).toHaveLength(1)
  expect(requests[0]!.authorization).toBe(`Bearer ${COACH_TOKEN}`)
  expect(requests[0]!.body.contexto).toContain('Sou praticante de musculação')
  expect(requests[0]!.body.contexto).toContain('# Treinos anteriores')

  // a resposta só aconselha: nenhum dado mudou
  const after = await readDb(page)
  expect(after.sessions).toEqual(before.sessions)

  // treino aberto: analisa com ele como "Treino de hoje"
  await page.getByRole('button', { name: /Treino [ABC] —/ }).first().click()
  const sheet = page.getByRole('dialog')
  await sheet.getByRole('button', { name: 'Analisar com o Coach' }).click()
  await expect.poll(() => requests.length).toBe(2)
  release()
  await expect(sheet.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
  expect(requests[1]!.body.contexto).toContain('# Treino de hoje')
  noErrors()
})

test('erros claros: token errado, limite do dia, sem internet, servidor e resposta estranha', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await presetCoach(page)
  let next: { status?: number; body?: unknown; abort?: boolean } = {}
  await mockCoach(page, () => next)
  await openApp(page)
  await restoreSampleBackup(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()

  const cases: [typeof next, RegExp][] = [
    [{ status: 401, body: { erro: 'Token ausente ou errado.', codigo: 'nao_autorizado' } }, /Token errado\. Confira em Ajustes › Coach \(IA\)\./],
    [{ status: 429, body: { erro: 'Limite', codigo: 'limite_diario' } }, /Limite de análises do dia atingido/],
    [{ status: 502, body: { erro: 'x', codigo: 'falha_do_modelo' } }, /O Coach não conseguiu responder agora/],
    [{ status: 503, body: { erro: 'x', codigo: 'cota_da_ia' } }, /A cota grátis de IA acabou\. O Coach volta em até 24 horas/],
    [{ body: { resposta: 'formato antigo' } }, /formato inesperado/],
    [{ abort: true }, /Não foi possível falar com o Coach/],
  ]
  for (const [reply, message] of cases) {
    next = reply
    await coachButton(page).click()
    await expect(page.getByRole('alert')).toHaveText(message)
  }

  // sem internet: nem tenta
  await page.context().setOffline(true)
  await coachButton(page).click()
  await expect(page.getByRole('alert')).toHaveText(/Sem internet/)
  await page.context().setOffline(false)

  // e volta a funcionar
  next = { body: COACH_ANALYSIS }
  await coachButton(page).click()
  await expect(page.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  noErrors()
})

test('nunca aparece durante o treino; aparece no resumo depois de salvar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await presetCoach(page)
  await mockCoach(page)
  await openApp(page)
  await restoreSampleBackup(page)

  // treino em andamento: a tela é só do treino, sem Claude e sem Coach
  await page.getByRole('button', { name: /Treino A — Ombros e Tronco/ }).click()
  await page.getByRole('button', { name: /^Estou bem/ }).click()
  await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
  await skipTimer(page)
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  await expect(coachButton(page)).toHaveCount(0)

  // terminou: o resumo oferece o Coach ao lado do Claude
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  const summary = page.getByRole('dialog', { name: 'Treino salvo ✓' })
  await expect(summary.getByRole('button', { name: '✳ Analisar com Claude' })).toBeVisible()
  await summary.getByRole('button', { name: 'Analisar com o Coach' }).click()
  await expect(summary.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()
  noErrors()
})
