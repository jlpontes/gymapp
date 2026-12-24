import { describe, expect, it } from 'vitest'
import type { LibraryExercise, Session, Workout } from '../types'
import { seedWorkouts } from '../data/seed'
import { findPrevLog, FREE_WORKOUT_ID, nextWorkout } from '../lib/progress'
import { initialState } from '../lib/defaults'
import { migrateData } from '../db/migrate'
import { libraryEntry } from './muscles'
import { addSet, canRemoveSet, extraBlocks, extraDef, freeWorkout, newPastDraft, pastSession, pastSetCount, removeSet, type PastDraft } from './freeWorkout'
import { buildSession } from './session'
import { suggestContext, suggestLoad } from './suggest'
import { nextWorkoutReason } from './routine'
import { entriesFor } from './signals'
import { exerciseRecords } from './records'
import { countSets } from './volume'
import { historyPoints } from './retorno'
import { exerciseFact } from './coachFacts'
import { inRange } from './analytics'
import { sessionText } from '../lib/coach'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 24, 9, 0).getTime()
const day = (n: number) => { const d = new Date(NOW - n * DAY); d.setHours(0, 0, 0, 0); return d.getTime() }
const workouts = seedWorkouts()
const SUPINO: LibraryExercise = libraryEntry('ex-supino-incl-halter', 'Supino Inclinado com Halteres', 'dumbbell')
const DESENV: LibraryExercise = libraryEntry('ex-desenv-halter', 'Desenvolvimento com Halteres', 'dumbbell')
const PECK: LibraryExercise = libraryEntry('novo-peck', 'Peck Deck', 'machine')

/** Treino A na ficha, com o supino a `load` kg, 3×`reps`. */
function routineA(daysAgo: number, load: number, reps: number): Session {
  const s = buildSession(workouts[0], suggestContext(initialState(), day(daysAgo)))
  s.startedAt = day(daysAgo) + 18 * 3_600_000
  s.finishedAt = s.startedAt + 3_600_000
  const log = s.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === SUPINO.id)!
  log.sets = log.sets.map(() => ({ load, reps, done: true }))
  return s
}
const reps = (load: number | null, r: number, warmup?: boolean) => ({ load, reps: r, ...(warmup ? { warmup } : {}) })
const past = (daysAgo: number, exercises: PastDraft['exercises']): PastDraft => ({ ...newPastDraft(day(daysAgo)), exercises })
const make = (d: PastDraft, sessions: Session[] = []) => pastSession(d, workouts, sessions, NOW)!

describe('treino que já passou', () => {
  it('o treino de 23/12: 5 exercícios, 2 com aquecimento, vira um treino livre finalizado', () => {
    const lib = (id: string, name: string, eq: LibraryExercise['equipment'] = 'machine') => libraryEntry(id, name, eq)
    const s = make(past(1, [
      { lib: SUPINO, rir: 1, sets: [reps(14, 12, true), reps(24, 8), reps(24, 8), reps(24, 7)] },
      { lib: PECK, rir: null, sets: [reps(50, 12), reps(50, 11), reps(50, 10)] },
      { lib: lib('n2', 'Remada Máquina Pronada'), rir: null, sets: [reps(30, 12, true), reps(60, 10), reps(60, 10), reps(60, 9)] },
      { lib: lib('n3', 'Peck Deck Invertido'), rir: null, sets: [reps(40, 12), reps(40, 12), reps(40, 12)] },
      { lib: DESENV, rir: null, sets: [reps(18, 10), reps(18, 9), reps(18, 8)] },
    ]))
    expect(s.workoutId).toBe(FREE_WORKOUT_ID)
    expect(new Date(s.startedAt).getDate()).toBe(23)
    expect(s.finishedAt! - s.startedAt).toBe(60 * 60_000)
    expect(s.blocks.map((b) => [!!b.warmup, b.exercises[0].sets.length])).toEqual([[true, 1], [false, 3], [false, 3], [true, 1], [false, 3], [false, 3], [false, 3]])
    expect(s.blocks.every((b) => b.extra)).toBe(true)
    // aquecimento não conta série; Desenvolvimento (Cluster na ficha) entra como séries normais
    expect(s.blocks.reduce((n, b) => n + countSets(b.exercises[0], b), 0)).toBe(15)
    expect(s.blocks.at(-1)!.exercises[0].def.type).toBe('traditional')
    // conta para a semana e passa na validação do backup
    expect(inRange([s], day(1), day(0))).toHaveLength(1)
    const back = migrateData(JSON.parse(JSON.stringify({ ...initialState(), sessions: [s] })))
    expect(back.sessions).toEqual([s])
  })

  it('séries sem reps ficam de fora; sem nenhuma série não há treino', () => {
    const d = past(1, [{ lib: PECK, rir: null, sets: [reps(50, 12), { load: 50, reps: null }, { load: null, reps: 0 }] }])
    expect(pastSetCount(d)).toBe(1)
    expect(make(d).blocks[0].exercises[0].sets).toHaveLength(1)
    expect(pastSession(past(1, [{ lib: PECK, rir: null, sets: [{ load: 50, reps: null }] }]), workouts, [], NOW)).toBeNull()
  })

  it('hoje de manhã: nunca começa nem termina no futuro', () => {
    const s = make(past(0, [{ lib: PECK, rir: null, sets: [reps(50, 12)] }]))
    expect(s.finishedAt!).toBeLessThanOrEqual(NOW)
  })
})

