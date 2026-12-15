import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { emptySets } from '../lib/progress'
import { migrateData } from '../db/migrate'
import { mergeStates } from '../db/repo'
import { initialState } from '../lib/defaults'
import type { DayCheckIn, Exercise, ExerciseLog, LoadSuggestion, Session } from '../types'
import { adjustedLoad, DAY_CAP, dayAdjustment, dayPlan, firstSetCheck, loadsBodyPart } from './dayState'
import { buildSession } from './session'
import { suggestContext, suggestLoad } from './suggest'

const DAY = 86_400_000
const T0 = new Date(2026, 10, 2, 9).getTime()
const workouts = seedWorkouts()
const exOf = (id: string): Exercise => workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises)).find((e) => e.id === id)!
const SUPINO = exOf('ex-supino-incl-halter') // halter, +2, 3×6–8
const PUXADA = exOf('ex-puxada-pronada') // polia, +2,5
const LEG = exOf('ex-leg-press') // cluster, +5
const STIFF = exOf('ex-stiff')

const ci = (items: DayCheckIn['items'], extra: Partial<DayCheckIn> = {}): DayCheckIn => ({ at: T0, items, ...extra })
const progress = (load: number): LoadSuggestion => ({ load, source: 'progress', reason: 'Bateu a meta da última vez.' })
const same = (load: number): LoadSuggestion => ({ load, source: 'day', reason: 'Mesma carga da última vez.' })

