import type { AppState, Session } from '../types'
import { SCHEMA_VERSION } from '../types'
import { GymDB, db as defaultDb, type Snapshot } from './db'
import { migrateData } from './migrate'
import { initialState } from '../lib/defaults'

export const LEGACY_KEY = 'gymapp:v1'
const KV_KEYS = ['workouts', 'settings', 'active', 'timer', 'meta', 'library', 'body', 'events', 'routines'] as const
/** As últimas cópias internas que ficam sempre... */
export const MAX_SNAPSHOTS = 10
/** ...mais a primeira cópia de cada um destes últimos dias (um erro repetido não apaga a cópia boa de ontem). */
export const SNAPSHOT_DAYS = 7

export type LoadResult =
  | { ok: true; state: AppState; migrated: boolean }
  | { ok: false; error: string; quarantineId: number }

interface LoadOptions {
  db?: GymDB
  readLegacy?: () => string | null
}

const readLocalStorage = () => {
  try {
    return localStorage.getItem(LEGACY_KEY)
  } catch {
    return null
  }
}

/** Escreve o estado inteiro (usado na criação, migração, importação e restauração). */
export async function writeAll(state: AppState, db: GymDB = defaultDb) {
  await db.transaction('rw', db.kv, db.sessions, async () => {
    for (const k of KV_KEYS) await db.kv.put({ key: k, value: state[k] })
    await db.kv.put({ key: 'schema', value: SCHEMA_VERSION })
    await db.sessions.clear()
    await db.sessions.bulkPut(state.sessions)
  })
}

/** Grava só o que mudou entre dois estados (comparação por referência, via immer). */
export async function persistDiff(prev: AppState, next: AppState, db: GymDB = defaultDb) {
  if (prev === next) return
  await db.transaction('rw', db.kv, db.sessions, async () => {
    for (const k of KV_KEYS) if (prev[k] !== next[k]) await db.kv.put({ key: k, value: next[k] })
    if (prev.sessions !== next.sessions) {
      const before = new Map(prev.sessions.map((s) => [s.id, s]))
      const changed: Session[] = []
      for (const s of next.sessions) {
        if (before.get(s.id) !== s) changed.push(s)
        before.delete(s.id)
      }
      if (changed.length) await db.sessions.bulkPut(changed)
      if (before.size) await db.sessions.bulkDelete([...before.keys()])
    }
  })
}

async function quarantine(db: GymDB, source: string, raw: string, error: string) {
  return db.quarantine.add({ at: Date.now(), source, raw, error })
}

/**
 * Abre os dados. Regra de ouro: se algo não puder ser lido, NADA é sobrescrito;
 * o conteúdo vai para a quarentena e o app mostra a tela de recuperação.
 */
export async function loadAll(opts: LoadOptions = {}): Promise<LoadResult> {
  const db = opts.db ?? defaultDb
  const readLegacy = opts.readLegacy ?? readLocalStorage
  const schema = await db.kv.get('schema')

  if (!schema) {
    // Banco novo: primeira abertura ou migração do localStorage (v1)
    const raw = readLegacy()
    if (raw == null) {
      const state = initialState()
      await writeAll(state, db)
      return { ok: true, state, migrated: false }
    }
    try {
      const state = migrateData(JSON.parse(raw))
      await writeAll(state, db)
      await addSnapshot(state, 'Cópia da migração para o novo armazenamento', db)
      return { ok: true, state, migrated: true }
    } catch (e) {
      const error = (e as Error).message
      const quarantineId = await quarantine(db, 'localStorage (v1)', raw, error)
      return { ok: false, error, quarantineId }
    }
  }

  const rows = await db.kv.bulkGet([...KV_KEYS])
  const sessions = await db.sessions.toArray()
  const data: Record<string, unknown> = { version: schema.value, sessions }
  KV_KEYS.forEach((k, i) => (data[k] = rows[i]?.value))
  try {
    const state = migrateData(data)
    if (Number(schema.value) < SCHEMA_VERSION) {
      await db.snapshots.add({ at: Date.now(), reason: `Antes de atualizar os dados para a versão ${SCHEMA_VERSION}`, sessions: sessions.length, data: JSON.stringify(data) })
      await writeAll(state, db)
      return { ok: true, state, migrated: true }
    }
    return { ok: true, state, migrated: false }
  } catch (e) {
    const error = (e as Error).message
    const quarantineId = await quarantine(db, 'banco do app', JSON.stringify(data), error)
    return { ok: false, error, quarantineId }
  }
}

