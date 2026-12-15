import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import type { Exercise, ExerciseLog, Meta, Session, TimelineEvent } from '../types'
import { emptySets } from '../lib/progress'
import { buildLibrary } from './library'
import { entriesFor, prEvents, recordsOf } from './signals'
import { suggestContext, suggestLoad } from './suggest'
import { RETURN_RULES, breakDiscount, rampDays, returnStatus, roundDown } from './retorno'

const DAY = 86_400_000
const WEEK = 7 * DAY
const T0 = new Date(2026, 0, 5, 9).getTime() // segunda, 5/1/2026
const [A, B] = seedWorkouts()
const SUPINO = A.blocks[1].exercises[0] // halter, +2 kg, 3 × 6–8
const ELEV_POLIA = A.blocks[2].exercises[0] // polia, Myo
const LEG = B.blocks[1].exercises[0] // leg press, Cluster, +5 kg
const library = buildLibrary(seedWorkouts(), [])

interface Plan {
  def: Exercise
  load: number
  /** bateu a meta (topo da faixa / todos os blocos) */
  hit?: boolean
  rir?: number
}

function logOf({ def, load, hit = true, rir = 2 }: Plan): ExerciseLog {
  const sets = emptySets(def).map((s, i) => {
    if (def.type === 'cluster') return { ...s, load, done: true, blocks: def.miniBlocks.map(() => true), ...(hit ? {} : { blockReps: def.miniBlocks.map((m, j) => (j === 0 ? m - 1 : m)) }) }
    if (def.type === 'myo') return { ...s, load, done: true, reps: i === 0 ? (hit ? def.repMax : def.repMin) : def.miniReps }
    return { ...s, load, done: true, reps: hit ? def.repMax : def.repMin }
  })
  return { exerciseId: def.id, def, sets, rir }
}

let seq = 0
function session(ts: number, ...plans: Plan[]): Session {
  return { id: `s${seq++}`, workoutId: 'w', workoutName: 'Treino', startedAt: ts, finishedAt: ts + 3600_000, blocks: [{ blockId: 'b', rest: 90, exercises: plans.map(logOf) }] }
}

/** N semanas de supino com a mesma carga, bateu a meta com RIR 2. Devolve as sessões e a data do último. */
function weeksOf(n: number, ...plans: Plan[]): { list: Session[]; last: number } {
  const list = Array.from({ length: n }, (_, i) => session(T0 + i * WEEK, ...plans))
  return { list, last: T0 + (n - 1) * WEEK }
}

const ctx = (sessions: Session[], now: number, events: TimelineEvent[] = [], meta: Meta = {}) =>
  suggestContext({ sessions, library, events, meta }, now)

describe('desconto por tempo parado', () => {
  it('faixas: até 2 semanas nada; 2–4: 5–10%; 4–8: 15–20%; 8–16: 25–30%; >16: 35–40%', () => {
    expect(breakDiscount(10)).toBe(0)
    expect(breakDiscount(14)).toBe(0)
    for (const [days, lo, hi] of [[15, 0.05, 0.1], [28, 0.05, 0.1], [35, 0.15, 0.2], [56, 0.15, 0.2], [70, 0.25, 0.3], [140, 0.35, 0.4], [400, 0.4, 0.4]]) {
      expect(breakDiscount(days)).toBeGreaterThanOrEqual(lo)
      expect(breakDiscount(days)).toBeLessThanOrEqual(hi)
    }
  })

  it('arredonda para baixo num múltiplo do incremento (pesos reais da academia)', () => {
    expect(roundDown(26 * 0.8, 2)).toBe(20)
    expect(roundDown(210 * 0.8, 5)).toBe(165)
    expect(roundDown(7.5 * 0.9, 2.5)).toBe(5)
    expect(roundDown(12.5 * 0.8, 2)).toBe(10)
    expect(roundDown(0.4, 2)).toBe(2)
  })

  it('cada faixa vira uma sugestão "voltar com" sobre a carga do último treino normal', () => {
    const { list, last } = weeksOf(6, { def: SUPINO, load: 26 })
    // 10 dias: treino em dia, regra normal
    expect(suggestLoad(SUPINO, ctx(list, last + 10 * DAY))).toMatchObject({ source: 'progress', load: 28 })
    for (const [days, band] of [[21, 1], [35, 2], [70, 3], [140, 4]] as const) {
      const s = suggestLoad(SUPINO, ctx(list, last + days * DAY))!
      const { from, to } = RETURN_RULES.bands[band]
      expect(s.source).toBe('return')
      expect(s.load).toBeLessThanOrEqual(26 * (1 - from))
      expect(s.load).toBeGreaterThanOrEqual(26 * (1 - to) - SUPINO.increment)
      expect(s.reason).toMatch(/parado: −\d+% sobre 26 kg de antes/)
      expect(s.pr).toEqual({ load: 26, reps: 8 })
      expect(!!s.light).toBe(days > RETURN_RULES.fewerSetsAfterDays)
    }
  })

  it('o desconto é sobre a carga normal de antes, não sobre o recorde antigo', () => {
    const old = session(T0 - 20 * WEEK, { def: SUPINO, load: 30 }) // recorde de meses atrás
    const { list, last } = weeksOf(4, { def: SUPINO, load: 24 })
    const s = suggestLoad(SUPINO, ctx([old, ...list], last + 35 * DAY))!
    expect(s.reason).toContain('sobre 24 kg')
    expect(s.pr?.load).toBe(30)
  })

  it('exercício parado, mas treinando outras coisas, conta só metade dos dias', () => {
    const supino = session(T0, { def: SUPINO, load: 26 })
    const legs = Array.from({ length: 6 }, (_, i) => session(T0 + (i + 1) * WEEK, { def: LEG, load: 200 }))
    // 6 semanas sem supino, treinando pernas toda semana: conta como 3 semanas
    const s = suggestLoad(SUPINO, ctx([supino, ...legs], T0 + 42 * DAY))!
    expect(s.source).toBe('return')
    expect(s.reason).toContain('sem este exercício')
    expect(s.load).toBe(24)
  })
})

