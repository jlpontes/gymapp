import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from './library'
import { buildSession } from './session'
import { suggestContext } from './suggest'
import {
  buildPeriodReport, dayCount, defaultPeriod, fairCompare, periodOf, periodStats, perWeek, routinePeriods, shiftPeriod, stepPeriod,
  weekStreak, type ReportInput,
} from './reports'
import type { Session, TimelineEvent } from '../types'

const DAY = 86_400_000
const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime()
const library = buildLibrary(seedWorkouts(), [])
const SUPINO = 'ex-supino-incl-halter'

/** Treino da ficha `w` (0 = A, 1 = B, 2 = C) com todas as séries feitas. */
function session(ts: number, load = 20, reps = 8, w = 0): Session {
  const s = buildSession(seedWorkouts()[w], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${ts}-${w}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = e.def.type === 'isometric' ? null : load
        x.reps = e.def.type === 'isometric' ? e.def.duration : reps
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

/** 3 treinos por semana (seg, qua, sex) a partir da segunda `monday`, `weeks` semanas, carga subindo 1 kg por semana. */
function weeksOf(monday: number, weeks: number, perWeekCount = 3, load0 = 20): Session[] {
  const out: Session[] = []
  for (let w = 0; w < weeks; w++)
    for (let i = 0; i < perWeekCount; i++) out.push(session(monday + (w * 7 + i * 2) * DAY, load0 + w, 8, i % 3))
  return out
}

const input = (sessions: Session[], extra: Partial<ReportInput> = {}): ReportInput => ({
  sessions, library, events: [], body: [], goal: 3, routines: [], meta: {}, ...extra,
})

describe('períodos no calendário', () => {
  it('semana começa na segunda; domingo 23:59 e segunda 00:01 caem em semanas diferentes', () => {
    const sun = new Date(2026, 11, 20, 23, 59).getTime()
    const mon = new Date(2026, 11, 21, 0, 1).getTime()
    expect(new Date(periodOf('week', sun).from).getDate()).toBe(14)
    expect(new Date(periodOf('week', mon).from).getDate()).toBe(21)
    expect(dayCount(periodOf('week', sun).from, periodOf('week', sun).to)).toBe(7)
  })

  it('mês: 31/03 → fevereiro tem 28 dias (29 em ano bissexto); virada de ano', () => {
    const mar = periodOf('month', at(2027, 3, 31))
    const feb = shiftPeriod(mar, -1)
    expect(new Date(feb.from).getMonth()).toBe(1)
    expect(dayCount(feb.from, feb.to)).toBe(28)
    expect(dayCount(shiftPeriod(periodOf('month', at(2028, 3, 31)), -1).from, periodOf('month', at(2028, 3, 1)).from)).toBe(29)
    const jan = periodOf('month', at(2027, 1, 10))
    expect(new Date(shiftPeriod(jan, -1).from).getFullYear()).toBe(2026)
    expect(new Date(shiftPeriod(jan, -1).from).getMonth()).toBe(11)
  })

  it('ano vai de 1/1 a 1/1', () => {
    const y = periodOf('year', at(2026, 7, 14))
    expect(dayCount(y.from, y.to)).toBe(365)
    expect(new Date(shiftPeriod(y, -1).from).getFullYear()).toBe(2025)
  })
})

describe('comparação justa', () => {
  it('mês em andamento compara com o mesmo trecho do mês anterior (1 a 22/12 × 1 a 22/11)', () => {
    const now = at(2026, 12, 22, 15)
    const c = fairCompare(periodOf('month', now), now)
    expect(c.mode).toBe('toDate')
    expect(c.curDays).toBe(22)
    expect(c.prevDays).toBe(22)
    expect(new Date(c.prev!.from).getDate()).toBe(1)
    expect(new Date(c.prev!.to - 1).getDate()).toBe(22)
    expect(new Date(c.prev!.to - 1).getMonth()).toBe(10)
  })

  it('dia 31 em andamento × fevereiro: compara por semana', () => {
    const now = at(2027, 3, 31)
    const c = fairCompare(periodOf('month', now), now)
    expect(c.mode).toBe('perWeek')
    expect(c.curDays).toBe(31)
    expect(c.prevDays).toBe(28)
  })

  it('meses completos de tamanhos diferentes comparam por semana; com a meta cumprida nos dois, fica igual por semana', () => {
    // fevereiro de 2027 (28 dias, 4 semanas × 3) × janeiro (31 dias): 12 × 13-14 treinos
    const jan = weeksOf(at(2027, 1, 4), 4).concat(weeksOf(at(2027, 2, 1), 4))
    const r = buildPeriodReport(input(jan), periodOf('month', at(2027, 2, 10)), at(2027, 3, 10))
    expect(r.compare.mode).toBe('perWeek')
    expect(r.stats.workouts).toBe(12)
    expect(perWeek(r.stats.workouts, r.compare.curDays)).toBeCloseTo(3, 5)
    expect(r.prev!.workouts).toBe(12)
    expect(perWeek(r.prev!.workouts, r.compare.prevDays)).toBeLessThan(3)
  })

  it('semana completa × semana anterior: mesmo tamanho', () => {
    const now = at(2026, 12, 22)
    const p = shiftPeriod(periodOf('week', now), -1)
    expect(fairCompare(p, now).mode).toBe('same')
  })

  it('período anterior antes do primeiro treino: sem comparação (nunca "+∞%")', () => {
    const list = weeksOf(at(2026, 12, 7), 2)
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 12, 10)), at(2026, 12, 22))
    expect(r.prev).toBeNull()
    expect(r.prevBeforeHistory).toBe(true)
  })
})