/**
 * Quais cópias internas apagar: ficam as MAX_SNAPSHOTS mais novas e, de cada um dos últimos SNAPSHOT_DAYS
 * dias (calendário do aparelho), a primeira do dia, que guarda como os dados estavam antes das ações daquele dia.
 */
export function snapshotsToDelete(list: readonly { id: number; at: number }[], now: number): number[] {
  const byAge = [...list].sort((a, b) => b.at - a.at || b.id - a.id) // empate no horário: a criada depois é a mais nova
  const keep = new Set(byAge.slice(0, MAX_SNAPSHOTS).map((s) => s.id))
  const today = new Date(now)
  for (let d = 0; d < SNAPSHOT_DAYS; d++) {
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d).getTime()
    const to = new Date(today.getFullYear(), today.getMonth(), today.getDate() - d + 1).getTime()
    const first = byAge.filter((s) => s.at >= from && s.at < to).at(-1)
    if (first) keep.add(first.id)
  }
  return list.filter((s) => !keep.has(s.id)).map((s) => s.id)
}

export async function addSnapshot(state: AppState, reason: string, db: GymDB = defaultDb) {
  const data = JSON.stringify({ ...state, timer: null })
  const now = Date.now()
  await db.snapshots.add({ at: now, reason, sessions: state.sessions.length, data })
  // só as chaves (id e horário): não carrega o conteúdo das cópias
  const [ats, ids] = await Promise.all([db.snapshots.orderBy('at').keys(), db.snapshots.orderBy('at').primaryKeys()])
  const remove = snapshotsToDelete(ids.map((id, i) => ({ id, at: Number(ats[i]) })), now)
  if (remove.length) await db.snapshots.bulkDelete(remove)
}

export async function listSnapshots(db: GymDB = defaultDb): Promise<Omit<Snapshot, 'data'>[]> {
  const all = await db.snapshots.orderBy('at').reverse().toArray()
  return all.map(({ data: _data, ...rest }) => rest)
}

export async function readSnapshot(id: number, db: GymDB = defaultDb): Promise<AppState> {
  const s = await db.snapshots.get(id)
  if (!s) throw new Error('Cópia não encontrada')
  return migrateData(JSON.parse(s.data))
}

export async function getQuarantine(id: number, db: GymDB = defaultDb) {
  return db.quarantine.get(id)
}

/** Junta um backup com os dados atuais sem apagar nada: sessões e fichas novas entram, as existentes ficam. */
export function mergeStates(current: AppState, incoming: AppState): AppState {
  const ids = new Set(current.sessions.map((s) => s.id))
  const wids = new Set(current.workouts.map((w) => w.id))
  return {
    ...current,
    sessions: [...current.sessions, ...incoming.sessions.filter((s) => !ids.has(s.id))],
    workouts: [...current.workouts, ...incoming.workouts.filter((w) => !wids.has(w.id))],
    library: [...current.library, ...incoming.library.filter((e) => !current.library.some((c) => c.id === e.id))],
    body: [...current.body, ...incoming.body.filter((e) => !current.body.some((c) => c.id === e.id))],
    events: [...current.events, ...incoming.events.filter((e) => !current.events.some((c) => c.id === e.id))],
    routines: [...current.routines, ...incoming.routines.filter((e) => !current.routines.some((c) => c.id === e.id))],
  }
}
