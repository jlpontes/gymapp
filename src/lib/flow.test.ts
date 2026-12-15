import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { blockFinished, rirCanFinish, rirVisible } from './flow'

const ctx = suggestContext({ sessions: [], library: [], events: [], meta: {} }, Date.now())
const treinoA = () => buildSession(seedWorkouts()[0], ctx)

describe('RIR junto com a última série', () => {
  it('tradicional: aparece quando só falta a última série', () => {
    const l = treinoA().blocks[1].exercises[0]
    expect(rirVisible(l)).toBe(false)
    l.sets[0].done = true
    expect(rirCanFinish(l)).toBe(false)
    l.sets[1].done = true
    expect(rirCanFinish(l)).toBe(true)
    expect(rirVisible(l)).toBe(true)
    l.sets[2].done = true
    expect(rirCanFinish(l)).toBe(false)
    expect(rirVisible(l)).toBe(true)
  })

  it('cluster: só quando falta apenas o último minibloco', () => {
    const l = treinoA().blocks[0].exercises[0]
    l.sets[0].done = l.sets[1].done = true
    l.sets[2].blocks = [true, false, false]
    expect(rirCanFinish(l)).toBe(false)
    l.sets[2].blocks = [true, true, false]
    expect(rirCanFinish(l)).toBe(true)
    // série terminada antes (minibloco parcial) já mostra o RIR normal
    l.sets[2].done = true
    expect(rirCanFinish(l)).toBe(false)
    expect(rirVisible(l)).toBe(true)
  })

  it('myo: só depois de terminar; isometria nunca', () => {
    const s = treinoA()
    const myo = s.blocks[2].exercises[0]
    expect(rirVisible(myo)).toBe(false)
    myo.sets[0].done = true
    expect(rirVisible(myo)).toBe(false)
    myo.myoEnded = true
    expect(rirVisible(myo)).toBe(true)
    expect(rirCanFinish(myo)).toBe(false)
    const iso = { ...myo, def: { ...myo.def, type: 'isometric' as const }, rir: 1 }
    expect(rirVisible(iso)).toBe(false)
  })
})

describe('passar para o próximo bloco', () => {
  it('só depois das séries e do RIR', () => {
    const b = treinoA().blocks[1]
    for (const e of b.exercises) e.sets.forEach((s) => (s.done = true))
    expect(blockFinished(b)).toBe(false)
    b.exercises[0].rir = 2
    expect(blockFinished(b)).toBe(false)
    b.exercises[1].rir = 1
    expect(blockFinished(b)).toBe(true)
  })
})