/** Sessão finalizada com o treino A, todas as séries feitas com a carga/reps dadas. */
function sessionA(ts: number, load: number, reps: number, checkin?: DayCheckIn): Session {
  const s = buildSession(workouts[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts, checkin))
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = load
        x.reps = reps
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

describe('ajuste do dia: soma com teto', () => {
  it('soma os pesos de cada item', () => {
    expect(dayPlan(ci(['poorSleep'])).factor).toBe(-0.05)
    expect(dayPlan(ci(['poorSleep', 'tired'])).factor).toBe(-0.075)
    expect(dayPlan(ci(['tired'], { bodyBattery: 20 })).factor).toBe(-0.075)
    expect(dayPlan(ci([], { bodyBattery: 40 })).factor).toBe(-0.025)
    expect(dayPlan(ci([], { bodyBattery: 80 })).factor).toBe(0)
  })

  it('tem teto de −15% e, passando dele, vira treino leve', () => {
    const plan = dayPlan(ci(['poorSleep', 'tired', 'hungry', 'stress', 'heat', 'sore']))
    expect(plan.raw).toBeLessThan(-DAY_CAP)
    expect(plan.factor).toBe(-DAY_CAP)
    expect(plan.light).toBe(true)
    // treino leve: mesma carga de antes (sem cortar muito), com motivo
    const s = dayAdjustment(same(20), SUPINO, ci(['poorSleep', 'tired', 'hungry', 'stress', 'heat', 'sore']))!
    expect(s).toMatchObject({ load: 20, light: true, noPR: true })
    expect(s.reason).toMatch(/Treino leve hoje/)
  })

  it('arredonda para baixo no degrau do exercício, sem passar do teto', () => {
    expect(adjustedLoad(47.5, -0.1, 2.5)).toBe(42.5)
    expect(adjustedLoad(185, -0.15, 5)).toBe(160) // 155 cortaria 16%
    expect(adjustedLoad(22, -0.05, 2)).toBe(20)
    // corte menor que meio degrau: mantém a carga
    expect(adjustedLoad(22, -0.025, 2)).toBe(22)
    const s = dayAdjustment(same(22), SUPINO, ci(['tired']))!
    expect(s.load).toBe(22)
    expect(s.reason).toMatch(/pare 1 rep antes/)
  })

  it('aplica sobre a sugestão de retorno ou de carga inicial, mantendo a origem', () => {
    const ret: LoadSuggestion = { load: 50, source: 'return', reason: '3 semanas parado: −10%.' }
    const s = dayAdjustment(ret, PUXADA, ci(['poorSleep']))!
    expect(s).toMatchObject({ load: 47.5, source: 'return', dayFactor: -0.05 })
    expect(s.reason).toContain('3 semanas parado')
  })
})

describe('"Estou bem" não muda nada', () => {
  it('mantém a sugestão real e não cria botão de "mesma carga"', () => {
    const ok = ci([], { ok: true })
    expect(dayAdjustment(progress(22), SUPINO, ok)).toEqual(progress(22))
    expect(dayAdjustment(same(20), SUPINO, ok)).toBeNull()
    expect(dayPlan(ok)).toMatchObject({ factor: 0, light: false, noPR: false })
  })

  it('pelo motor: com "Estou bem" a sugestão é a mesma de sem check-in', () => {
    const hist = [sessionA(T0, 20, 8)]
    const ctx = (c?: DayCheckIn) => suggestContext({ sessions: hist, library: [], events: [], meta: {} }, T0 + 3 * DAY, c)
    expect(suggestLoad(SUPINO, ctx(ci([], { ok: true })))).toEqual(suggestLoad(SUPINO, ctx()))
    expect(suggestLoad(SUPINO, ctx())?.load).toBe(22)
  })
})

describe('dias de risco: sem subir carga e sem recorde', () => {
  for (const item of ['high', 'hangover', 'headache', 'sick'] as const) {
    it(`${item}: a progressão vira manter a carga, com aviso`, () => {
      const s = dayAdjustment(progress(22), SUPINO, ci([item]))!
      expect(s.noPR).toBe(true)
      expect(s.source).not.toBe('progress')
      expect(s.load).toBeLessThanOrEqual(20)
      expect(s.warning).toBeTruthy()
    })
  }

  it('o treino montado não oferece "Subir para" (suggestUp) num dia de risco', () => {
    const hist = [sessionA(T0, 20, 8)]
    const ctx = suggestContext({ sessions: hist, library: [], events: [], meta: {} }, T0 + 3 * DAY, ci(['hangover']))
    const s = buildSession(workouts[0], ctx)
    const sup = s.blocks[1].exercises[0]
    expect(sup.suggestUp).toBeUndefined()
    expect(sup.suggestion).toMatchObject({ noPR: true, source: 'day' })
    expect(sup.suggestion!.load).toBeLessThanOrEqual(20)
  })

  it('doente: treino leve e aviso de não treinar com febre (sem ordem)', () => {
    const plan = dayPlan(ci(['sick']))
    expect(plan.light).toBe(true)
    expect(plan.warning).toMatch(/febre/)
    expect(plan.warning).toMatch(/o melhor é não treinar/)
  })

  it('cannabis e ressaca: aviso de técnica e equilíbrio', () => {
    expect(dayPlan(ci(['high'])).warning).toMatch(/[Ee]quilíbrio/)
    expect(dayPlan(ci(['hangover'])).warning).toMatch(/equilíbrio/)
  })

  it('progresso sem risco, mas com cansaço, também não sobe', () => {
    const s = dayAdjustment(progress(22), SUPINO, ci(['tired']))!
    expect(s.source).toBe('day')
    expect(s.load).toBe(20)
  })
})

describe('dor ou lesão com parte do corpo', () => {
  it('pesa só nos exercícios que usam aquela parte', () => {
    expect(loadsBodyPart(SUPINO, 'hand')).toBe(true)
    expect(loadsBodyPart(LEG, 'hand')).toBe(false)
    expect(loadsBodyPart(LEG, 'knee')).toBe(true)
    expect(loadsBodyPart(STIFF, 'back')).toBe(true)
    const c = ci(['pain'], { painPart: 'knee' })
    expect(dayAdjustment(same(20), SUPINO, c)).toBeNull()
    const leg = dayAdjustment(same(200), LEG, c)!
    expect(leg.load).toBe(180)
    expect(leg.noPR).toBe(true)
    expect(leg.warning).toMatch(/joelho.*piorar|piorar/)
  })
})

describe('a primeira série manda', () => {
  const log = (def: Exercise, load: number, reps: number | null, done = true): ExerciseLog => {
    const sets = emptySets(def).map((s) => ({ ...s, load }))
    sets[0] = { ...sets[0], reps, done }
    if (def.type === 'cluster') sets[0].blocks = def.miniBlocks.map(() => done)
    return { exerciseId: def.id, def, sets, rir: null }
  }
  const prevOf = (def: Exercise, load: number, reps: number): ExerciseLog => ({
    exerciseId: def.id, def, rir: 2, sets: emptySets(def).map(() => ({ load, reps, done: true })),
  })

  it('bem abaixo do previsto: sugere baixar nas próximas', () => {
    const r = firstSetCheck(log(SUPINO, 20, 4), prevOf(SUPINO, 20, 8))!
    expect(r.kind).toBe('heavier')
    expect(r.load).toBe(18)
    expect(r.predicted).toBe(8)
  })

  it('dentro do previsto: nada', () => {
    expect(firstSetCheck(log(SUPINO, 20, 7), prevOf(SUPINO, 20, 8))).toBeNull()
    expect(firstSetCheck(log(SUPINO, 20, 6), null)).toBeNull()
  })

  it('bem acima da faixa: sugere subir; num dia de risco, no máximo até a carga da última vez', () => {
    const up = firstSetCheck(log(SUPINO, 20, 11), prevOf(SUPINO, 20, 8))!
    expect(up.kind).toBe('lighter')
    expect(up.load).toBe(22)
    // check-in pediu 18 kg (ressaca); a 1ª série saiu fácil: volta aos 20, não passa
    const risky = firstSetCheck(log(SUPINO, 18, 12), prevOf(SUPINO, 20, 8), { noPR: true })!
    expect(risky.load).toBe(20)
    expect(firstSetCheck(log(SUPINO, 20, 12), prevOf(SUPINO, 20, 8), { noPR: true })).toBeNull()
  })

  it('a dica some depois da 1ª série em diante ou se a carga já foi mudada', () => {
    const l = log(SUPINO, 20, 4)
    l.sets[1] = { ...l.sets[1], load: 18 }
    l.sets[2] = { ...l.sets[2], load: 18 }
    expect(firstSetCheck(l, prevOf(SUPINO, 20, 8))).toBeNull()
    expect(firstSetCheck(log(SUPINO, 20, null, false), prevOf(SUPINO, 20, 8))).toBeNull()
  })

  it('Cluster: miniblocos incompletos na 1ª série → um degrau abaixo', () => {
    const l = log(LEG, 200, null)
    l.sets[0].blockReps = [3, 1, null]
    l.sets[0].blocks = [true, true, false]
    expect(firstSetCheck(l, null)).toMatchObject({ kind: 'heavier', load: 195, reps: 4 })
  })

  it('Myo-Reps e isometria: sem dica (mesma carga por protocolo)', () => {
    expect(firstSetCheck(log(exOf('ex-elev-lat-polia'), 10, 6), null)).toBeNull()
    expect(firstSetCheck(log(exOf('ex-wall-sit'), 0, 1), null)).toBeNull()
  })
})

describe('check-in fica salvo no treino', () => {
  const checkin = ci(['poorSleep', 'pain'], { bodyBattery: 22, painPart: 'wrist', note: 'acordei 4h' })

  it('buildSession guarda o check-in e ele sobrevive a migrateData + mesclar', () => {
    const s = sessionA(T0, 20, 8, checkin)
    expect(s.checkin).toEqual(checkin)
    const state = { ...initialState(), sessions: [s] }
    const back = migrateData(JSON.parse(JSON.stringify(state)))
    expect(back.sessions[0].checkin).toEqual(checkin)
    const merged = mergeStates(initialState(), back)
    expect(merged.sessions[0].checkin).toEqual(checkin)
  })

  it('sem check-in, o treino não ganha o campo', () => {
    expect('checkin' in sessionA(T0, 20, 8)).toBe(false)
  })

  it('backups antigos (sem check-in) importam normalmente', () => {
    const files = import.meta.glob<string>('../db/fixtures/*.json', { query: '?raw', import: 'default', eager: true })
    expect(Object.keys(files).length).toBeGreaterThanOrEqual(4)
    for (const raw of Object.values(files)) {
      const state = migrateData(JSON.parse(raw))
      expect(state.sessions.length).toBeGreaterThan(0)
      expect(state.sessions.every((s) => s.checkin === undefined)).toBe(true)
      // e o motor funciona com eles, com e sem check-in
      const ctx = suggestContext(state, Date.now(), ci(['poorSleep']))
      expect(() => state.workouts.map((w) => buildSession(w, ctx))).not.toThrow()
    }
  })
})

describe('dia comprometido nunca sobe a carga (achado do QA)', () => {
  const ramp: LoadSuggestion = { load: 42.5, source: 'return', reason: 'Volta: rumo aos 45 kg de antes.' }
  it('rampa de volta acima da última carga vira "mesma carga" com gripe', () => {
    const out = dayAdjustment(ramp, PUXADA, ci(['sick']), undefined, 37.5)!
    expect(out.load).toBeLessThanOrEqual(37.5)
    expect(out.source).toBe('day')
    expect(out.noPR).toBe(true)
  })
  it('rampa de volta acima da última carga não sobe com sono ruim', () => {
    const out = dayAdjustment(ramp, PUXADA, ci(['poorSleep']), undefined, 37.5)!
    expect(out.load).toBeLessThanOrEqual(37.5)
  })
  it('volta abaixo da última carga continua valendo (desconto por cima)', () => {
    const out = dayAdjustment({ ...ramp, load: 30 }, PUXADA, ci(['poorSleep']), undefined, 37.5)!
    expect(out.load).toBeLessThanOrEqual(30)
    expect(out.source).toBe('return')
  })
})
