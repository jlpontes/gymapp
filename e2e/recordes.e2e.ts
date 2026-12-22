import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { failOnErrors, skipTimer } from './helpers.ts'

/** 12 semanas de exemplo (as mesmas das capturas): Wall Sit no aquecimento, Leg Press em Cluster, pausa de 28 dias. */
const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')

async function audit(page: Page, screen: string) {
  await page.waitForTimeout(250)
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const violations = axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  const small = await page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"], summary')) {
      if (el.closest('.sr-only') || el.matches(':disabled') || el.hasAttribute('data-small-target-ok')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.width < 44 || r.height < 44) out.push(`${Math.round(r.width)}×${Math.round(r.height)} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`)
    }
    return out
  })
  expect(violations, `${screen}: acessibilidade`).toEqual([])
  expect(small, `${screen}: alvos menores que 44 pt`).toEqual([])
}

async function openSample(page: Page) {
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
}

test('recordes: lista em Progresso, tela do exercício e Wall Sit com histórico', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openSample(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Exercícios', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Recordes' })).toBeVisible()
  await page.getByRole('button', { name: /^Ver todos/ }).click()
  await audit(page, 'Progresso · Exercícios com recordes')

  // tela do exercício: blocos de recorde, melhor série por carga e histórico de recordes
  await page.getByRole('button', { name: /^Leg Press/ }).first().click()
  await expect(page.getByRole('heading', { name: 'Melhor série por carga' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Histórico de recordes' })).toBeVisible()
  await expect(page.getByText('Carga 205 → 210 kg')).toBeVisible()
  await audit(page, 'Exercício · Leg Press')
  await page.getByRole('button', { name: 'Voltar' }).click()
  const seg = page.getByRole('button', { name: 'Exercícios', exact: true })
  if (await seg.getAttribute('aria-pressed') !== 'true') await seg.click()

  // isometria no aquecimento: antes dizia "Ainda sem registros" para sempre
  await page.getByRole('button', { name: /^Cadeirinha na Parede/ }).click()
  await expect(page.getByText('Ainda sem registros.')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Último treino' })).toBeVisible()
  await expect(page.getByText(/40 s × 2/).first()).toBeVisible()
  await audit(page, 'Exercício · Wall Sit')
  noErrors()
})

test('resumo do treino diz qual recorde foi e quanto era antes', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openSample(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  const ok = page.getByRole('button', { name: /^Estou bem/ })
  if (await ok.waitFor({ timeout: 3000 }).then(() => true, () => false)) await ok.click()
  await expect(page.getByRole('heading', { name: /Treino A/ })).toBeVisible()
  // Desenvolvimento com Halteres (Cluster): carga acima de tudo o que já foi feito
  await page.getByLabel('Carga').first().fill('40')
  for (const b of [1, 2, 3]) {
    await page.getByRole('button', { name: new RegExp(`^Bloco ${b} da série 1,`) }).click()
    await skipTimer(page)
  }
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Treino salvo ✓' })).toBeVisible()
  await expect(page.getByText(/^★ 1 recorde$/)).toBeVisible()
  await expect(page.getByText(/^Recorde de carga: 40 kg \(antes \d+(,\d)? kg\)$/)).toBeVisible()
  await audit(page, 'Resumo do treino com recorde')
  noErrors()
})
