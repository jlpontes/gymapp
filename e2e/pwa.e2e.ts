import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { createServer, type Server } from 'node:http'
import { extname, join, normalize } from 'node:path'
import { failOnErrors, readDb, skipTimer } from './helpers.ts'

/**
 * App instalado (PWA) com o service worker LIGADO, como no iPhone:
 * - abre sem internet e dá para treinar;
 * - uma versão nova nunca interrompe o treino: o aviso só aparece depois de finalizar.
 *
 * Os outros testes bloqueiam o service worker (playwright.config.ts) para começar sempre do zero.
 */
test.use({ serviceWorkers: 'allow' })

// O Playwright só controla service workers de verdade no Chromium (no WebKit e no Firefox não há
// como esperar o service worker assumir a página nem simular "sem internet" para ele). O app em si
// usa o mesmo código nos dois; no iPhone o comportamento é o descrito em docs/IOS.md.
test.skip(({ browserName }) => browserName !== 'chromium', 'service worker só é controlável pelo Playwright no Chromium')

/** Espera o service worker instalar e passar a controlar a página. */
async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  // modo "prompt": na primeira visita o service worker instala, mas só controla a página depois de recarregar
  if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
}

async function home(page: Page) {
  await expect(page.getByRole('button', { name: 'Começar treino' })).toBeVisible()
}

async function startAndLogOneSet(page: Page) {
  // app novo: o próximo treino é o A (tem Cluster)
  await page.getByRole('button', { name: 'Começar treino' }).click()
  await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
  await skipTimer(page)
}

/** A primeira série do treino em andamento foi gravada no iPhone? */
async function firstSetLogged(page: Page) {
  const { active } = await readDb(page)
  const set = active?.blocks[0].exercises[0].sets[0]
  return !!(set?.done || set?.blocks?.some(Boolean))
}

async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('heading', { name: 'Treino salvo ✓' })).toBeVisible()
  await page.getByRole('button', { name: 'Concluir' }).click()
}

test('sem internet: o app abre do service worker e registra um treino', async ({ page, context }) => {
  const noErrors = failOnErrors(page)
  await page.goto('./')
  await home(page)
  await waitForServiceWorker(page)

  await context.setOffline(true)
  await page.reload()
  await home(page)
  expect(await page.evaluate(() => navigator.onLine)).toBe(false)
  // a fonte de títulos e números também vem do cache (não cai para a do sistema sem internet)
  expect(await page.evaluate(async () => (await document.fonts.load('800 28px "GymApp Display"')).length)).toBeGreaterThan(0)

  await startAndLogOneSet(page)
  // recarregar sem internet no meio do treino também abre (e não perde a série)
  await page.reload()
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  expect(await firstSetLogged(page)).toBe(true)
  await finish(page)
  await expect.poll(async () => (await readDb(page)).sessions.length).toBe(1)
  await context.setOffline(false)
  noErrors()
})

// ---------------------------------------------------------------------------------------------
// Atualização: um servidor próprio serve o build (dist/) e, ao virar a chave, entrega um sw.js
// diferente, como acontece quando sai uma versão nova no GitHub Pages.

const DIST = join(import.meta.dirname, '../dist')
const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json',
}
let server: Server
let origin = ''
let version = 1

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = normalize(new URL(req.url ?? '/', 'http://x').pathname).replace(/^(\.\.[/\\])+/, '')
    const file = path === '/' ? 'index.html' : path.slice(1)
    try {
      let body: Buffer | string = await readFile(join(DIST, file))
      if (file === 'sw.js' && version > 1) body = `${body}\n// versão ${version}\n`
      res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-cache' })
      res.end(body)
    } catch {
      res.writeHead(404)
      res.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const addr = server.address()
  origin = `http://127.0.0.1:${typeof addr === 'object' && addr ? addr.port : 0}/`
})

// no WebKit os testes são pulados e o servidor nem chega a ser criado
test.afterAll(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())))

test('versão nova não interrompe o treino: o aviso só aparece depois de finalizar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  version = 1
  await page.goto(origin)
  await home(page)
  await waitForServiceWorker(page)

  await startAndLogOneSet(page)
  // marca a página: se ela recarregar sozinha, a marca some
  await page.evaluate(() => { (window as unknown as { __mesmaPagina: boolean }).__mesmaPagina = true })

  // sai uma versão nova enquanto você treina
  version = 2
  await page.evaluate(async () => { await (await navigator.serviceWorker.getRegistration())?.update() })
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting), { timeout: 15_000 }).toBe(true)
  await page.waitForTimeout(1000) // tempo para o app reagir à versão nova, se fosse reagir

  // o treino continua na tela, sem aviso e sem recarregar
  await expect(page.getByText('Nova versão do GymApp disponível')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Finalizar' })).toBeVisible()
  expect(await firstSetLogged(page)).toBe(true)
  expect(await page.evaluate(() => (window as unknown as { __mesmaPagina?: boolean }).__mesmaPagina)).toBe(true)

  // depois de finalizar, o aviso aparece no Hoje
  await finish(page)
  await expect(page.getByText('Nova versão do GymApp disponível')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __mesmaPagina?: boolean }).__mesmaPagina)).toBe(true)

  // tocar em Atualizar troca a versão e mantém o treino salvo
  const reloaded = page.waitForEvent('load')
  await page.getByRole('button', { name: /Nova versão do GymApp disponível/ }).click()
  await reloaded
  await home(page)
  expect(await page.evaluate(() => (window as unknown as { __mesmaPagina?: boolean }).__mesmaPagina ?? false)).toBe(false)
  await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting)).toBe(false)
  await expect(page.getByText('Nova versão do GymApp disponível')).toHaveCount(0)
  await expect(page.getByText('Último treino')).toBeVisible()
  expect((await readDb(page)).sessions).toHaveLength(1)
  noErrors()
})
