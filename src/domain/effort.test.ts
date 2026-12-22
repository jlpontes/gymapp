import { describe, expect, it } from 'vitest'
import { blankExercise } from '../data/seed'
import { effortSpoken, effortSummary, rirLabel, rirMeaning, rpeLabel, rpeOf } from './effort'
import { exerciseLogs } from './records'
import type { Exercise, ExerciseLog, Session } from '../types'

const DAY = 86_400_000
const T0 = new Date(2026, 0, 5, 9).getTime()
const SUPINO = blankExercise({ id: 'supino', name: 'Supino', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 10 })
const WALL = blankExercise({ id: 'wall', name: 'Wall Sit', equipment: 'bodyweight', type: 'isometric', duration: 40, sets: 2 })

/** Um treino: séries [carga, reps] e o RIR da última série. */
function log(def: Exercise, sets: [number, number][], rir: number | null): ExerciseLog {
  return { exerciseId: def.id, def, sets: sets.map(([load, reps]) => ({ load, reps, done: true })), rir }
}
let n = 0
function session(ts: number, logs: ExerciseLog[], warmup = false): Session {
  n++
  return { id: `e${n}`, workoutId: 'w', workoutName: 'Treino', startedAt: ts, finishedAt: ts + 3600_000, blocks: logs.map((l, i) => ({ blockId: `b${i}`, rest: 120, warmup, exercises: [l] })) }
}
/** Treinos semanais: [carga, reps da última série, RIR]. */
const weekly = (rows: [number, number, number | null][], start = T0, gapDays = 7) =>
  rows.map(([load, reps, rir], i) => session(start + i * gapDays * DAY, [log(SUPINO, [[load, reps + 2], [load, reps + 1], [load, reps]], rir)]))
const summary = (sessions: Session[], def: Exercise = SUPINO) => effortSummary(exerciseLogs(sessions, def.id))

describe('RIR e RPE (o valor guardado é sempre o RIR; RPE = 10 − RIR)', () => {
  it('rótulos: 3 continua "3+" e o RPE dele é "≤7"', () => {
    expect([0, 1, 2, 3].map(rirLabel)).toEqual(['0', '1', '2', '3+'])
    expect([0, 1, 2, 3].map(rpeLabel)).toEqual(['10', '9', '8', '≤7'])
    expect(rirLabel(null)).toBe('—')
    expect(rpeLabel(null)).toBe('—')
    expect(rpeOf(1)).toBe(9)
    expect(rpeOf(null)).toBeNull()
  })

  it('significado em palavras (para o VoiceOver e a explicação)', () => {
    expect(rirMeaning(0)).toBe('nenhuma rep sobrando')
    expect(rirMeaning(1)).toBe('sobrava 1 rep')
    expect(rirMeaning(2)).toBe('sobravam 2 reps')
    expect(rirMeaning(3)).toBe('sobravam 3 ou mais')
  })
})

describe('cartão Esforço', () => {
  it('distribuição e média só com os treinos que têm RIR (sem RIR nunca vira 0)', () => {
    const s = summary(weekly([[24, 8, 2], [24, 8, null], [24, 8, 1], [24, 8, 0], [24, 8, 0]]))!
    expect(s.points).toHaveLength(5)
    expect(s.withRir).toBe(4)
    expect(s.distribution).toEqual({ 0: 2, 1: 1, 2: 1, 3: 0 })
    // média das 4 últimas com RIR: (2 + 1 + 0 + 0) ÷ 4
    expect(s.avgRir).toBe(0.8)
    expect(s.avgRpe).toBe(9.2)
    expect(s.points[1].rir).toBeNull()
  })

  it('sequência no limite: RIR 0 seguidos a partir do mais recente; sem RIR quebra a sequência', () => {
    expect(summary(weekly([[24, 8, 1], [24, 8, 0], [24, 8, 0]]))!.zeroStreak).toBe(2)
    expect(summary(weekly([[24, 8, 0], [24, 8, null], [24, 8, 0]]))!.zeroStreak).toBe(1)
    expect(summary(weekly([[24, 8, 0], [24, 8, 1]]))!.zeroStreak).toBe(0)
  })

  it('pausa de 14+ dias recomeça a sequência', () => {
    expect(summary(weekly([[24, 8, 0], [24, 8, 0]], T0, 20))!.zeroStreak).toBe(1)
  })

  it('tendência na mesma carga: RIR 0 → 1 → 2 com 24 kg = ficou mais fácil', () => {
    const t = summary(weekly([[22, 8, 0], [24, 8, 0], [24, 8, 1], [24, 8, 2]]))!.trendAtLoad
    expect(t).toMatchObject({ load: 24, from: 0, to: 2, sessions: 3, direction: 'easier' })
  })

  it('ficou mais difícil; carga mudou no meio = só conta a carga atual; menos de 3 treinos = sem tendência', () => {
    expect(summary(weekly([[24, 8, 2], [24, 8, 1], [24, 8, 0]]))!.trendAtLoad?.direction).toBe('harder')
    expect(summary(weekly([[24, 8, 2], [24, 8, 1], [26, 8, 0]]))!.trendAtLoad).toBeNull()
    expect(summary(weekly([[24, 8, 0], [24, 8, 2]]))!.trendAtLoad).toBeNull()
    // RIR igual do começo ao fim: sem tendência
    expect(summary(weekly([[24, 8, 1], [24, 8, 2], [24, 8, 1]]))!.trendAtLoad).toBeNull()
  })

  it('treino sem RIR no meio da sequência da mesma carga não entra na conta', () => {
    const t = summary(weekly([[24, 8, 0], [24, 8, null], [24, 8, 1], [24, 8, 2]]))!.trendAtLoad
    expect(t).toMatchObject({ from: 0, to: 2, sessions: 3 })
  })

  it('cada ponto traz a carga, as reps da última série e a queda de reps', () => {
    const p = summary(weekly([[24, 8, 1]]))!.points[0]
    expect(p).toMatchObject({ load: 24, lastReps: 8, firstReps: 10, rir: 1 })
  })

  it('texto para o VoiceOver', () => {
    const s = summary(weekly([[24, 8, 1], [24, 8, null], [24, 8, 3]]))!
    expect(effortSpoken(s.points)).toBe('Esforço na última série dos últimos 3 treinos, do mais antigo ao mais novo: 05/01 RIR 1, RPE 9; 12/01 sem RIR; 19/01 RIR 3+, RPE ≤7.')
  })

  it('só os 8 treinos mais recentes', () => {
    const rows: [number, number, number | null][] = Array.from({ length: 11 }, () => [24, 8, 1])
    expect(summary(weekly(rows))!.points).toHaveLength(8)
  })

  it('isometria não tem RIR; aquecimento não conta; sem treino = nada', () => {
    expect(summary([session(T0, [{ exerciseId: 'wall', def: WALL, sets: [{ load: null, reps: null, done: true }], rir: null }])], WALL)).toBeNull()
    expect(summary([session(T0, [log(SUPINO, [[10, 10]], 3)], true)])).toBeNull()
    expect(summary([])).toBeNull()
  })
})