describe('rampa de volta', () => {
  /** Treina toda semana aplicando a sugestão (meta batida, RIR 2) e devolve as cargas usadas. */
  function climb(def: Exercise, before: number, offWeeks: number, maxSessions = 20) {
    const { list, last } = weeksOf(6, { def, load: before })
    const sessions = [...list]
    let now = last + offWeeks * WEEK
    const loads: number[] = []
    const sources: string[] = []
    for (let i = 0; i < maxSessions; i++) {
      const s = suggestLoad(def, ctx(sessions, now))
      sources.push(s?.source ?? 'none')
      if (!s || s.source !== 'return') break
      loads.push(s.load)
      sessions.push(session(now, { def, load: s.load }))
      now += WEEK
    }
    return { loads, sources, sessions, now }
  }

  it('sobe a cada treino bom e termina exatamente na carga de antes; depois volta a regra normal', () => {
    const { loads, sources } = climb(SUPINO, 26, 10)
    expect(loads[0]).toBeLessThan(26 * 0.76)
    expect(loads.at(-1)).toBe(26)
    for (let i = 1; i < loads.length; i++) expect(loads[i]).toBeGreaterThan(loads[i - 1])
    // ≈ metade do tempo parado (10 semanas → ~5 treinos deste exercício)
    expect(loads.length).toBeGreaterThanOrEqual(4)
    expect(loads.length).toBeLessThanOrEqual(7)
    expect(sources.at(-1)).toBe('progress')
  })

  it('com folga grande, sobe mais rápido que a progressão normal (+incremento)', () => {
    const { loads } = climb(LEG, 210, 10)
    expect(loads.at(-1)).toBe(210)
    expect(Math.max(...loads.slice(1).map((l, i) => l - loads[i]))).toBeGreaterThan(LEG.increment)
    expect(loads.length).toBeLessThanOrEqual(6)
  })

  it('treino difícil segura a carga; meta com RIR baixo sobe só o incremento', () => {
    const { list, last } = weeksOf(6, { def: SUPINO, load: 26 })
    const back = last + 10 * WEEK
    const hard = [...list, session(back, { def: SUPINO, load: 18, hit: false, rir: 0 })]
    expect(suggestLoad(SUPINO, ctx(hard, back + WEEK))).toBeNull()
    const tight = [...list, session(back, { def: SUPINO, load: 18, hit: true, rir: 1 })]
    expect(suggestLoad(SUPINO, ctx(tight, back + WEEK))).toMatchObject({ source: 'return', load: 20 })
  })

  it('modo retorno manual: sem pausa detectada, sobe do treino leve até a carga normal no prazo escolhido', () => {
    const normal = weeksOf(4, { def: SUPINO, load: 26 })
    const light = [1, 2, 3].map((i) => session(normal.last + i * WEEK, { def: SUPINO, load: 20 }))
    const planStart = normal.last + 3 * WEEK + DAY
    const now = planStart + DAY
    const sessions = [...normal.list, ...light]
    expect(suggestLoad(SUPINO, ctx(sessions, now))?.source).toBe('progress')
    const s = suggestLoad(SUPINO, ctx(sessions, now, [], { returnPlan: { startedAt: planStart, weeks: 2 } }))!
    expect(s.source).toBe('return')
    expect(s.load).toBeGreaterThan(20)
    expect(s.load).toBeLessThanOrEqual(26)
  })
})

