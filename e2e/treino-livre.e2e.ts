import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, openApp, readDb, restoreSampleBackup, skipTimer } from './helpers.ts'

/** Fora da ficha: treino livre na hora, exercício acrescentado e treino que já passou (pedido do dono em 24/12/2026). */

const shot = (page: Page, name: string) => (process.env.SHOTS ? page.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : undefined)

async function addNew(page: Page, name: string) {
  await page.getByRole('button', { name: '+ Exercício' }).click()
  await page.getByPlaceholder('Buscar').fill(name)
  await page.getByRole('button', { name: /^\+ Criar novo/ }).click()
  await page.getByRole('dialog', { name: 'Novo exercício' }).getByRole('button', { name: 'Salvar' }).click()
}

test('treino livre: monta na hora, com aquecimento, e a ordem das fichas não muda', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await restoreSampleBackup(page)
  const next = await page.getByRole('heading', { level: 2 }).first().textContent()
  await shot(page, '1-hoje')
  await page.getByRole('button', { name: /^Treino livre/ }).click()
  await page.getByRole('dialog', { name: 'Como você está hoje?' }).getByRole('button', { name: /^(Estou bem|Começar)/ }).first().click()
  await expect(page.getByText('Monte na hora')).toBeVisible()
  await shot(page, '2-vazio')

  // da biblioteca, com aquecimento
  await page.getByRole('button', { name: '+ Exercício' }).click()
  await page.getByRole('button', { name: /^Supino Inclinado com Halteres/ }).click()
  await page.getByRole('switch', { name: /aquecimento antes/ }).click()
  await shot(page, '3-acrescentar')
  await page.getByRole('button', { name: 'Acrescentar ao treino' }).click()
  await page.getByRole('textbox', { name: 'Carga, série 1' }).fill('12')
  await page.getByRole('textbox', { name: 'Reps, série 1' }).fill('12')
  await page.getByRole('button', { name: /^Concluir série 1/ }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: /RIR 3|^3\+/ }).last().click()
  // abriu sozinho o bloco das séries valendo
  await expect(page.getByRole('textbox', { name: 'Carga, série 3' })).toBeVisible()
  await shot(page, '4-treino')

  // novo exercício, criado na hora; mais uma série; e tirar um que não vai fazer
  await addNew(page, 'Peck Deck')
  await page.getByRole('button', { name: 'Menos uma série' }).click()
  await page.getByRole('button', { name: 'Acrescentar ao treino' }).click()
  await page.getByRole('button', { name: '+ Série' }).click()
  await page.getByRole('textbox', { name: 'Carga, série 1' }).fill('50')
  await page.getByRole('textbox', { name: 'Reps, série 1' }).fill('12')
  await page.getByRole('button', { name: /^Concluir série 1/ }).click()
  await skipTimer(page)
  await expect(page.getByRole('button', { name: 'Tirar do treino' })).toHaveCount(0) // já começou
  await addNew(page, 'Remada Máquina')
  await page.getByRole('button', { name: 'Acrescentar ao treino' }).click()
  await page.getByRole('button', { name: 'Tirar do treino' }).click()
  await expect(page.getByText('Remada Máquina')).toHaveCount(0)

  // fechar o app no meio não perde nada
  await expect.poll(async () => (await readDb(page)).active?.blocks.length).toBe(3)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Treino livre' })).toBeVisible()
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(page.getByRole('dialog', { name: 'Treino salvo ✓' })).toBeVisible()
  await shot(page, '5-resumo')
  await page.getByRole('button', { name: 'Concluir' }).click()
  await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(next!)
  await expect(page.getByText('O treino livre não muda a ordem.')).toBeVisible()
  const s = (await readDb(page)).sessions.sort((a, b) => a.startedAt - b.startedAt).at(-1)
  expect(s.workoutId).toBe('livre')
  expect(s.blocks.map((b: any) => [!!b.warmup, b.extra, b.exercises[0].sets.length])).toEqual([[true, true, 1], [false, true, 3], [false, true, 3]])
  noErrors()
})

test('acrescentar exercício no meio da ficha vale só para aquele treino', async ({ page }) => {
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await addNew(page, 'Peck Deck')
  await page.getByRole('button', { name: 'Acrescentar ao treino' }).click()
  await expect(page.getByRole('heading', { name: /^Peck Deck/ })).toBeVisible()
  await page.getByRole('button', { name: 'Descartar treino' }).click()
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  await page.getByRole('button', { name: /^Treino A/ }).click()
  await expect(page.getByText('Peck Deck')).toHaveCount(0)
})

test('registrar um treino que já fiz: rascunho sobrevive a fechar o app e entra no Histórico no dia certo', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await page.clock.install({ time: new Date('2026-12-24T09:00:00-03:00') })
  await page.clock.resume()
  await openApp(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await page.getByRole('button', { name: 'Registrar treino que já fiz' }).click()
  const sheet = page.getByRole('dialog', { name: 'Registrar treino que já fiz' })
  await expect(sheet.getByLabel('Dia')).toHaveValue('2026-12-23')
  await expect(sheet.getByRole('button', { name: 'Salvar treino' })).toBeDisabled()
  await sheet.getByRole('button', { name: '+ Exercício' }).click()
  await page.getByRole('button', { name: /^Supino Inclinado com Halteres/ }).click()
  await sheet.getByRole('button', { name: '+ Aquecimento' }).click()
  await sheet.getByRole('textbox', { name: 'Carga, aquecimento' }).fill('14')
  await sheet.getByRole('textbox', { name: 'Reps, aquecimento' }).fill('12')
  await sheet.getByRole('textbox', { name: 'Carga, série 1' }).fill('24')
  await expect(sheet.getByRole('textbox', { name: 'Carga, série 3' })).toHaveValue('24') // a carga da 1ª desce
  for (const [i, r] of ['8', '8', '7'].entries()) await sheet.getByRole('textbox', { name: `Reps, série ${i + 1}` }).fill(r)
  await sheet.getByLabel('Nota (opcional)').fill('outra academia')
  await shot(page, '6-passado')
  await page.reload()
  await page.getByRole('button', { name: 'Registrar treino que já fiz' }).click() // também no Hoje
  await sheet.getByRole('button', { name: 'Salvar treino (4 séries)' }).click()
  const saved = page.getByRole('dialog', { name: 'Treino livre' })
  await expect(saved.getByText('24×8 24×8 24×7')).toBeVisible()
  await expect(saved.getByText('aquecimento')).toBeVisible()
  await shot(page, '7-historico')
  await expect.poll(async () => (await readDb(page)).sessions.length).toBe(1)
  const s = (await readDb(page)).sessions[0]
  expect(new Date(s.startedAt).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })).toBe('23/12/2026')
  expect(s.note).toBe('outra academia')
  // rascunho some depois de salvar
  await saved.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('button', { name: 'Registrar treino que já fiz' }).click()
  await expect(sheet.getByRole('button', { name: 'Salvar treino' })).toBeDisabled()
  noErrors()
})
