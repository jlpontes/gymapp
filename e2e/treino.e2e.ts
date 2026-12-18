import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, longPress, openApp, readDb, skipTimer } from './helpers.ts'

/** Mesma revisão de e2e/acessibilidade.e2e.ts (axe WCAG 2.2 AA + alvos ≥ 44 pt), nos passos do treino. */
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

const rirButton = (page: Page, v: string, nth = 0) => page.getByRole('button', { name: v, exact: true }).nth(nth)

test('treino A completo: Cluster com parcial, supersérie, Myo-Reps guiado, finalizar', async ({ page }) => {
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
      await page.getByRole('button', { name: new RegExp(`^Bloco ${b} da série ${s},`) }).click()
      await skipTimer(page)
    }
  }
  await page.getByRole('button', { name: /^Bloco 1 da série 3,/ }).click()
  // micropausa de 15 s: sem −15/+15
  await expect(page.getByText('Micropausa', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Menos 15 segundos' })).toHaveCount(0)
  await skipTimer(page)
  await page.getByRole('button', { name: /^Bloco 2 da série 3,/ }).click()
  await skipTimer(page)
  // falta só o último minibloco: o RIR já aparece (tocar nele concluiria a série)
  await expect(page.getByText('Última série: ao terminar, toque no RIR')).toBeVisible()
  await audit(page, 'Cluster · RIR junto com o último bloco')
  // segurar o último minibloco: só saiu 1 rep (2+2+1)
  await longPress(page, /^Bloco 3 da série 3,/)
  const sheet = page.getByRole('dialog', { name: 'Série 3 · bloco 3' })
  await expect(sheet).toBeVisible()
  await sheet.getByRole('button', { name: '1', exact: true }).click()
  await skipTimer(page)
  await expect(page.getByText('RIR da última série')).toBeVisible()
  await rirButton(page, '1').click()

  // 2) Supersérie: abre sozinha depois do RIR; descanso só depois do A2
  await expect(page.getByText('Supersérie · descanso 120s após A2')).toBeVisible()
  await page.getByLabel('Carga').nth(0).fill('22')
  await page.getByLabel('Carga').nth(1).fill('40')
  for (let r = 0; r < 3; r++) {
    await page.locator(`#reps-1-0-${r}`).fill('8')
    await page.locator(`#reps-1-1-${r}`).fill('8')
    await page.getByRole('button', { name: 'Concluir série' }).first().click()
    await expect(page.getByRole('button', { name: 'Pular' })).toBeHidden()
    if (r < 2) {
      await page.getByRole('button', { name: 'Concluir série' }).first().click()
      await skipTimer(page)
    }
  }
  // A1 já feito: RIR normal. A2: o toque no RIR conclui a última série e começa o descanso.
  await rirButton(page, '2', 0).click()
  await rirButton(page, '1', 1).click()
  await skipTimer(page)

  // 3) Myo-Reps guiado: ativação → pausa no lugar → "Fiz 4" → mini abaixo da meta encerra sozinho
  await expect(page.getByRole('region', { name: 'Ativação' })).toBeVisible()
  await audit(page, 'Myo · ativação')
  await page.getByRole('button', { name: '? Como funciona' }).click()
  await expect(page.getByRole('dialog', { name: 'Como funciona o Myo-Reps' })).toBeVisible()
  await audit(page, 'Myo · como funciona')
  await page.getByRole('button', { name: 'Entendi' }).click()
  await page.getByLabel('Carga').first().fill('7,5')
  await page.locator('#reps-2-0-0').fill('15')
  await page.getByRole('button', { name: 'Concluir ativação · 15 reps' }).click()
  const pause = page.getByRole('region', { name: 'Pausa curta' })
  await expect(pause).toContainText('Respire 3 a 5 vezes. Mesma carga: 7,5 kg.')
  await expect(pause).toContainText('A seguir: mini 1 de 4')
  await audit(page, 'Myo · pausa curta')
  await skipTimer(page) // "Pular pausa", no lugar do passo
  for (const m of [1, 2]) {
    await expect(page.getByRole('region', { name: `Mini ${m} de 4` })).toContainText('Faça 4 reps')
    if (m === 2) await audit(page, 'Myo · mini 2')
    await page.getByRole('button', { name: 'Fiz 4' }).click()
    await skipTimer(page)
  }
  await page.getByRole('button', { name: 'Fiz 3' }).click()
  await expect(page.getByText('Myo-Reps terminado')).toBeVisible()
  await expect(page.getByText('Descanso', { exact: true })).toBeVisible()
  await skipTimer(page)
  await audit(page, 'Myo · terminado por falha')
  // corrigir: a mini 3 foi 4 → reabre; depois encerra à mão
  await page.getByRole('button', { name: '3 reps na mini 3: corrigir' }).click()
  await audit(page, 'Myo · corrigir')
  await page.getByRole('dialog', { name: 'Corrigir mini 3' }).getByRole('button', { name: '4', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Mini 4 de 4' })).toBeVisible()
  await page.getByRole('button', { name: 'Encerrar Myo-Reps' }).click()
  await expect(page.getByText('Myo-Reps encerrado')).toBeVisible()
  await skipTimer(page)
  await rirButton(page, '2').click()

  // 4) Salvar direto do fim da lista
  await audit(page, 'Treino · tudo feito')
  await page.getByRole('button', { name: 'Salvar treino' }).click()
  await expect(page.getByRole('heading', { name: 'Treino salvo ✓' })).toBeVisible()
  // backup em um toque logo depois de treinar
  await expect(page.getByText('1 treino ainda não está em nenhum backup.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Salvar backup' })).toBeVisible()
  await page.getByRole('button', { name: /^Etiquetar/ }).click()
  await audit(page, 'Resumo · etiquetas')
  await page.getByRole('button', { name: 'Dor', exact: true }).first().click()
  await page.getByRole('button', { name: 'Pronto' }).click()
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
  expect(cl.tags).toEqual(['dor'])
  for (const e of superset.exercises) expect(e.sets.every((s: any) => s.done && s.reps === 8 && typeof s.doneAt === 'number')).toBe(true)
  expect(superset.exercises.map((e: any) => e.sets[0].load)).toEqual([22, 40])
  expect(superset.exercises.map((e: any) => e.rir)).toEqual([2, 1])
  const my = myo.exercises[0]
  expect(my.myoEnded).toBe(true)
  expect(my.sets.map((s: any) => s.done)).toEqual([true, true, true, true, false])
  expect(my.sets.map((s: any) => s.reps)).toEqual([15, 4, 4, 4, null])
  expect(my.sets.slice(0, 4).every((s: any) => s.load === 7.5 && typeof s.doneAt === 'number')).toBe(true)
  expect(my.rir).toBe(2)
  noErrors()
})

test('recarregar no meio do treino não perde nada', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByLabel('Carga').first().fill('24')
  await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: /^Bloco 2 da série 1,/ }).click()
  await expect(page.getByText('Micropausa', { exact: true })).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.blocks[0].exercises[0].sets[0].blocks).toEqual([true, true, false])

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Treino A — Ombros e Tronco' })).toBeVisible()
  await expect(page.getByLabel('Carga').first()).toHaveValue('24')
  await expect(page.getByRole('button', { name: /^Bloco 1 da série 1,/ })).toHaveText('✓ 2')
  await expect(page.getByRole('button', { name: /^Bloco 2 da série 1,/ })).toHaveText('✓ 2')
  await expect(page.getByRole('button', { name: /^Bloco 3 da série 1,/ })).toHaveText('2')
  // o timer continua de onde estava (guarda o horário de término)
  await expect(page.getByText('Micropausa', { exact: true })).toBeVisible()

  // parcial sem toque longo: "Corrigir" no último bloco marcado (saiu 1 no bloco 2: a série acaba)
  await page.getByRole('button', { name: 'Corrigir bloco 2 da série 1' }).click()
  await page.getByRole('dialog', { name: 'Série 1 · bloco 2' }).getByRole('button', { name: '1', exact: true }).click()
  await expect(page.getByText('Descanso', { exact: true })).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.blocks[0].exercises[0].sets[0]).toMatchObject({
    done: true, blocks: [true, true, false], blockReps: [null, 1, null],
  })
  noErrors()
})

