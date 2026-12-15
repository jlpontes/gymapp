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

/** Foto de progresso. Fica só no aparelho (não entra no backup JSON). */
export interface Photo {
  id: string
  date: number
  pose: 'front' | 'side' | 'back'
  blob: Blob
  w: number
  h: number
}

export class GymDB extends Dexie {
  photos!: Table<Photo, string>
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
    this.version(2).stores({
      photos: 'id, date',
    })
  }
}

export const db = new GymDB()
