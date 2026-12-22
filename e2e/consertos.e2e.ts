import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { failOnErrors, fixture, openApp } from './helpers.ts'

/** Importa o backup de exemplo com histórico (5 treinos e 1 registro do corpo). */
async function withHistory(page: Page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await page.getByRole('button', { name: 'Mesclar (recomendado)' }).click()
  await expect(page.getByText(/Backup mesclado/)).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
}

async function openWorkoutA(page: Page) {
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
}

test('"Treinos por semana": barras na cor do app, não pretas', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await withHistory(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  const bars = page.locator('svg[aria-label^="Treinos por semana"] rect[rx="3"]')
  await expect(bars.first()).toBeAttached()
  const accent = await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.color = 'var(--color-accent)'
    document.body.append(probe)
    const c = getComputedStyle(probe).color
    probe.remove()
    return c
  })
  const fills = await bars.evaluateAll((els) => els.map((el) => getComputedStyle(el).fill).filter((f) => f !== 'none'))
  expect(fills.length).toBeGreaterThan(0)
  for (const f of fills) expect(f).toBe(accent)
  const strokes = await bars.evaluateAll((els) => els.map((el) => getComputedStyle(el).stroke).filter((s) => s !== 'none'))
  for (const s of strokes) expect(s).toBe(accent)
  noErrors()
})

test('rodapé de Ajustes mostra a versão do app', async ({ page }) => {
  const { version } = JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')) as { version: string }
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText(`GymApp v${version} · dados só neste aparelho`)).toBeVisible()
})

test('lixeira do exercício pede um segundo toque e guarda cópia antes de remover', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await page.clock.install()
  await openApp(page)
  await openWorkoutA(page)
  // um bloco por lixeira (a supersérie é um bloco só)
  const exercises = page.getByRole('button', { name: /^Remover/ })
  await expect(exercises).toHaveCount(3)
  const trash = page.getByRole('button', { name: 'Remover exercício da ficha' }).first()
  await trash.click()
  // 1º toque só arma: nada some
  await expect(exercises).toHaveCount(3)
  const confirm = page.getByRole('button', { name: /^Remover\? Toque de novo/ })
  await expect(confirm).toBeVisible()
  // sem o 2º toque, volta a ser lixeira
  await page.clock.fastForward(4500)
  await expect(confirm).toBeHidden()
  await expect(exercises).toHaveCount(3)
  // 2 toques: remove, com cópia interna antes
  await trash.click()
  await page.getByRole('button', { name: /^Remover\? Toque de novo/ }).click()
  await expect(exercises).toHaveCount(2)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText(/^Antes de remover “.+” do Treino A — Ombros e Tronco$/)).toBeVisible()
  noErrors()
})

test('excluir treino guarda cópia interna antes', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await openWorkoutA(page)
  await page.getByRole('button', { name: 'Excluir este treino' }).click()
  await page.getByRole('button', { name: /Confirmar exclusão/ }).click()
  await expect(page.getByText('Treino A — Ombros e Tronco', { exact: true })).toBeHidden()
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText('Antes de excluir “Treino A — Ombros e Tronco”')).toBeVisible()
  noErrors()
})

test('"Restaurar ficha original" guarda as fichas atuais em Versões', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await openWorkoutA(page)
  // muda a ficha para ela deixar de ser a original
  await page.getByRole('button', { name: 'Excluir este treino' }).click()
  await page.getByRole('button', { name: /Confirmar exclusão/ }).click()

  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('button', { name: 'Restaurar fichas' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByText('Fichas restauradas. As anteriores foram guardadas em Rotina › Versões.')).toBeVisible()

  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  await expect(page.getByText('Treino A — Ombros e Tronco', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Versões', exact: true }).click()
  await expect(page.getByText('Ficha original', { exact: true })).toBeVisible()
  // a versão guardada é a de antes (só B e C)
  await page.getByRole('button', { name: /^Ficha 1/ }).click()
  await expect(page.getByText('Treino B — Pernas e Braços', { exact: true })).toBeVisible()
  await expect(page.getByText('Treino A — Ombros e Tronco', { exact: true })).toBeHidden()

  // restaurar de novo, já com as originais: nada muda e nenhuma versão repetida
  await page.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.getByRole('button', { name: 'Restaurar fichas' }).click()
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(page.getByText('As fichas já eram as originais: nada mudou.')).toBeVisible()
  // cópia interna só da restauração que mudou algo
  await expect(page.getByText('Antes de restaurar as fichas')).toHaveCount(1)
  noErrors()
})
