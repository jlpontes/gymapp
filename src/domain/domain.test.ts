import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { setReps } from '../lib/progress'
import { buildLibrary, upsertLibrary } from './library'
import { compare, entriesFor, isStagnant, prEvents, recordsOf, sessionsSincePR } from './signals'
import { consistency, setsPerMuscle, weekStart, weeklyCounts } from './analytics'
import { restStats } from './rest'
import type { Session } from '../types'
import { buildLog, buildSession } from './session'
import { suggestContext } from './suggest'
import type { Session as _S } from '../types'
const ctxOf = (sessions: _S[]) => suggestContext({ sessions, library: [], events: [], meta: {} }, Date.now())


const DAY = 86_400_000
const base = new Date(2026, 10, 2, 9).getTime() // segunda, 2/11/2026

/** Treino A com a mesma carga/reps no tradicional (supino inclinado). */
function sessionA(ts: number, load: number, reps: number): Session {
  const s = buildSession(seedWorkouts()[0], ctxOf([]))
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x, i) => {
        x.load = load
        x.reps = reps
        x.done = true
        x.doneAt = ts + i * 120_000
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

const SUPINO = 'ex-supino-incl-halter'

describe('sinais de progresso', () => {
  it('compara carga primeiro, depois reps na carga máxima', () => {
    const a = sessionA(base, 20, 8)
    const b = sessionA(base + 3 * DAY, 22, 6)
    const c = sessionA(base + 6 * DAY, 22, 7)
    const [ea, eb, ec] = entriesFor([a, b, c], SUPINO)
    expect(compare(ea, undefined).signal).toBe('first')
    expect(compare(eb, ea).signal).toBe('load_up')
    expect(compare(ec, eb).signal).toBe('reps_up')
    expect(compare(ea, eb).signal).toBe('down')
  })

  it('recordes e estagnação', () => {
    const list = [sessionA(base, 20, 8), ...Array.from({ length: 5 }, (_, i) => sessionA(base + (i + 1) * 3 * DAY, 20, 6))]
    const entries = entriesFor(list, SUPINO)
    expect(recordsOf(entries).maxLoad?.value).toBe(20)
    expect(sessionsSincePR(entries)).toBe(5)
    expect(isStagnant(entries)).toBe(true)
    expect(prEvents([...list, sessionA(base + 30 * DAY, 22, 6)], SUPINO, 'Supino')).toHaveLength(1)
  })
})

describe('painel', () => {
  it('séries por músculo: principal 1, secundário 0,5, aquecimento fora', () => {
    const s = sessionA(base, 20, 8)
    const lib = buildLibrary(seedWorkouts(), [])
    const m = setsPerMuscle([s], lib)
    const supinoSets = s.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === SUPINO)!.sets.length
    expect(m.chest).toBe(supinoSets)
    expect(m.triceps).toBeGreaterThanOrEqual(supinoSets / 2)
  })

  it('semanas começam na segunda e consistência usa a meta', () => {
    expect(new Date(weekStart(base + 2 * DAY)).getDay()).toBe(1)
    const list = [sessionA(base, 20, 8), sessionA(base + DAY, 20, 8), sessionA(base + 8 * DAY, 20, 8)]
    const w = weeklyCounts(list, 2, base + 9 * DAY)
    expect(w.map((x) => x.count)).toEqual([2, 1])
    expect(consistency(list, 3, 14, base + 13 * DAY)).toMatchObject({ done: 3, planned: 6, pct: 50 })
  })

  it('descanso real vem do horário de cada série', () => {
    const r = restStats([sessionA(base, 20, 8)], SUPINO)
    expect(r?.avg).toBe(120)
  })
})

describe('biblioteca', () => {
  it('renomear propaga para as fichas', () => {
    const d = { workouts: seedWorkouts(), library: buildLibrary(seedWorkouts(), []) }
    const e = d.library.find((x) => x.id === SUPINO)!
    upsertLibrary(d, { ...e, name: 'Supino inclinado 30°' })
    const names = d.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises)).filter((x) => x.id === SUPINO).map((x) => x.name)
    expect(names.length).toBeGreaterThan(0)
    expect(names.every((n) => n === 'Supino inclinado 30°')).toBe(true)
  })

  it('troca de exercício busca a carga do novo exercício', () => {
    const prev = sessionA(base, 20, 8)
    const def = { ...seedWorkouts()[0].blocks[0].exercises[0], id: SUPINO, type: 'traditional' as const }
    const log = buildLog(def, ctxOf([prev]))
    expect(log.sets[0].load).toBe(20)
  })

  it('minibloco parcial soma as reps reais', () => {
    const def = seedWorkouts()[0].blocks[0].exercises[0]
    expect(setReps({ load: 24, reps: null, done: true, blocks: [true, true, true], blockReps: [null, null, 1] }, def)).toBe(def.miniBlocks[0] + def.miniBlocks[1] + 1)
  })
})

describe('histórico guardado entre renders', () => {
  it('reaproveita na mesma lista e refaz quando um treino muda (immer)', async () => {
    const { produce } = await import('immer')
    const list = [sessionA(base, 20, 8)]
    const first = entriesFor(list, SUPINO)
    expect(entriesFor(list, SUPINO)).toBe(first)
    const next = produce(list, (d) => { d.push(sessionA(base + 3 * DAY, 22, 8)) })
    expect(entriesFor(next, SUPINO).map((e) => e.maxLoad)).toEqual([20, 22])
    expect(Object.isFrozen(first)).toBe(true)
  })
})
