import { expect, test } from '@playwright/test'
import { failOnErrors, longPress, openApp, readDb, skipTimer } from './helpers.ts'

test('treino A completo: Cluster com parcial, supersérie, Myo-Reps encerrado, finalizar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await expect(page.getByText('Treino A — Ombros e Tronco').first()).toBeVisible()
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await expect(page.getByRole('heading', { name: 'Treino A — Ombros e Tronco' })).toBeVisible()

  // 1) Cluster 2+2+2: carga na série 1 vale para as próximas
  await page.getByLabel('Carga').first().fill('24')
  await expect(page.getByLabel('Carga').nth(2)).toHaveValue('24')
  for (const s of [1, 2]) {
    for (const b of [1, 2, 3]) {
      await page.getByRole('button', { name: `Bloco ${b} da série ${s}`, exact: true }).click()
      await skipTimer(page)
    }
  }
  await page.getByRole('button', { name: 'Bloco 1 da série 3', exact: true }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: 'Bloco 2 da série 3', exact: true }).click()
  await skipTimer(page)
  // segurar o último minibloco: só saiu 1 rep (2+2+1)
  await longPress(page, 'Bloco 3 da série 3')
  await expect(page.getByRole('heading', { name: 'Série 3 · bloco 3' })).toBeVisible()
  await page.getByRole('button', { name: '1', exact: true }).click()
  await skipTimer(page)
  // RIR aparece só depois da última série
  await page.getByRole('button', { name: '1', exact: true }).click()

  // 2) Supersérie: abre sozinha; descanso só depois do A2
  await expect(page.getByText('Supersérie · descanso 120s após A2')).toBeVisible()
  await page.getByLabel('Carga').nth(0).fill('22')
  await page.getByLabel('Carga').nth(1).fill('40')
  for (let r = 0; r < 3; r++) {
    await page.locator(`#reps-1-0-${r}`).fill('8')
    await page.locator(`#reps-1-1-${r}`).fill('8')
    await page.getByRole('button', { name: 'Concluir série' }).first().click()
    await expect(page.getByRole('button', { name: 'Pular' })).toBeHidden()
    await page.getByRole('button', { name: 'Concluir série' }).first().click()
    await skipTimer(page)
  }

  // 3) Myo-Reps: ativação + 2 minis e encerra
  // espera o bloco do Myo abrir sozinho antes de digitar
  await expect(page.locator('#reps-2-0-0')).toBeVisible()
  await page.getByLabel('Carga').first().fill('7,5')
  await page.locator('#reps-2-0-0').fill('15')
  await page.getByRole('button', { name: 'Concluir série' }).click()
  await skipTimer(page)
  for (const m of [1, 2]) {
    await page.getByRole('button', { name: `Concluir mini-série ${m}` }).click()
    await skipTimer(page)
  }
  await page.getByRole('button', { name: 'Encerrar Myo-Reps' }).click()
  await skipTimer(page)
  await expect(page.getByText('Myo-Reps encerrado.')).toBeVisible()

  // 4) Finalizar
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Treino salvo ✓' })).toBeVisible()
  await page.getByRole('button', { name: 'Concluir' }).click()
  await expect(page.getByText('Último treino')).toBeVisible()
  await expect(page.getByText('Treino B — Pernas e Braços').first()).toBeVisible()

  // O que ficou gravado no iPhone
  await expect.poll(async () => (await readDb(page)).sessions.length).toBe(1)
  const { sessions, active } = await readDb(page)
  expect(active).toBeNull()
  const [cluster, superset, myo] = sessions[0].blocks
  const cl = cluster.exercises[0]
  expect(cl.sets.map((s: any) => s.load)).toEqual([24, 24, 24])
  expect(cl.sets[2].blockReps).toEqual([null, null, 1])
  expect(cl.rir).toBe(1)
  for (const e of superset.exercises) expect(e.sets.every((s: any) => s.done && s.reps === 8 && typeof s.doneAt === 'number')).toBe(true)
  expect(superset.exercises.map((e: any) => e.sets[0].load)).toEqual([22, 40])
  const my = myo.exercises[0]
  expect(my.myoEnded).toBe(true)
  expect(my.sets.map((s: any) => s.done)).toEqual([true, true, true, false, false])
  expect(my.sets[0]).toMatchObject({ load: 7.5, reps: 15 })
  noErrors()
})

test('recarregar no meio do treino não perde nada', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByLabel('Carga').first().fill('24')
  await page.getByRole('button', { name: 'Bloco 1 da série 1', exact: true }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: 'Bloco 2 da série 1', exact: true }).click()
  await expect(page.getByText('Micropausa')).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.blocks[0].exercises[0].sets[0].blocks).toEqual([true, true, false])

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Treino A — Ombros e Tronco' })).toBeVisible()
  await expect(page.getByLabel('Carga').first()).toHaveValue('24')
  await expect(page.getByRole('button', { name: 'Bloco 1 da série 1', exact: true })).toHaveText('✓ 2')
  await expect(page.getByRole('button', { name: 'Bloco 2 da série 1', exact: true })).toHaveText('✓ 2')
  await expect(page.getByRole('button', { name: 'Bloco 3 da série 1', exact: true })).toHaveText('2')
  // o timer continua de onde estava (guarda o horário de término)
  await expect(page.getByText('Micropausa')).toBeVisible()
  noErrors()
})
