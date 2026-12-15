import Dexie, { type Table } from 'dexie'
import type { Session } from '../types'

export interface KV {
  key: string
  value: unknown
}

/** Cópia completa dos dados, guardada no próprio aparelho. */
export interface Snapshot {
  id?: number
  at: number
  reason: string
  sessions: number
  data: string
}

/** Dados que não puderam ser lidos. Nunca são apagados automaticamente. */
export interface Quarantine {
  id?: number
  at: number
  source: string
  error: string
  raw: string
}

export class GymDB extends Dexie {
  kv!: Table<KV, string>
  sessions!: Table<Session, string>
  snapshots!: Table<Snapshot, number>
  quarantine!: Table<Quarantine, number>

  constructor(name = 'gymapp') {
    super(name)
    // Versões do banco: só acrescentar novas, nunca editar as antigas.
    this.version(1).stores({
      kv: 'key',
      sessions: 'id, startedAt, workoutId',
      snapshots: '++id, at',
      quarantine: '++id, at',
    })
  }
}

export const db = new GymDB()