test('recarregar no meio do Myo-Reps volta no mesmo passo', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByRole('button', { name: /^3\/3:/ }).click()
  await page.getByLabel('Carga').first().fill('10')
  await page.locator('#reps-2-0-0').fill('14')
  await page.getByRole('button', { name: 'Concluir ativação · 14 reps' }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: 'Fiz 4' }).click()
  await expect(page.getByRole('region', { name: 'Pausa curta' })).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.blocks[2].exercises[0].sets.map((s: any) => s.reps)).toEqual([14, 4, null, null, null])

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Treino A — Ombros e Tronco' })).toBeVisible()
  // a pausa continua no lugar do passo, com o resumo do que já foi feito
  await expect(page.getByRole('region', { name: 'Pausa curta' })).toContainText('A seguir: mini 2 de 4')
  await expect(page.getByRole('button', { name: 'Ativ. 14 reps na ativação: corrigir' })).toBeVisible()
  await expect(page.getByRole('button', { name: '4 reps na mini 1: corrigir' })).toBeVisible()
  await skipTimer(page)
  await expect(page.getByRole('region', { name: 'Mini 2 de 4' })).toContainText('mesma carga · 10 kg')
  // desfazer a última etapa volta para a mini 1
  await page.getByRole('button', { name: '4 reps na mini 1: corrigir' }).click()
  await page.getByRole('button', { name: 'Desfazer mini 1' }).click()
  await expect(page.getByRole('region', { name: 'Mini 1 de 4' })).toBeVisible()
  noErrors()
})

