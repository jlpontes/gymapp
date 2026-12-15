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
export async function longPress(page: Page, name: string) {
  const el = page.getByRole('button', { name, exact: true })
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
