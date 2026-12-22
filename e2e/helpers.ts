import { expect, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const FIXTURES = join(import.meta.dirname, '../src/db/fixtures')
export const fixture = (name: string) => join(FIXTURES, name)
export const fixtureText = (name: string) => readFileSync(fixture(name), 'utf8')

/** Falha o teste se a página lançar qualquer erro de JavaScript. */
export function failOnErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return () => expect(errors, 'erros de JavaScript na página').toEqual([])
}

/** Abre o app e espera os dados carregarem. */
export async function openApp(page: Page) {
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Ajustes' }).or(page.getByRole('button', { name: 'Finalizar' }))).toBeVisible()
}

/** Dispensa o timer (descanso/micropausa) se estiver na tela. */
export async function skipTimer(page: Page) {
  const skip = page.getByRole('button', { name: 'Pular' })
  await expect(skip).toBeVisible()
  await skip.click()
  await expect(skip).toBeHidden()
}

/** Segura um botão (toque longo do iPhone). */
export async function longPress(page: Page, name: RegExp) {
  const el = page.getByRole('button', { name })
  await el.dispatchEvent('pointerdown')
  await page.waitForTimeout(600)
  await el.dispatchEvent('pointerup')
}

/** Lê direto do IndexedDB do app (sem passar pela interface). */
export async function readDb(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ schema: unknown; sessions: any[]; active: any; legacy: string | null }>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const tx = db.transaction(['kv', 'sessions'], 'readonly')
          const out = { schema: undefined as unknown, sessions: [] as any[], active: null as any, legacy: localStorage.getItem('gymapp:v1') }
          tx.objectStore('kv').get('schema').onsuccess = (e) => (out.schema = (e.target as IDBRequest).result?.value)
          tx.objectStore('kv').get('active').onsuccess = (e) => (out.active = (e.target as IDBRequest).result?.value ?? null)
          tx.objectStore('sessions').getAll().onsuccess = (e) => (out.sessions = (e.target as IDBRequest).result)
          tx.oncomplete = () => { db.close(); resolve(out) }
        }
      }),
  )
}

// ---------------------------------------------------------------------------------------------
// Coach (IA): API simulada com page.route (nenhum teste chama a API de verdade)

export const COACH_URL = 'https://coach.exemplo.dev'
export const COACH_TOKEN = 'token-de-teste-e2e-1234567890abcdef'
export const COACH_ANALYSIS = {
  resumo: 'Treino consistente: o supino chegou ao topo da faixa e a puxada está perto.',
  exercicios: [
    { nome: 'Supino Inclinado com Halteres', acao: 'subir', motivo: '3×8 com RIR 1: suba 2 kg por halter.' },
    { nome: 'Puxada Alta Pronada', acao: 'manter', motivo: 'Faltam 2 repetições na última série.' },
    { nome: 'Desenvolvimento com Halteres', acao: 'reduzir', motivo: 'Dor no ombro relatada: reduza 10% por uma sessão.' },
  ],
  alertas: ['Dor no ombro direito: pare se piorar e procure avaliação se durar mais de uma semana.'],
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

type CoachReply = { status?: number; body?: unknown; delayMs?: number; abort?: boolean; wait?: Promise<void> }

/** Responde POST /v1/analise com o que `reply` devolver. Retorna os pedidos recebidos. */
export async function mockCoach(page: Page, reply: () => CoachReply = () => ({ body: COACH_ANALYSIS })) {
  const requests: { authorization: string | undefined; body: { contexto: string } }[] = []
  await page.route(`${COACH_URL}/v1/analise`, async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    requests.push({ authorization: await req.headerValue('authorization') ?? undefined, body: req.postDataJSON() })
    const r = reply()
    if (r.wait) await r.wait
    if (r.delayMs) await new Promise((ok) => setTimeout(ok, r.delayMs))
    if (r.abort) return route.abort('failed')
    await route.fulfill({ status: r.status ?? 200, headers: CORS, contentType: 'application/json', body: JSON.stringify(r.body ?? {}) })
  })
  return requests
}

