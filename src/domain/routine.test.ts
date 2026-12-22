import { describe, expect, it } from 'vitest'
import { archiveCurrent, currentRoutineStart, sameWorkouts } from './routine'
import { seedWorkouts } from '../data/seed'
import type { Session } from '../types'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 9, 5, 12)

const session = (id: string, startedAt: number, finished = true): Session =>
  ({ id, workoutId: 'w-a', workoutName: 'Treino A', startedAt, finishedAt: finished ? startedAt + 3600_000 : undefined, blocks: [] }) as unknown as Session

describe('currentRoutineStart', () => {
  it('usa o início registrado da versão atual', () => {
    expect(currentRoutineStart({ meta: { routineStartedAt: T0 }, sessions: [session('s1', T0 - 30 * DAY)] }, T0 + DAY)).toBe(T0)
  })
  it('dados antigos sem início: o primeiro treino finalizado', () => {
    const sessions = [session('s2', T0 + 7 * DAY), session('s1', T0), session('s0', T0 - DAY, false)]
    expect(currentRoutineStart({ meta: {}, sessions }, T0 + 30 * DAY)).toBe(T0)
  })
  it('sem treino nenhum: agora', () => {
    expect(currentRoutineStart({ meta: {}, sessions: [] }, T0)).toBe(T0)
  })
})

describe('archiveCurrent', () => {
  it('guarda uma cópia das fichas atuais com nome, início e fim certos', () => {
    const workouts = seedWorkouts()
    const state = { meta: { routineName: 'Ficha 2', routineStartedAt: T0 }, sessions: [], workouts }
    const v = archiveCurrent(state, T0 + 50 * DAY, 'v1')
    expect(v).toEqual({ id: 'v1', name: 'Ficha 2', startedAt: T0, endedAt: T0 + 50 * DAY, workouts })
    // cópia de verdade: mexer nas fichas depois não muda a versão guardada
    expect(v.workouts).not.toBe(workouts)
    workouts[0].name = 'Mudou'
    expect(v.workouts[0].name).not.toBe('Mudou')
  })
  it('sem nome registrado: "Ficha 1"', () => {
    const v = archiveCurrent({ meta: {}, sessions: [session('s1', T0)], workouts: [] }, T0 + DAY, 'v1')
    expect(v.name).toBe('Ficha 1')
    expect(v.startedAt).toBe(T0)
  })
})

describe('sameWorkouts', () => {
  it('fichas de fábrica são iguais a elas mesmas; qualquer mudança conta', () => {
    expect(sameWorkouts(seedWorkouts(), seedWorkouts())).toBe(true)
    const edited = seedWorkouts()
    edited[0].blocks[0].rest = 90
    expect(sameWorkouts(edited, seedWorkouts())).toBe(false)
  })
})
