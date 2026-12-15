import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { exerciseHistory, findPrevLog, metGoal, nextWorkout, sessionVolume } from './progress'
import type { Session } from '../types'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
// "Agora" = 2 dias depois dos treinos de teste (startedAt 1000): sem isso, viraria volta de uma pausa de décadas.
const ctxOf = (sessions: Session[]) => suggestContext({ sessions, library: [], events: [], meta: {} }, 2 * 86_400_000)


function completeA(rir: number, actReps = 15): Session {
  const [a] = seedWorkouts()
  const s = buildSession(a, ctxOf([]))
  s.startedAt = 1000
  s.finishedAt = 2000
  const [cl, ss, myo] = s.blocks
  cl.exercises[0].sets.forEach((x) => { x.load = 24; x.blocks = [true, true, true]; x.done = true })
  cl.exercises[0].rir = rir
  for (const e of ss.exercises) e.sets.forEach((x) => { x.load = 22; x.reps = 8; x.done = true })
  myo.exercises[0].sets.forEach((x, i) => { x.load = 7.5; x.reps = i === 0 ? actReps : 4; x.done = true })
  return s
}

describe('progressão', () => {
  it('cluster exige RIR mínimo na última série', () => {
    expect(metGoal(completeA(1).blocks[0].exercises[0])).toBe(true)
    expect(metGoal(completeA(0).blocks[0].exercises[0])).toBe(false)
  })

  it('tradicional exige topo da faixa em todas as séries', () => {
    const s = completeA(1)
    const log = s.blocks[1].exercises[0]
    expect(metGoal(log)).toBe(true)
    log.sets[2].reps = 7
    expect(metGoal(log)).toBe(false)
  })

  it('myo exige 15 na ativação e todas as mini-séries', () => {
    expect(metGoal(completeA(1, 15).blocks[2].exercises[0])).toBe(true)
    expect(metGoal(completeA(1, 14).blocks[2].exercises[0])).toBe(false)
    const s = completeA(1)
    s.blocks[2].exercises[0].sets[4].done = false
    s.blocks[2].exercises[0].myoEnded = true
    expect(metGoal(s.blocks[2].exercises[0])).toBe(false)
  })

  it('meta batida sugere subir carga, mas mantém a carga anterior até você aceitar', () => {
    const prev = completeA(1)
    const next = buildSession(seedWorkouts()[0], ctxOf([prev]))
    const cl = next.blocks[0].exercises[0]
    expect(cl.suggestUp).toBe(26)
    expect(cl.sets.map((x) => x.load)).toEqual([24, 24, 24])
    const puxada = next.blocks[1].exercises[1]
    expect(puxada.sets[0].load).toBe(22)
    expect(puxada.suggestUp).toBe(24.5)
    expect(findPrevLog([prev], 'ex-desenv-halter')?.sets[0].load).toBe(24)
  })

  it('sem meta batida mantém a carga', () => {
    const prev = completeA(0)
    const cl = buildSession(seedWorkouts()[0], ctxOf([prev])).blocks[0].exercises[0]
    expect(cl.suggestUp).toBeUndefined()
    expect(cl.sets[0].load).toBe(24)
  })

  it('volume, evolução e próximo treino', () => {
    const s = completeA(1)
    // halteres contam em dobro: cluster 2×(3×24×6) + supino 2×(3×22×8) + puxada 3×22×8 + myo 7.5×(15+16)
    expect(sessionVolume(s)).toBe(Math.round(864 + 1056 + 528 + 232.5))
    const h = exerciseHistory([s], 'ex-supino-incl-halter')
    expect(h[0].maxLoad).toBe(22)
    expect(h[0].e1rm).toBeCloseTo(27.9, 1)
    expect(nextWorkout(seedWorkouts(), [s])?.id).toBe('w-b')
  })
})