describe('números do período', () => {
  it('aquecimento e isometria não contam série; série desmarcada não conta; treino em andamento não entra', () => {
    const b = session(at(2026, 12, 8), 20, 8, 1) // Treino B: Wall Sit no aquecimento
    const a = session(at(2026, 12, 9), 20, 8, 0)
    a.blocks[1].exercises[0].sets[0].done = false
    const active = session(at(2026, 12, 10))
    delete active.finishedAt
    const s = periodStats([b, a, active], library, at(2026, 12, 7, 0), at(2026, 12, 14, 0))
    expect(s.workouts).toBe(2)
    // a soma das séries é a mesma da regra única (volume.ts): Wall Sit (aquecimento) vale 0
    const wallSit = s.exercises.find((e) => e.id === 'ex-wall-sit')
    expect(wallSit?.sets).toBe(0)
    const supino = s.exercises.find((e) => e.id === SUPINO)!
    expect(supino.sets).toBe(a.blocks[1].exercises[0].sets.length - 1)
    expect(s.minutes).toBe(120)
    expect(s.trainedDays).toBe(2)
    expect(s.workoutsById.map((w) => w.count)).toEqual([1, 1])
  })

  it('halter conta em dobro no volume, como no Histórico', () => {
    const a = session(at(2026, 12, 9), 10, 10, 0)
    for (const b of a.blocks) for (const e of b.exercises) if (e.exerciseId !== SUPINO) e.sets.forEach((x) => (x.done = false))
    for (const b of a.blocks) for (const e of b.exercises) if (e.exerciseId !== SUPINO && e.def.type === 'cluster') e.sets.forEach((x) => (x.load = null))
    const s = periodStats([a], library, at(2026, 12, 7, 0), at(2026, 12, 14, 0))
    const sets = a.blocks[1].exercises[0].sets.length
    expect(s.volume).toBe(10 * 10 * sets * 2)
  })

  it('ficha renomeada conta junto, com o nome mais recente', () => {
    const x = session(at(2026, 12, 7))
    const y = session(at(2026, 12, 9))
    x.workoutName = 'Treino A antigo'
    const s = periodStats([x, y], library, at(2026, 12, 7, 0), at(2026, 12, 14, 0))
    expect(s.workoutsById).toEqual([{ id: 'w-a', name: y.workoutName, count: 2 }])
  })
})

