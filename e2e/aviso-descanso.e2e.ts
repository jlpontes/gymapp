import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { COACH_TOKEN, dumpDb, failOnErrors, fakePush, mockTimer, openApp, PUSH_ENDPOINT as ENDPOINT, presetCoach, skipTimer, type TimerReq as Req } from './helpers.ts'

/**
 * "Aviso com o app fechado" (Ajustes › Timer): o fim do descanso é agendado no Worker do Coach.
 * A rede é simulada (page.route) e o push do navegador também (nenhum teste chama o Worker nem um
 * serviço de push de verdade). O que o service worker faz com o push está em src/lib/pushSw.test.ts.
 */

const aviso = (page: Page) => page.getByRole('switch', { name: 'Aviso com o app fechado' })

async function turnOn(page: Page) {
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await aviso(page).click()
  await expect(page.getByText('Aviso ligado. Toque em “Testar aviso” e bloqueie o iPhone.')).toBeVisible()
  await expect(aviso(page)).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('button', { name: 'Voltar' }).click()
}

/** Treino A: os 3 blocos do Cluster da série 1 → descanso. */
async function startRest(page: Page) {
  await page.getByRole('button', { name: 'Começar treino' }).click()
  for (const b of [1, 2]) {
    await page.getByRole('button', { name: new RegExp(`^Bloco ${b} da série 1,`) }).click()
    await skipTimer(page) // micropausa: não ganha aviso
  }
  await page.getByRole('button', { name: /^Bloco 3 da série 1,/ }).click()
  await expect(page.getByText('Descanso', { exact: true })).toBeVisible()
}

/** Ajustes não abre no meio do treino (modo foco): descarta o treino antes. */
async function discardWorkout(page: Page) {
  await page.getByRole('button', { name: 'Descartar treino' }).click()
  await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Começar treino' })).toBeVisible()
}

const timerCalls = (reqs: Req[]) => reqs.filter((r) => r.path === '/v1/timer')

test('ligar, agendar ao começar o descanso, reagendar no +15, cancelar no Pular e desligar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await fakePush(page)
  await presetCoach(page)
  const reqs = await mockTimer(page)
  await openApp(page)
  await turnOn(page)

  // pediu a permissão (no toque), buscou a chave com o token e se inscreveu
  expect(await page.evaluate(() => (window as any).__push)).toMatchObject({ asked: 1, subscribed: 1 })
  expect(reqs.map((r) => `${r.method} ${r.path}`)).toEqual(['GET /v1/timer/chave'])
  expect(reqs[0]!.authorization).toBe(`Bearer ${COACH_TOKEN}`)
  // inscrição só no localStorage: fora do IndexedDB (e do backup)
  expect(JSON.parse((await page.evaluate(() => localStorage.getItem('gymapp:aviso-fechado')))!).inscricao.endpoint).toBe(ENDPOINT)
  expect(await dumpDb(page)).not.toContain(ENDPOINT)

  // micropausas não agendam; o descanso agenda
  await startRest(page)
  await expect.poll(() => timerCalls(reqs).length).toBe(1)
  const put = timerCalls(reqs)[0]!
  expect(put.method).toBe('PUT')
  expect(put.body.inscricao.endpoint).toBe(ENDPOINT)
  expect(Object.keys(put.body).sort()).toEqual(['fimEm', 'inscricao', 'seq']) // nada do treino vai junto
  expect(put.body.fimEm - (await page.evaluate(() => Date.now()))).toBeGreaterThan(30_000)

  // +15: agenda o fim novo
  await page.getByRole('button', { name: 'Mais 15 segundos' }).click()
  await expect.poll(() => timerCalls(reqs).length).toBe(2)
  const again = timerCalls(reqs)[1]!
  expect(again.method).toBe('PUT')
  expect(again.body.fimEm - put.body.fimEm).toBe(15_000)
  expect(again.body.seq).toBeGreaterThan(put.body.seq)

  // Pular: cancela aquele descanso
  await skipTimer(page)
  await expect.poll(() => timerCalls(reqs).length).toBe(3)
  expect(timerCalls(reqs)[2]).toMatchObject({ method: 'DELETE', body: { fimEm: again.body.fimEm } })
  expect(timerCalls(reqs)[2]!.body.seq).toBeGreaterThan(again.body.seq)

  // Desligar: apaga a inscrição no servidor e no iPhone
  await discardWorkout(page)
  expect(timerCalls(reqs)).toHaveLength(3) // sem descanso marcado, descartar não pede nada
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await aviso(page).click()
  await expect(page.getByText('Aviso desligado.')).toBeVisible()
  await expect(aviso(page)).toHaveAttribute('aria-checked', 'false')
  expect(reqs.at(-1)).toMatchObject({ method: 'DELETE', path: '/v1/timer/inscricao' })
  expect(await page.evaluate(() => (window as any).__push.unsubscribed)).toBe(1)
  expect(await page.evaluate(() => localStorage.getItem('gymapp:aviso-fechado'))).toBeNull()

  // desligado: o próximo descanso não chama nada
  const before = reqs.length
  await page.getByRole('button', { name: 'Voltar' }).click()
  await startRest(page)
  await skipTimer(page)
  await page.waitForTimeout(300)
  expect(reqs.length).toBe(before)
  noErrors()
})

