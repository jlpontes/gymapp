import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Myo-Reps guiado, passo a passo (ativação, ajuda, pausa curta, mini 2, mini abaixo da meta → fim
 * automático, corrigir), com 12 semanas de exemplo. Saída: myo-*.png na mesma pasta das capturas.
 */
const OUT = process.env.CAPTURAS_DIR ?? join(import.meta.dirname, '../../capturas')
const AMOSTRA = join(import.meta.dirname, '../amostra/amostra-12-semanas.json')
mkdirSync(OUT, { recursive: true })

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(OUT, `myo-${name}.png`) })
}

test('Myo-Reps passo a passo', async ({ page }) => {
  test.setTimeout(60_000)
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Começar treino' }).click()
  const ok = page.getByRole('button', { name: /^Estou bem/ })
  if (await ok.waitFor({ timeout: 3000 }).then(() => true, () => false)) await ok.click()
  await page.getByRole('button', { name: /^3\/3:/ }).click()
  await expect(page.getByRole('region', { name: 'Ativação' })).toBeVisible()
  await shot(page, '1-ativacao')

  await page.getByRole('button', { name: '? Como funciona' }).click()
  await shot(page, '2-ajuda')
  await page.getByRole('button', { name: 'Entendi' }).click()

  await page.getByRole('button', { name: /^Concluir ativação/ }).click()
  await page.waitForTimeout(1600)
  await shot(page, '3-pausa')
  await page.getByRole('button', { name: 'Pular pausa' }).click()
  await page.getByRole('button', { name: 'Fiz 4' }).click()
  await page.getByRole('button', { name: 'Pular pausa' }).click()
  await shot(page, '4-mini2')

  await page.getByRole('button', { name: 'Fiz 4' }).click()
  await page.getByRole('button', { name: 'Pular pausa' }).click()
  await page.getByRole('button', { name: 'Fiz 3' }).click()
  await expect(page.getByText('Myo-Reps terminado')).toBeVisible()
  await page.waitForTimeout(1600)
  await shot(page, '5-fim-automatico')

  await page.getByRole('button', { name: '3 reps na mini 3: corrigir' }).click()
  await shot(page, '6-corrigir')
})
