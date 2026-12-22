import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { failOnErrors } from './helpers.ts'

/** Progresso › Músculos: mapa do corpo + lista + equilíbrio + detalhe de um músculo, com 12 semanas de exemplo. */
const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')

async function axe(page: Page, screen: string) {
  await page.waitForTimeout(250)
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`), screen).toEqual([])
}

test('músculos: mapa, lista, períodos e detalhe', async ({ page }) => {
  const errors = failOnErrors(page)
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()

  // o cartão antigo "Séries por músculo" deu lugar ao "Músculos"
  await expect(page.getByRole('heading', { name: /^Músculos/ })).toBeVisible()
  await expect(page.getByText('Séries por músculo', { exact: true })).toHaveCount(0)
  const map = page.getByRole('img', { name: /^Mapa muscular/ })
  await expect(map).toBeVisible()
  // nunca só cor: cada músculo pintado também está na lista, com número
  await expect(page.getByRole('button', { name: /^Ombros .*séries por semana/ })).toBeVisible()
  await expect(map.locator('path[data-muscle="shoulders"]').first()).toHaveAttribute('data-level', /[1-5]/)
  await expect(page.getByText(/^Empurrar/)).toBeVisible()

  // toque no desenho destaca o músculo e mostra a linha com o número
  await map.locator('path[data-muscle="chest"]').first().click()
  await expect(page.getByText(/^Peito · /)).toBeVisible()

  // períodos
  for (const p of ['Semana', 'Ano', 'Tudo', 'Mês']) {
    await page.getByRole('button', { name: p, exact: true }).click()
    await expect(page.getByRole('button', { name: p, exact: true })).toHaveAttribute('aria-pressed', 'true')
  }
  await expect(page.getByText(/^Média por semana nas 4 últimas semanas completas/).first()).toBeVisible()

  // detalhe do músculo
  await page.getByRole('button', { name: /^Ombros .*séries por semana/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Ombros' })
  await expect(sheet).toBeVisible()
  await expect(sheet.getByRole('img', { name: /^Séries de Ombros por semana/ })).toBeVisible()
  await expect(sheet.getByText('De onde vem o volume')).toBeVisible()
  await expect(sheet.getByText(/^Treinado em .* por semana/)).toBeVisible()
  await axe(page, 'Detalhe do músculo')
  await page.keyboard.press('Escape')
  await expect(sheet).toBeHidden()
  errors()
})
