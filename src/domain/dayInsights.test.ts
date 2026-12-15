import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import type { DayCheckIn, Session } from '../types'
import { dayInsights, learnedWeights, MIN_SAMPLE, sessionPerformance } from './dayInsights'
import { dayPlan } from './dayState'
import { buildSession } from './session'
import { suggestContext } from './suggest'

const DAY = 86_400_000
const T0 = new Date(2026, 0, 5, 9).getTime()

function session(i: number, load: number, checkin?: DayCheckIn): Session {
  const ts = T0 + i * 2 * DAY
  const s = buildSession(seedWorkouts()[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts, checkin))
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = load
        x.reps = 8
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

const ok: DayCheckIn = { at: 0, ok: true, items: [] }
const sleep: DayCheckIn = { at: 0, items: ['poorSleep'] }

/** 3 treinos de base, depois alterna: dia bom 100 kg, dia de sono ruim 94 kg. */
function history(pairs: number): Session[] {
  const out = [session(0, 100), session(1, 100), session(2, 100)]
  for (let i = 0; i < pairs; i++) {
    out.push(session(3 + 2 * i, 100, ok))
    out.push(session(4 + 2 * i, 94, sleep))
  }
  return out
}

describe('o que de fato afeta você', () => {
  it('mede o desempenho de cada treino contra o seu normal', () => {
    const list = history(1)
    const perf = sessionPerformance(list)
    expect(perf.has(list[0].id)).toBe(false) // sem base ainda
    expect(perf.get(list[3].id)).toBeCloseTo(0, 5)
    expect(perf.get(list[4].id)).toBeCloseTo(-0.06, 5)
  })

  it('com amostra pequena, diz que ainda não dá', () => {
    const r = dayInsights(history(MIN_SAMPLE - 1))
    const s = r.insights.find((i) => i.key === 'poorSleep')!
    expect(s.enough).toBe(false)
    expect(s.diff).toBeNull()
    expect(learnedWeights(history(MIN_SAMPLE - 1))).toEqual({})
  })

  it('com amostra suficiente: "nos dias de sono ruim, 6% menor"', () => {
    const list = history(MIN_SAMPLE + 2)
    const r = dayInsights(list)
    const s = r.insights.find((i) => i.key === 'poorSleep')!
    expect(s.enough).toBe(true)
    expect(s.diff).toBeLessThan(-0.04)
    expect(s.diff).toBeGreaterThan(-0.07)
    expect(r.checkins).toBe(2 * (MIN_SAMPLE + 2))
  })

  it('os pesos do ajuste passam a usar os seus dados (misturados com a estimativa inicial)', () => {
    const list = history(MIN_SAMPLE + 2)
    const w = learnedWeights(list)
    expect(w.poorSleep).toBeLessThan(0)
    expect(w.poorSleep).toBeGreaterThanOrEqual(-0.1)
    expect(dayPlan(sleep, undefined, w).factor).toBe(w.poorSleep)
  })

  it('uma adversidade que não afeta você nunca faz a sugestão subir', () => {
    const list = [session(0, 100), session(1, 100), session(2, 100)]
    for (let i = 0; i < 6; i++) {
      list.push(session(3 + 2 * i, 100, ok))
      list.push(session(4 + 2 * i, 104, sleep)) // dormiu mal e foi melhor
    }
    expect(learnedWeights(list).poorSleep).toBe(0)
  })
})
