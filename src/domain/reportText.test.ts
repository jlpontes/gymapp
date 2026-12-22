import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from './library'
import { buildSession } from './session'
import { suggestContext } from './suggest'
import { buildPeriodReport, periodOf, shiftPeriod, weekStreak, type ReportInput } from './reports'
import {
  compareCaption, compareRows, contextNotes, highlightText, periodReportText, periodSubtitle, periodTitle, prText, streakText, summaryLine,
} from './reportText'
import type { Session, TimelineEvent } from '../types'

const DAY = 86_400_000
const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime()
const library = buildLibrary(seedWorkouts(), [])

function session(ts: number, load = 20, w = 0): Session {
  const s = buildSession(seedWorkouts()[w], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${ts}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = e.def.type === 'isometric' ? null : load
        x.reps = e.def.type === 'isometric' ? e.def.duration : 8
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}
const weeksOf = (monday: number, weeks: number, n = 3, load0 = 20) =>
  Array.from({ length: weeks * n }, (_, i) => session(monday + (Math.floor(i / n) * 7 + (i % n) * 2) * DAY, load0 + Math.floor(i / n), i % 3))
const input = (sessions: Session[], extra: Partial<ReportInput> = {}): ReportInput => ({ sessions, library, events: [], body: [], goal: 3, routines: [], meta: {}, ...extra })

/** Nenhum texto pode ter NaN, undefined, Infinity ou "-0". */
const clean = (t: string) => expect(t).not.toMatch(/NaN|undefined|Infinity|null|-0\b|−0\b/)

describe('frases do relatório', () => {
  it('semana: meta cumprida, faltou, em andamento', () => {
    const list = weeksOf(at(2026, 12, 7), 1)
    const done = buildPeriodReport(input(list), periodOf('week', at(2026, 12, 8)), at(2026, 12, 22))
    expect(summaryLine(done)).toBe('3 de 3 treinos · meta cumprida')
    const two = buildPeriodReport(input(list.slice(0, 2)), periodOf('week', at(2026, 12, 8)), at(2026, 12, 22))
    expect(summaryLine(two)).toBe('2 de 3 treinos · faltou 1 para a meta')
    const now = at(2026, 12, 9, 12)
    const going = buildPeriodReport(input(list.slice(0, 2)), periodOf('week', now), now)
    expect(summaryLine(going)).toBe('2 de 3 treinos · falta 1')
    expect(periodSubtitle(going)).toBe('07/12 até hoje (09/12)')
  })

  it('mês: treinos, semanas na meta e recordes (singular e plural)', () => {
    const list = weeksOf(at(2026, 11, 2), 4)
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 10)), at(2026, 12, 22))
    expect(summaryLine(r)).toMatch(/^12 treinos · 4 de 5 semanas na meta · \d+ recordes$/)
    expect(periodTitle(r.period)).toBe('Novembro de 2026')
    expect(prText(r.prs.slice(0, 1))).toMatch(/^1 recorde: /)
  })

  it('pausa: diz quantos dias e a queda nunca vira "piora" (tom neutro, ▽)', () => {
    const list = [...weeksOf(at(2026, 10, 5), 4), ...weeksOf(at(2026, 11, 16), 2)]
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 11, 10)), at(2026, 12, 22))
    // a pausa do meio do mês (e a que começa no último treino dele) tocam novembro
    expect(r.breaks.length).toBeGreaterThanOrEqual(1)
    const rows = compareRows(r)
    const treinos = rows[0]
    expect(treinos.tone).toBe('paused')
    expect(treinos.delta.startsWith('▽')).toBe(true)
    expect(rows.some((x) => x.tone === 'down')).toBe(false)
    expect(contextNotes(r).join(' ')).toMatch(/dias sem treinar .* não é piora/)
  })

  it('queda sem pausa: ▼ (atenção), nunca escondida', () => {
    const list = [...weeksOf(at(2026, 11, 2), 4), ...weeksOf(at(2026, 11, 30), 1), session(at(2026, 12, 7)), session(at(2026, 12, 14)), session(at(2026, 12, 21))]
    const r = buildPeriodReport(input(list), shiftPeriod(periodOf('month', at(2026, 12, 1)), 0), at(2027, 1, 2))
    expect(r.breaks).toEqual([])
    expect(compareRows(r)[0].tone).toBe('down')
  })

  it('igual: "=" e lido como "igual"', () => {
    const list = weeksOf(at(2026, 11, 30), 2)
    const r = buildPeriodReport(input(list), periodOf('week', at(2026, 12, 8)), at(2026, 12, 22))
    expect(compareRows(r)[0]).toMatchObject({ delta: '=', tone: 'same', spoken: 'igual' })
    expect(compareCaption(r)).toBe('Comparado com 30/11 a 06/12.')
  })

  it('mês em andamento explica que compara o mesmo trecho', () => {
    const list = weeksOf(at(2026, 11, 2), 8)
    const now = at(2026, 12, 15)
    const r = buildPeriodReport(input(list), periodOf('month', now), now)
    expect(compareCaption(r)).toBe('Comparado com o mesmo trecho do período anterior: 01/11 a 15/11 (15 dias em cada).')
  })

  it('sem histórico anterior: diz que não há o que comparar', () => {
    const list = weeksOf(at(2026, 12, 7), 1)
    const r = buildPeriodReport(input(list), periodOf('month', at(2026, 12, 10)), at(2026, 12, 22))
    expect(compareRows(r)).toEqual([])
    expect(compareCaption(r)).toMatch(/nada para comparar/)
  })

  it('lesão registrada aparece com a parte do corpo', () => {
    const list = weeksOf(at(2026, 11, 2), 4)
    const injury: TimelineEvent = { id: 'i', date: at(2026, 11, 10), title: 'Torci', kind: 'injury', bodyPart: 'wrist', clearedAt: at(2026, 11, 20) }
    const r = buildPeriodReport(input(list, { events: [injury] }), periodOf('month', at(2026, 11, 10)), at(2026, 12, 22))
    expect(contextNotes(r).join(' ')).toMatch(/Lesão registrada \(punho\): 10\/11 a 20\/11/)
  })

  it('sequência: atual, melhor e recomeço sem tom de culpa', () => {
    const mon = at(2026, 11, 2)
    expect(streakText(weekStreak(weeksOf(mon, 3), 3, mon + 22 * DAY))).toBe('3 semanas seguidas na meta')
    const broken = [...weeksOf(mon, 3), session(mon + 21 * DAY)]
    expect(streakText(weekStreak(broken, 3, mon + 29 * DAY))).toBe('Nova sequência começa esta semana · melhor: 3 semanas')
    expect(streakText(weekStreak([session(mon)], 3, mon + 8 * DAY))).toBe('Nova sequência começa esta semana')
  })

  it('destaques em palavras', () => {
    expect(highlightText({ kind: 'streak', weeks: 6 })).toBe('Sua maior sequência até hoje: 6 semanas seguidas na meta')
    expect(highlightText({ kind: 'comeback', days: 16, weeks: 1 })).toBe('Voltou de 16 dias de pausa e bateu a meta na semana seguinte')
  })

  it('texto completo sem NaN/undefined em todos os tipos de período', () => {
    const list = [...weeksOf(at(2026, 9, 7), 6), ...weeksOf(at(2026, 11, 2), 6)]
    const body = [{ id: 'b', date: at(2026, 11, 3, 0), weight: 82, waist: 88 }]
    const now = at(2026, 12, 22)
    for (const p of [periodOf('week', now), periodOf('month', now), periodOf('year', now), periodOf('month', at(2026, 10, 1))]) {
      const r = buildPeriodReport(input(list, { body }), p, now)
      clean(periodReportText(r))
      for (const row of compareRows(r)) clean(`${row.cur} ${row.prev} ${row.delta} ${row.spoken}`)
    }
    clean(periodReportText(buildPeriodReport(input([]), periodOf('month', now), now)))
  })

  it('o texto para copiar não leva notas nem check-in', () => {
    const list = weeksOf(at(2026, 11, 2), 2)
    list[0].note = 'NOTA-SECRETA'
    list[1].checkin = { at: list[1].startedAt, items: ['pain'], note: 'CHECKIN-SECRETO', bodyBattery: 12 }
    const t = periodReportText(buildPeriodReport(input(list), periodOf('month', at(2026, 11, 2)), at(2026, 12, 22)))
    expect(t).not.toMatch(/SECRET/)
  })
})