describe('treino livre não mexe na ficha', () => {
  const a = routineA(3, 24, 8)
  const free = make(past(1, [{ lib: SUPINO, rir: 3, sets: [reps(12, 12, true), reps(18, 12), reps(18, 12), reps(18, 12)] }]))
  const sessions = [a, free]
  const def = workouts[0].blocks[1].exercises[0]
  const ctx = (list: Session[]) => suggestContext({ ...initialState(), sessions: list }, NOW)

  it('a ordem das fichas continua de onde parou, e o Hoje explica', () => {
    expect(nextWorkout(workouts, sessions)?.id).toBe('w-b')
    expect(nextWorkoutReason(workouts, sessions, NOW)).toContain('O treino livre não muda a ordem.')
    expect(nextWorkout(workouts, [free])?.id).toBe('w-a')
    expect(nextWorkoutReason(workouts, [free], NOW)).toContain('Só treinos livres')
  })

  it('a carga e a sugestão da ficha são as da última vez na ficha', () => {
    expect(findPrevLog(sessions, SUPINO.id)!.sets[0].load).toBe(24)
    expect(suggestLoad(def, ctx(sessions))).toEqual(suggestLoad(def, ctx([a])))
    const next = buildSession(workouts[0], ctx(sessions)).blocks[1].exercises[0]
    expect(next.sets.map((s) => s.load)).toEqual([24, 24, 24])
  })

  it('exercício que nunca esteve na ficha usa a última vez fora dela, sem o aquecimento', () => {
    const s = make(past(1, [{ lib: PECK, rir: null, sets: [reps(20, 15, true), reps(50, 10)] }]))
    expect(findPrevLog([s], PECK.id)!.sets[0].load).toBe(50)
  })

  it('recorde vale; o aquecimento não vira um treino a mais do exercício', () => {
    const heavy = make(past(1, [{ lib: SUPINO, rir: 0, sets: [reps(12, 12, true), reps(28, 6)] }]))
    const list = [a, heavy]
    expect(exerciseRecords(list, SUPINO.id)!.maxLoad!.value).toBe(28)
    expect(entriesFor(list, SUPINO.id).map((e) => e.maxLoad)).toEqual([24, 28])
    expect(historyPoints(list, SUPINO.id).map((h) => h.top)).toEqual([24, 28])
    expect(sessionText(heavy)).toContain('Supino Inclinado com Halteres [aquecimento]')
  })

  it('só o aquecimento feito não conta como treino do exercício nem como queda', () => {
    const only = make(past(1, [{ lib: SUPINO, rir: null, sets: [reps(12, 12, true)] }]))
    expect(entriesFor([a, only], SUPINO.id)).toHaveLength(1)
    expect(findPrevLog([only], SUPINO.id)).toBeNull()
  })

  it('dor marcada no treino livre bloqueia o "subir" do Coach também na ficha', () => {
    const hurt = structuredClone(free)
    hurt.blocks[1].exercises[0].tags = ['dor']
    const fact = (list: Session[]) => exerciseFact({ ...initialState(), sessions: list }, a.blocks[1].exercises[0], NOW)
    expect(fact(sessions).allowed).toContain('subir')
    expect(fact([a, hurt]).allowed).not.toContain('subir')
  })
})

describe('acrescentar na hora', () => {
  const state = initialState()
  const ctx = suggestContext({ ...state, sessions: [routineA(3, 24, 7)] }, NOW)

  it('treino livre começa sem exercícios e recebe os blocos', () => {
    const s = buildSession(freeWorkout(), ctx)
    expect([s.workoutId, s.blocks.length]).toEqual([FREE_WORKOUT_ID, 0])
    const blocks = extraBlocks(SUPINO, { sets: 3, warmup: true }, workouts, ctx)
    expect(blocks.map((b) => [!!b.warmup, b.extra, b.exercises[0].sets.length])).toEqual([[true, true, 1], [false, true, 3]])
    expect(blocks[0].exercises[0].sets[0].load).toBeNull() // aquecimento em branco
    expect(blocks[1].exercises[0].sets[0].load).toBe(24) // a da última vez
  })

  it('usa a faixa de reps da ficha; Cluster vira séries normais 8–12', () => {
    expect(extraDef(SUPINO, workouts, [])).toMatchObject({ type: 'traditional', repMin: 6, repMax: 8, increment: 2 })
    expect(extraDef(DESENV, workouts, [])).toMatchObject({ type: 'traditional', repMin: 8, repMax: 12, sets: 3 })
    expect(extraDef(PECK, workouts as Workout[], [])).toMatchObject({ type: 'traditional', increment: 2.5 })
  })

  it('mais e menos série: nunca tira série feita e o RIR volta a ficar em branco', () => {
    const log = extraBlocks(PECK, { sets: 1, warmup: false }, workouts, ctx)[0].exercises[0]
    log.sets[0] = { load: 50, reps: 10, done: true }
    log.rir = 1
    expect(canRemoveSet(log)).toBe(false)
    addSet(log)
    expect([log.sets[1].load, log.sets[1].done, log.rir, log.def.sets]).toEqual([50, false, null, 2])
    removeSet(log)
    removeSet(log)
    expect(log.sets).toHaveLength(1)
  })
})