test('app na tela no fim: cancela 5 s antes (só o bipe do app); bloqueou o iPhone: agenda de novo', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await page.clock.install()
  await fakePush(page, 'granted')
  await presetCoach(page)
  const reqs = await mockTimer(page)
  await openApp(page)
  await turnOn(page)
  await startRest(page)
  await expect.poll(() => timerCalls(reqs).length).toBe(1)
  const { fimEm } = timerCalls(reqs)[0]!.body

  // faltam 4 s com o app na tela: cancela
  await page.clock.fastForward(fimEm - (await page.evaluate(() => Date.now())) - 4_000)
  await expect.poll(() => timerCalls(reqs).length).toBe(2)
  expect(timerCalls(reqs)[1]).toMatchObject({ method: 'DELETE', body: { fimEm } })

  // bloqueou o iPhone com 4 s ainda: agenda de novo (com keepalive, para sair antes de o app congelar)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect.poll(() => timerCalls(reqs).length).toBe(3)
  expect(timerCalls(reqs)[2]).toMatchObject({ method: 'PUT', body: { fimEm } })

  // voltou depois do fim: nada mais é pedido (o aviso já foi)
  await page.clock.fastForward(10_000)
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await expect(page.getByText('Descanso', { exact: true })).toBeHidden()
  await page.waitForTimeout(300)
  expect(timerCalls(reqs)).toHaveLength(3)
  noErrors()
})

test('rede lenta ou fora do ar: o treino não espera e não mostra erro; Ajustes avisa discretamente', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await fakePush(page, 'granted')
  await presetCoach(page)
  let mode: 'ok' | 'hang' | 'abort' = 'ok'
  const reqs = await mockTimer(page, () => mode)
  await openApp(page)
  await turnOn(page)

  // servidor que nunca responde: o descanso aparece na hora e o treino segue
  mode = 'hang'
  await startRest(page)
  await expect.poll(() => timerCalls(reqs).length).toBe(1)
  await skipTimer(page)
  await page.getByRole('button', { name: /^Bloco 1 da série 2,/ }).click()
  await expect(page.getByText('Micropausa', { exact: true })).toBeVisible()
  await skipTimer(page)

  // fora do ar: nada aparece no treino
  mode = 'abort'
  await page.getByRole('button', { name: /^Bloco 2 da série 2,/ }).click()
  await skipTimer(page)
  await page.getByRole('button', { name: /^Bloco 3 da série 2,/ }).click()
  await expect(page.getByText('Descanso', { exact: true })).toBeVisible()
  await expect.poll(() => timerCalls(reqs).filter((r) => r.method === 'PUT').length).toBe(2)
  await expect(page.getByText(/não deu certo/)).toHaveCount(0)

  // descartar com o descanso marcado: cancela (e também falha, em silêncio)
  await discardWorkout(page)
  await expect.poll(() => timerCalls(reqs).filter((r) => r.method === 'DELETE').length).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText(/A última tentativa de marcar o aviso não deu certo/)).toBeVisible()
  noErrors()
})

test('sem Coach configurado: explica e não liga', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await fakePush(page)
  const reqs = await mockTimer(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText('Precisa do Coach (IA) configurado, mais abaixo nesta tela.')).toBeVisible()
  await aviso(page).click()
  await expect(page.getByText('Configure o Coach (IA), mais abaixo nesta tela, e ligue de novo.')).toBeVisible()
  await expect(aviso(page)).toHaveAttribute('aria-checked', 'false')
  expect(await page.evaluate(() => (window as any).__push.asked)).toBe(0)
  expect(reqs).toHaveLength(0)
  noErrors()
})

test('permissão negada no iPhone: explica onde ligar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await fakePush(page, 'denied')
  await presetCoach(page)
  const reqs = await mockTimer(page)
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await aviso(page).click()
  await expect(page.getByText(/Ajustes do iPhone › Notificações › GymApp/)).toBeVisible()
  await expect(aviso(page)).toHaveAttribute('aria-checked', 'false')
  expect(reqs).toHaveLength(0)
  noErrors()
})

test('o service worker do app carrega o aviso de reserva (push-sw.js)', async () => {
  const sw = readFileSync(new URL('../dist/sw.js', import.meta.url), 'utf8')
  expect(sw).toContain('importScripts("push-sw.js")')
  expect(readFileSync(new URL('../dist/push-sw.js', import.meta.url), 'utf8')).toContain("addEventListener('push'")
})