describe('sequência de semanas na meta', () => {
  const mon = at(2026, 11, 2)

  it('3 semanas na meta e depois uma com 2: atual 0, melhor 3', () => {
    const list = [...weeksOf(mon, 3), ...weeksOf(mon + 21 * DAY, 1, 2)]
    const s = weekStreak(list, 3, mon + 30 * DAY)
    expect(s.best).toBe(3)
    expect(s.current).toBe(0)
  })

  it('a semana em andamento não quebra a sequência', () => {
    const list = [...weeksOf(mon, 3), session(mon + 22 * DAY)]
    const s = weekStreak(list, 3, mon + 22 * DAY + 3 * 3600_000)
    expect(s.current).toBe(3)
    expect(s.weeks.at(-1)!.state).toBe('current')
    expect(s.thisWeek).toEqual({ done: 1, goal: 3 })
  })

  it('semana sem treino quebra; dentro de pausa de 14+ dias aparece como "parada"', () => {
    const list = [...weeksOf(mon, 2), ...weeksOf(mon + 35 * DAY, 2)]
    const s = weekStreak(list, 3, mon + 50 * DAY)
    expect(s.weeks.map((w) => w.state)).toEqual(['met', 'met', 'paused', 'paused', 'paused', 'met', 'met', 'current'])
    expect(s.current).toBe(2)
    expect(s.best).toBe(2)
  })

  it('semana de lesão registrada (até a liberação) fica congelada: não quebra nem conta', () => {
    const list = [...weeksOf(mon, 2), ...weeksOf(mon + 21 * DAY, 2)]
    const injury: TimelineEvent = { id: 'l', date: mon + 14 * DAY, title: 'Dor no ombro', kind: 'injury', clearedAt: mon + 20 * DAY }
    const s = weekStreak(list, 3, mon + 34 * DAY, [injury])
    expect(s.weeks.map((w) => w.state)).toEqual(['met', 'met', 'injury', 'met', 'met'])
    expect(s.current).toBe(4)
    // sem a lesão, a mesma semana quebra
    expect(weekStreak(list, 3, mon + 34 * DAY).current).toBe(2)
  })

  it('a meta muda o resultado (2 × 4)', () => {
    const list = weeksOf(mon, 3)
    expect(weekStreak(list, 2, mon + 21 * DAY).current).toBe(3)
    expect(weekStreak(list, 4, mon + 21 * DAY).current).toBe(0)
  })

  it('sem treinos: tudo zero', () => {
    expect(weekStreak([], 3, mon)).toMatchObject({ current: 0, best: 0, weeks: [] })
  })
})

describe('relatório do período', () => {
  it('pausa no período: diz quantos dias e não vira piora', () => {
    const mon = at(2026, 11, 2)
    const list = [...weeksOf(mon, 2), ...weeksOf(mon + 35 * DAY, 1)]
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 20)), at(2026, 12, 20))
    expect(r.breaks.length).toBe(1)
    expect(r.pausedDays).toBeGreaterThanOrEqual(14)
  })

  it('destaque: exercício com 2+ recordes no mês', () => {
    const list = weeksOf(at(2026, 11, 2), 4) // carga sobe 1 kg por semana
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 10)), at(2026, 12, 10))
    expect(r.prs.length).toBeGreaterThan(1)
    expect(r.highlight?.kind).toBe('records')
  })

  it('destaque: mês sem treino → nenhum', () => {
    const list = weeksOf(at(2026, 9, 7), 2)
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 10)), at(2026, 12, 10))
    expect(r.stats.workouts).toBe(0)
    expect(r.highlight).toBeNull()
  })

  it('semanas na meta do mês: conta as semanas com segunda-feira no mês', () => {
    const list = weeksOf(at(2026, 11, 2), 4)
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 10)), at(2026, 12, 10))
    expect(r.weeksMet).toBe(4)
    expect(r.weeksCounted).toBe(5) // 30/11 também é segunda de novembro, sem treino
  })

  it('ano: um mês por barra até hoje, pausa em cinza e melhor mês', () => {
    const list = [...weeksOf(at(2026, 9, 7), 3), ...weeksOf(at(2026, 11, 9), 3)]
    const r = buildPeriodReport(input(list), periodOf('year', at(2026, 6, 1)), at(2026, 12, 22))
    expect(r.months).toHaveLength(12)
    expect(r.months![9]).toMatchObject({ workouts: 0, paused: true })
    expect(r.bestMonth?.workouts).toBe(9)
  })

  it('peso médio do período e do anterior vêm do corpo (body.ts)', () => {
    const list = weeksOf(at(2026, 11, 2), 8)
    const body = [
      { id: 'a', date: at(2026, 11, 5, 0), weight: 82 },
      { id: 'b', date: at(2026, 11, 20, 0), weight: 81 },
      { id: 'c', date: at(2026, 12, 10, 0), weight: 80, waist: 85 },
    ]
    const r = buildPeriodReport(input(list, { body }), periodOf('month', at(2026, 12, 10)), at(2027, 1, 5))
    expect(r.body).toMatchObject({ weight: 80, prevWeight: 81.5, waist: 85 })
  })
})

