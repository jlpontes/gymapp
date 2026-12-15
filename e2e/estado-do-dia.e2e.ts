import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, fixture, openApp, readDb } from './helpers.ts'

/** Restaura um backup com histórico e volta para o Hoje sem treino em andamento. */
async function withHistory(page: Page) {
  // Relógio fixo logo depois do último treino do exemplo (13/10/2026): sem isso, o motor
  // de volta de afastamento veria meses parado e as sugestões viriam como "Voltar com".
  await page.clock.install({ time: new Date('2026-10-15T09:00:00-03:00') })
  await page.clock.resume()
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
}

test('sem histórico, "Começar treino" vai direto (nada para ajustar)', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await expect(page.getByRole('dialog', { name: 'Como você está hoje?' })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  expect((await readDb(page)).active.checkin).toBeUndefined()
  noErrors()
})

test('check-in: "Estou bem" começa com um toque e fica salvo', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await withHistory(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByRole('button', { name: /^Estou bem/ }).click()
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.checkin).toMatchObject({ ok: true, items: [] })
  noErrors()
})

test('check-in com adversidades ajusta as sugestões e mostra o aviso; fechar não começa', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await withHistory(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  const sheet = page.getByRole('dialog', { name: 'Como você está hoje?' })
  // fechar volta para o Hoje sem começar
  await sheet.getByRole('button', { name: 'Fechar' }).click()
  await expect(sheet).toBeHidden()
  await expect(page.getByRole('button', { name: 'Começar treino' })).toBeVisible()

  await page.getByRole('button', { name: 'Começar treino' }).click()
  await sheet.getByRole('button', { name: 'Dormi mal' }).click()
  await sheet.getByRole('button', { name: 'Bebi ontem / ressaca' }).click()
  await expect(sheet.getByRole('button', { name: 'Dormi mal' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByLabel('Body Battery').fill('20')
  await expect(sheet.getByRole('status')).toContainText('−15%')
  await expect(sheet.getByRole('status')).toContainText('sem tentar recorde')
  await sheet.getByRole('button', { name: 'Começar com ajuste' }).click()

  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Hoje: / }).first()).toBeVisible()
  await expect(page.getByText(/equilíbrio e reflexo/).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /Subir para/ })).toHaveCount(0)
  const active = (await readDb(page)).active
  expect(active.checkin).toMatchObject({ items: ['poorSleep', 'hangover'], bodyBattery: 20 })
  noErrors()
})
