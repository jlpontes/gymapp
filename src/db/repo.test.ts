import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { produce } from 'immer'
import { GymDB } from './db'
import { addSnapshot, listSnapshots, loadAll, mergeStates, persistDiff, readSnapshot, snapshotsToDelete } from './repo'
import { migrateData } from './migrate'
import { seedWorkouts } from '../data/seed'
import { initialState } from '../lib/defaults'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import type { Session as _S } from '../types'
const ctxOf = (sessions: _S[]) => suggestContext({ sessions, library: [], events: [], meta: {} }, Date.now())


let db: GymDB
let n = 0
beforeEach(() => {
  db = new GymDB(`test-${n++}`)
})

/** Estado no formato v1 (localStorage), com uma sessão finalizada. */
function legacyV1() {
  const s = buildSession(seedWorkouts()[0], ctxOf([]))
  s.finishedAt = s.startedAt + 1000
  const legacy = s.blocks[0].exercises[0] as unknown as Record<string, unknown>
  delete legacy.suggestUp
  legacy.bumped = true
  return { version: 1, workouts: seedWorkouts(), sessions: [s], active: null, timer: null, settings: { sound: false } }
}

describe('armazenamento', () => {
  it('migra o localStorage v1 para o IndexedDB sem perder nada', async () => {
    const raw = JSON.stringify(legacyV1())
    const r = await loadAll({ db, readLegacy: () => raw })
    expect(r.ok && r.migrated).toBe(true)
    if (!r.ok) return
    expect(r.state.sessions).toHaveLength(1)
    expect(r.state.settings.sound).toBe(false)
    expect(r.state.sessions[0].blocks[0].exercises[0].suggestApplied).toBe(true)
    // reabrir lê do banco novo
    const again = await loadAll({ db, readLegacy: () => null })
    expect(again.ok && again.state.sessions[0].id).toBe(r.state.sessions[0].id)
    expect(await listSnapshots(db)).toHaveLength(1)
  })

  it('dado ilegível vai para a quarentena e não é sobrescrito', async () => {
    const r = await loadAll({ db, readLegacy: () => '{"workouts": 3' })
    expect(r.ok).toBe(false)
    if (r.ok) return
    const q = await db.quarantine.get(r.quarantineId)
    expect(q?.raw).toBe('{"workouts": 3')
    expect(await db.kv.get('schema')).toBeUndefined()
  })

  it('banco com estrutura quebrada também não é sobrescrito', async () => {
    await loadAll({ db, readLegacy: () => null })
    await db.kv.put({ key: 'workouts', value: 'quebrado' })
    const r = await loadAll({ db })
    expect(r.ok).toBe(false)
    expect((await db.kv.get('workouts'))?.value).toBe('quebrado')
  })

  it('grava só o que mudou', async () => {
    const r = await loadAll({ db, readLegacy: () => JSON.stringify(legacyV1()) })
    if (!r.ok) throw new Error()
    const next = produce(r.state, (d) => {
      d.sessions[0].workoutName = 'editado'
      d.sessions.push({ ...d.sessions[0], id: 'novo' })
    })
    await persistDiff(r.state, next, db)
    expect(await db.sessions.count()).toBe(2)
    const removed = produce(next, (d) => { d.sessions = d.sessions.filter((s) => s.id !== 'novo') })
    await persistDiff(next, removed, db)
    expect(await db.sessions.count()).toBe(1)
    expect((await db.sessions.toArray())[0].workoutName).toBe('editado')
  })

  it('mesclar backup não apaga treinos existentes', () => {
    const a = migrateData(legacyV1())
    const b = migrateData(legacyV1())
    const merged = mergeStates(a, b)
    expect(merged.sessions).toHaveLength(2)
    const same = mergeStates(a, a)
    expect(same.sessions).toHaveLength(1)
  })

  it('guarda as 10 cópias mais novas, mais a primeira do dia, e restaura', async () => {
    const s = initialState()
    for (let i = 0; i < 12; i++) await addSnapshot(s, `c${i}`, db)
    const list = await listSnapshots(db)
    expect(list).toHaveLength(11)
    expect(list[0].reason).toBe('c11')
    expect(list.map((x) => x.reason)).toContain('c0') // como estava antes das ações de hoje
    expect(list.map((x) => x.reason)).not.toContain('c1')
    expect((await readSnapshot(list[0].id!, db)).workouts).toHaveLength(3)
  })

  it('um dia de muitas ações não apaga a cópia de ontem', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const s = initialState()
      vi.setSystemTime(new Date(2026, 11, 16, 20, 0))
      await addSnapshot(s, 'ontem', db)
      vi.setSystemTime(new Date(2026, 11, 17, 9, 0))
      for (let i = 0; i < 15; i++) await addSnapshot(s, `hoje ${i}`, db)
      const reasons = (await listSnapshots(db)).map((x) => x.reason)
      expect(reasons).toContain('ontem')
      expect(reasons).toContain('hoje 0')
      expect(reasons).toHaveLength(12)
    } finally {
      vi.useRealTimers()
    }
  })

  it('escolhe o que apagar: 10 mais novas + a primeira de cada um dos últimos 7 dias', () => {
    const now = new Date(2026, 11, 17, 12, 0).getTime()
    const H = 3_600_000
    const at = (daysAgo: number, hour: number) => new Date(2026, 11, 17 - daysAgo, hour).getTime()
    const list = [
      { id: 1, at: at(10, 9) }, // mais de 7 dias: sai
      { id: 2, at: at(6, 9) }, // primeira de 6 dias atrás: fica
      { id: 3, at: at(6, 18) }, // segunda do mesmo dia: sai
      { id: 4, at: at(1, 8) }, // primeira de ontem: fica
      ...Array.from({ length: 12 }, (_, i) => ({ id: 10 + i, at: now - (12 - i) * H / 4 })),
    ]
    expect(snapshotsToDelete(list, now).sort((a, b) => a - b)).toEqual([1, 3, 11])
    expect(snapshotsToDelete([], now)).toEqual([])
  })

  it('recusa backup de versão futura', () => {
    expect(() => migrateData({ ...initialState(), version: 99 })).toThrow(/mais nova/)
  })
})

describe('migração v2 → v3', () => {
  it('cria a biblioteca com grupos musculares e grava a versão nova', async () => {
    const v2 = { ...migrateData(legacyV1()) } as Record<string, unknown>
    delete v2.library
    v2.version = 2
    const r = await loadAll({ db, readLegacy: () => JSON.stringify(v2) })
    if (!r.ok) throw new Error(r.error)
    const supino = r.state.library.find((e) => e.id === 'ex-supino-incl-halter')
    expect(supino?.muscle).toBe('chest')
    expect(supino?.perSide).toBe(true)
    expect((await db.kv.get('schema'))?.value).toBe(3)
  })
})