describe('fichas (mesociclos)', () => {
  const state = {
    routines: [{ id: 'r1', name: 'Ficha 1', startedAt: at(2026, 9, 7, 0), endedAt: at(2026, 10, 19, 0), workouts: [] }],
    meta: { routineName: 'Ficha 2', routineStartedAt: at(2026, 10, 19, 0) },
  }

  it('lista as versões + a atual, da mais antiga para a mais nova', () => {
    const list = routinePeriods({ ...state, sessions: [] }, at(2026, 12, 22))
    expect(list.map((r) => r.name)).toEqual(['Ficha 1', 'Ficha 2'])
    expect(list[1].current).toBe(true)
  })

  it('sem versões: só a atual, desde o primeiro treino', () => {
    const list = routinePeriods({ routines: [], meta: {}, sessions: weeksOf(at(2026, 9, 7), 1) }, at(2026, 12, 22))
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ name: 'Ficha 1', from: at(2026, 9, 7, 0), current: true })
  })

  it('compara com a ficha anterior por semana e mostra o 1RM início × fim de cada exercício', () => {
    const sessions = [...weeksOf(at(2026, 9, 7), 6), ...weeksOf(at(2026, 10, 19), 8, 3, 30)]
    const now = at(2026, 12, 22)
    const p = defaultPeriod('routine', { ...state, sessions }, now)
    const r = buildPeriodReport(input(sessions, state), p, now)
    expect(r.compare.mode).toBe('perWeek')
    expect(r.prev?.workouts).toBe(18)
    expect(r.prevRoutine).toEqual({ name: 'Ficha 1', days: 42 })
    const supino = r.lifts!.find((l) => l.id === SUPINO)!
    expect(supino.end).toBeGreaterThan(supino.start)
    expect(stepPeriod(p, -1, { ...state, sessions }, now)?.name).toBe('Ficha 1')
    expect(stepPeriod(p, 1, { ...state, sessions }, now)).toBeNull()
  })

  it('ficha de poucos dias não divide por zero', () => {
    expect(perWeek(3, 0)).toBe(3)
    expect(perWeek(3, 2)).toBe(3)
  })
})

describe('navegação', () => {
  const list = weeksOf(at(2026, 11, 2), 4)
  const now = at(2026, 12, 22)

  it('mês sem treino ainda abre o anterior; ano abre o atual', () => {
    expect(new Date(defaultPeriod('month', { sessions: list, routines: [], meta: {} }, now).from).getMonth()).toBe(10)
    expect(new Date(defaultPeriod('year', { sessions: list, routines: [], meta: {} }, now).from).getFullYear()).toBe(2026)
  })

  it('não vai para o futuro nem para antes do primeiro treino', () => {
    const ctx = { sessions: list, routines: [], meta: {} }
    const dec = periodOf('month', now)
    expect(stepPeriod(dec, 1, ctx, now)).toBeNull()
    expect(stepPeriod(dec, -1, ctx, now)).not.toBeNull()
    expect(stepPeriod(shiftPeriod(dec, -1), -1, ctx, now)).toBeNull()
  })
})

describe('desempenho', () => {
  it('5 anos de treinos (780): relatório do ano em poucos ms depois do primeiro', () => {
    const sessions = weeksOf(at(2022, 1, 3), 260)
    const ctx = input(sessions)
    const now = at(2026, 12, 22)
    buildPeriodReport(ctx, periodOf('year', now), now)
    const t = performance.now()
    buildPeriodReport(ctx, periodOf('year', now), now)
    buildPeriodReport(ctx, periodOf('month', now), now)
    expect(performance.now() - t).toBeLessThan(250)
  })
})