test('voltar a um bloco concluído para corrigir carga e RIR não pula de volta sozinho', async ({ page }) => {
  // Bug real (vídeo de 15/12/2026): ao abrir o bloco 1/3 ou 2/3 já feitos, o app voltava sozinho para o 3/3
  // em menos de 1 s, e não dava para corrigir valores nem anotar o RIR.
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByLabel('Carga').first().fill('20')
  for (const s of [1, 2, 3])
    for (const b of [1, 2, 3]) {
      await page.getByRole('button', { name: new RegExp(`^Bloco ${b} da série ${s},`) }).click()
      await skipTimer(page)
    }
  await rirButton(page, '2').click()
  // o bloco 1 terminou: o app abre o 2 sozinho (uma vez)
  await expect(page.getByText(/Supersérie/).first()).toBeVisible()
  await expect(page.locator('#reps-1-0-0')).toBeVisible()

  // volta ao bloco 1 e fica lá
  await page.getByRole('button', { name: /^1\/3:/ }).click()
  await expect(page.getByRole('button', { name: /^Bloco 1 da série 1,/ })).toBeVisible()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('button', { name: /^Bloco 1 da série 1,/ })).toBeVisible()
  // corrige a carga da série 3 e o RIR
  await page.getByLabel('Carga').nth(2).fill('22')
  await rirButton(page, '3+').click()
  await page.waitForTimeout(1500)
  await expect(page.getByRole('button', { name: /^Bloco 1 da série 1,/ })).toBeVisible()
  await expect.poll(async () => (await readDb(page)).active?.blocks[0].exercises[0]).toMatchObject({ rir: 3 })
  expect((await readDb(page)).active.blocks[0].exercises[0].sets[2].load).toBe(22)
  noErrors()
})

test('treino sem nenhuma série feita não é salvo: o app oferece descartar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await expect(page.getByText('Nenhuma série concluída. Não há o que salvar: descartar este treino?')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Salvar', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Começar treino' })).toBeVisible()
  const db = await readDb(page)
  expect(db.sessions.length).toBe(0)
  expect(db.active).toBeFalsy()
  noErrors()
})

test('Ajustes › Som e música: por padrão toca junto com a música; "Sempre tocar" fica guardado no aparelho', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  const group = page.getByRole('group', { name: 'Som e música' })
  await expect(group.getByRole('button', { name: 'Junto com a música' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText(/A música continua tocando/)).toBeVisible()
  await group.getByRole('button', { name: 'Sempre tocar' }).click()
  await expect(page.getByText(/o iPhone para a música a cada bipe/)).toBeVisible()
  expect(await page.evaluate(() => localStorage.getItem('gymapp:som-modo'))).toBe('always')
  await page.reload()
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByRole('group', { name: 'Som e música' }).getByRole('button', { name: 'Sempre tocar' })).toHaveAttribute('aria-pressed', 'true')
  // som desligado: a escolha some
  await page.getByRole('switch', { name: 'Som ao terminar' }).click()
  await expect(page.getByRole('group', { name: 'Som e música' })).toHaveCount(0)
  noErrors()
})
