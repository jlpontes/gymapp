import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { failOnErrors } from './helpers.ts'

/** 12 semanas de exemplo (as mesmas das capturas): Leg Press em Cluster, Wall Sit no aquecimento, pausa de 28 dias. */
const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')

async function audit(page: Page, screen: string) {
  await page.waitForTimeout(250)
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const violations = axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  const problems = await page.evaluate(() => {
    const out: string[] = []
    const vw = window.innerWidth
    if (document.documentElement.scrollWidth > vw) out.push(`página com ${document.documentElement.scrollWidth}px de largura`)
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"], summary')) {
      if (el.closest('.sr-only') || el.matches(':disabled') || el.hasAttribute('data-small-target-ok')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const name = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)
      if (r.width < 44 || r.height < 44) out.push(`alvo ${Math.round(r.width)}×${Math.round(r.height)} "${name}"`)
      if (r.left < -1 || r.right > vw + 1) out.push(`fora da tela: "${name}"`)
      if (el.tagName === 'BUTTON' && getComputedStyle(el).textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) out.push(`texto vaza do botão: "${name}"`)
    }
    return [...new Set(out)]
  })
  expect(violations, `${screen}: acessibilidade`).toEqual([])
  expect(problems, `${screen}: alvos e largura`).toEqual([])
}

async function openSample(page: Page, scale?: string) {
  if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Exercícios', exact: true }).click()
}

async function openExercise(page: Page, name: RegExp) {
  const seg = page.getByRole('button', { name: 'Exercícios', exact: true })
  if (await seg.isVisible() && (await seg.getAttribute('aria-pressed')) !== 'true') await seg.click()
  const more = page.getByRole('button', { name: /^Ver todos/ })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name }).first().click()
}

for (const scale of [undefined, '1.3']) {
  test(`tela do exercício: Como está, Esforço e volume${scale ? ' com texto em 130%' : ''}`, async ({ page }) => {
    const noErrors = failOnErrors(page)
    await openSample(page, scale)

    await openExercise(page, /^Supino Inclinado com Halteres/)
    await expect(page.getByRole('heading', { name: 'Como está' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Esforço' })).toBeVisible()
    await expect(page.getByText(/RPE médio/)).toBeVisible()
    await expect(page.getByText(/^Consistência:/)).toBeVisible()
    await audit(page, 'Exercício · Supino Inclinado')

    // a explicação do esforço abre e fecha
    await page.getByRole('button', { name: 'Esforço' }).click()
    await expect(page.getByRole('dialog')).toContainText('RPE = 10 − RIR')
    await page.keyboard.press('Escape')

    // gráfico de volume
    await page.getByRole('button', { name: 'Volume', exact: true }).click()
    await expect(page.getByText(/^Último/)).toBeVisible()
    await audit(page, 'Exercício · volume')
    await page.getByRole('button', { name: 'Voltar' }).click()

    // Cluster com pausa de 28 dias no meio
    await openExercise(page, /^Leg Press/)
    await expect(page.getByRole('heading', { name: 'Como está' })).toBeVisible()
    await audit(page, 'Exercício · Leg Press')
    await page.getByRole('button', { name: 'Voltar' }).click()

    // isometria: sem 1RM, mas com frequência
    await openExercise(page, /^Cadeirinha na Parede/)
    await expect(page.getByText(/^Isometria progride por tempo/)).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Esforço' })).toHaveCount(0)
    await audit(page, 'Exercício · Wall Sit')
    noErrors()
  })
}
