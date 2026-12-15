import { expect, test } from '@playwright/test'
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
    await expect(page.getByText('5 treinos salvos')).toBeVisible()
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