/** Deixa o Coach configurado antes de abrir o app (como se tivesse salvo em Ajustes). */
export async function presetCoach(page: Page) {
  await page.addInitScript(
    ({ url, token }) => localStorage.setItem('gymapp:coach', JSON.stringify({ url, token })),
    { url: COACH_URL, token: COACH_TOKEN },
  )
}

/** Restaura o backup de exemplo v4 (5 treinos) e descarta o treino em andamento que ele traz. */
export async function restoreSampleBackup(page: Page) {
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

/** Tudo o que o app guarda no IndexedDB, como texto (para procurar o que não deveria estar lá). */
export async function dumpDb(page: Page): Promise<string> {
  return page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const db = req.result
          const names = [...db.objectStoreNames]
          const tx = db.transaction(names, 'readonly')
          const out: Record<string, unknown> = {}
          for (const n of names) tx.objectStore(n).getAll().onsuccess = (e) => (out[n] = (e.target as IDBRequest).result)
          tx.oncomplete = () => { db.close(); resolve(JSON.stringify(out)) }
        }
      }),
  )
}

// ---------------------------------------------------------------------------------------------
// Aviso com o app fechado: push do navegador e rotas /v1/timer simulados (nada de Worker ou push de verdade)

export const PUSH_ENDPOINT = 'https://web.push.apple.com/inscricao-de-teste-e2e'
const SERVER_KEY = 'B' + 'A'.repeat(86)

export type TimerReq = { method: string; path: string; authorization: string | null; body: any }

/** Navegador com push simulado: permissão, inscrição e service worker falsos. */
export async function fakePush(page: Page, permission: NotificationPermission = 'default') {
  await page.addInitScript(
    ({ endpoint, permission }) => {
      const w = window as any
      w.__push = { permission, subscribed: 0, unsubscribed: 0, asked: 0 }
      let current: any = null
      const pushManager = {
        getSubscription: async () => current,
        subscribe: async (o: { applicationServerKey: ArrayBuffer }) => {
          w.__push.subscribed++
          current = {
            endpoint,
            options: { applicationServerKey: o.applicationServerKey },
            toJSON: () => ({ endpoint, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }),
            unsubscribe: async () => { w.__push.unsubscribed++; current = null; return true },
          }
          return current
        },
      }
      const reg = { pushManager, getNotifications: async () => [] }
      if (!('PushManager' in window)) w.PushManager = function PushManager() {}
      class FakeNotification {
        static get permission() { return w.__push.permission }
        static async requestPermission() { w.__push.asked++; return (w.__push.permission = 'granted') }
      }
      w.Notification = FakeNotification
      Object.defineProperty(navigator.serviceWorker, 'ready', { configurable: true, get: () => Promise.resolve(reg) })
      navigator.serviceWorker.getRegistration = async () => reg as any
    },
    { endpoint: PUSH_ENDPOINT, permission },
  )
}

const TIMER_CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS',
}

/** Worker do Coach simulado: rotas /v1/timer. `reply` pode atrasar ou derrubar a resposta. */
export async function mockTimer(page: Page, reply: (r: TimerReq) => Promise<'ok' | 'abort' | 'hang'> | 'ok' | 'abort' | 'hang' = () => 'ok') {
  const requests: TimerReq[] = []
  await page.route(`${COACH_URL}/v1/timer**`, async (route) => {
    const req = route.request()
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: TIMER_CORS })
    const r: TimerReq = { method: req.method(), path: new URL(req.url()).pathname, authorization: await req.headerValue('authorization'), body: req.postDataJSON() }
    requests.push(r)
    const what = await reply(r)
    if (what === 'abort') return route.abort('failed')
    if (what === 'hang') return // nunca responde (o app desiste sozinho em 5 s)
    const body = r.path.endsWith('/chave') ? { chavePublica: SERVER_KEY } : r.method === 'PUT' ? { estado: 'agendado', fimEm: r.body.fimEm } : { estado: 'cancelado' }
    await route.fulfill({ status: 200, headers: TIMER_CORS, contentType: 'application/json', body: JSON.stringify(body) })
  })
  return requests
}