describe('regra de ouro: o recorde nunca cai', () => {
  it('sessões com carga reduzida não apagam nem rebaixam o recorde', () => {
    const { sessions } = (() => {
      const { list, last } = weeksOf(6, { def: SUPINO, load: 26 })
      const back = [18, 20, 22].map((load, i) => session(last + (8 + i) * WEEK, { def: SUPINO, load }))
      return { sessions: [...list, ...back] }
    })()
    const entries = entriesFor(sessions, SUPINO.id)
    expect(recordsOf(entries).maxLoad?.value).toBe(26)
    expect(recordsOf(entries).mostRepsAtMax).toMatchObject({ load: 26, reps: 8 })
    // nenhum "recorde" novo nas sessões da volta
    expect(prEvents(sessions, SUPINO.id, 'Supino').every((p) => p.ts < T0 + 6 * WEEK)).toBe(true)
    // e a sugestão leva o recorde junto, como meta
    const s = suggestLoad(SUPINO, ctx(sessions, T0 + 16 * WEEK))!
    expect(s.source).toBe('return')
    expect(s.pr).toEqual({ load: 26, reps: 8 })
    expect(s.load).toBeLessThan(26)
  })
})

describe('lesão', () => {
  const finger = (date: number, immobilized = true, clearedAt?: number): TimelineEvent => ({
    id: 'inj', date, title: 'Quebrei o dedo', kind: 'injury', bodyPart: 'hand', immobilized, clearedAt,
  })

  it('pesa só nos exercícios que usam a parte lesionada', () => {
    const { list, last } = weeksOf(6, { def: SUPINO, load: 26 }, { def: LEG, load: 210 }, { def: ELEV_POLIA, load: 10 })
    const now = last + 21 * DAY
    const events = [finger(last + 2 * DAY, true, now - DAY)]
    const sup = suggestLoad(SUPINO, ctx(list, now, events))!
    const sup0 = suggestLoad(SUPINO, ctx(list, now))!
    const leg = suggestLoad(LEG, ctx(list, now, events))!
    const leg0 = suggestLoad(LEG, ctx(list, now))!
    const polia = suggestLoad(ELEV_POLIA, ctx(list, now, events))!
    // supino (halter = pegada): desconto extra e aviso
    expect(sup.load).toBeLessThan(sup0.load)
    expect(sup.reason).toContain('Lesão (mão, imobilizada)')
    expect(sup.warning).toContain('Lesão (mão)')
    // leg press e elevação na polia: só o desconto do tempo parado, sem aviso
    expect(leg).toEqual(leg0)
    expect(leg.warning).toBeUndefined()
    expect(polia.reason).not.toContain('Lesão')
  })

  it('treinando pernas durante a lesão: os dias sem o exercício da mão contam inteiros', () => {
    const before = weeksOf(4, { def: SUPINO, load: 26 }, { def: LEG, load: 210 })
    const legs = [1, 2, 3, 4].map((i) => session(before.last + i * WEEK, { def: LEG, load: 210 }))
    const now = before.last + 4 * WEEK + DAY
    const sessions = [...before.list, ...legs]
    // sem lesão: 4 semanas sem supino treinando pernas = 2 semanas → sem desconto
    expect(suggestLoad(SUPINO, ctx(sessions, now))?.source).toBe('progress')
    const s = suggestLoad(SUPINO, ctx(sessions, now, [finger(before.last + DAY, false)]))!
    expect(s.source).toBe('return')
    expect(s.load).toBeLessThan(26 * 0.85)
    expect(suggestLoad(LEG, ctx(sessions, now, [finger(before.last + DAY, false)]))?.source).toBe('progress')
  })

  it('ainda não liberado: avisa', () => {
    const { list, last } = weeksOf(4, { def: SUPINO, load: 26 })
    const now = last + 21 * DAY
    const s = suggestLoad(SUPINO, ctx(list, now, [finger(last + DAY, true, now + 5 * DAY)]))!
    expect(s.warning).toContain('ainda não liberada')
  })
})

describe('aviso na tela Hoje', () => {
  it('pausa atual, rampa, modo manual e treino em dia', () => {
    const { list, last } = weeksOf(6, { def: SUPINO, load: 26 })
    const base = { library, events: [] as TimelineEvent[], meta: {} as Meta }
    expect(returnStatus({ ...base, sessions: list, now: last + 3 * DAY })).toBeNull()
    const off = returnStatus({ ...base, sessions: list, now: last + 35 * DAY })!
    expect(off.phase).toBe('break')
    expect(off.offDays).toBe(35)
    expect(off.discount).toBeGreaterThan(0.15)
    const back = [...list, session(last + 35 * DAY, { def: SUPINO, load: 20 })]
    const ramp = returnStatus({ ...base, sessions: back, now: last + 37 * DAY })!
    expect(ramp.phase).toBe('ramp')
    expect(ramp.endsAt).toBe(last + 35 * DAY + rampDays(35) * DAY)
    const plan = returnStatus({ ...base, meta: { returnPlan: { startedAt: last, weeks: 4 } }, sessions: list, now: last + 3 * DAY })!
    expect(plan.phase).toBe('plan')
    const inj = returnStatus({ ...base, events: [{ id: 'i', date: last, title: 'x', kind: 'injury', bodyPart: 'knee' }], sessions: list, now: last + 3 * DAY })!
    expect(inj.phase).toBe('injury')
    expect(inj.injuries).toHaveLength(1)
  })
})
