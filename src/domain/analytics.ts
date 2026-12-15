import type { LibraryExercise, Muscle, Session, TimelineEvent } from '../types'
import { finishedSessions, setReps } from '../lib/progress'
import { MUSCLES } from './muscles'
import { trainingBreaks, type TrainingBreak } from './breaks'
import { BREAK_DAYS, comebacks, compare, entriesFor, prEvents, progressState, type PrEvent, type ProgressState, type Signal } from './signals'

const DAY = 86_400_000

/** Segunda-feira 00:00 da semana do timestamp (hora local). */
export function weekStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.getTime()
}

export function monthStart(ts: number): number {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}

export function inRange(sessions: Session[], from: number, to: number) {
  return finishedSessions(sessions).filter((s) => s.startedAt >= from && s.startedAt < to)
}

export interface WeekCount {
  /** Segunda-feira 00:00 */
  from: number
  count: number
  /** Semana atual (ainda em andamento) */
  current: boolean
  /** Semana sem treino dentro de um afastamento (14+ dias sem treinar) */
  paused: boolean
}

/** Treinos por semana nas últimas N semanas (a mais antiga primeiro). */
export function weeklyCounts(sessions: Session[], weeks = 12, now = Date.now()): WeekCount[] {
  const start = weekStart(now)
  const breaks = trainingBreaks(sessions, now, BREAK_DAYS)
  return Array.from({ length: weeks }, (_, i) => {
    const from = start - (weeks - 1 - i) * 7 * DAY
    const count = inRange(sessions, from, from + 7 * DAY).length
    const current = i === weeks - 1
    const paused = count === 0 && !current && breaks.some((b) => b.from < from + 7 * DAY && b.to > from)
    return { from, count, current, paused }
  })
}

/**
 * Séries por grupo muscular. Regra: cada série válida conta 1 para o músculo principal
 * e 0,5 para os secundários. Myo-Reps: ativação = 1, cada 2 mini-séries = 1.
 * Aquecimento não conta.
 */
export function setsPerMuscle(sessions: Session[], library: LibraryExercise[]): Record<Muscle, number> {
  const lib = new Map(library.map((e) => [e.id, e]))
  const out = Object.fromEntries(MUSCLES.map((m) => [m, 0])) as Record<Muscle, number>
  for (const s of sessions)
    for (const b of s.blocks) {
      if (b.warmup) continue
      for (const e of b.exercises) {
        const info = lib.get(e.exerciseId)
        if (!info || e.def.type === 'isometric') continue
        let n = 0
        if (e.def.type === 'myo') {
          const [act, ...minis] = e.sets
          n = (act?.done ? 1 : 0) + minis.filter((x) => x.done).length / 2
        } else n = e.sets.filter((x) => x.done).length
        out[info.muscle] += n
        for (const m of info.secondary) out[m] += n / 2
      }
    }
  return out
}

/**
 * Frequência: treinos feitos ÷ planejados (meta semanal) nos últimos N dias.
 * Se você começou a usar o app há menos de N dias, conta só desde o primeiro treino
 * (não cobra semanas em que o app ainda não existia para você).
 */
export function consistency(sessions: Session[], weeklyGoal: number, days: number, now = Date.now()) {
  const first = finishedSessions(sessions).at(-1)?.startedAt
  const windowStart = now - days * DAY
  const from = first != null && first > windowStart ? dayStart(first) : windowStart
  const effectiveDays = Math.max(1, Math.round((now - from) / DAY))
  const done = inRange(sessions, from, now + 1).length
  const planned = Math.max(1, Math.round((weeklyGoal * effectiveDays) / 7))
  const pausedDays = overlapDays(trainingBreaks(sessions, now, BREAK_DAYS), from, now)
  return { done, planned, pct: Math.min(100, Math.round((done / planned) * 100)), from, days: effectiveDays, clipped: from !== windowStart, pausedDays }
}

function dayStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Dias de afastamento dentro do período [from, to). */
function overlapDays(breaks: TrainingBreak[], from: number, to: number): number {
  let ms = 0
  for (const b of breaks) ms += Math.max(0, Math.min(b.to, to) - Math.max(b.from, from))
  return Math.floor(ms / DAY)
}

/**
 * Média semanal de séries por músculo nas últimas `weeks` semanas em que você treinou
 * (semanas sem nenhum treino, como num afastamento, não puxam a média para baixo).
 * Procura até `lookback` semanas para trás.
 */
export function muscleAverage(sessions: Session[], library: LibraryExercise[], thisWeek: number, weeks = 4, lookback = 12) {
  const used: Session[] = []
  let n = 0
  let skipped = 0
  for (let i = 1; i <= lookback && n < weeks; i++) {
    const from = thisWeek - i * 7 * DAY
    const list = inRange(sessions, from, from + 7 * DAY)
    if (!list.length) { skipped++; continue }
    used.push(...list)
    n++
  }
  const sum = setsPerMuscle(used, library)
  const avg = Object.fromEntries(MUSCLES.map((k) => [k, n ? sum[k] / n : 0])) as Record<Muscle, number>
  return { avg, weeks: n, skipped }
}

export interface ExerciseStatus {
  id: string
  name: string
  muscle: Muscle
  signal: Signal
  detail: string
  lastTs: number
  e1rm: number
  /** Sessões sem melhorar (depois de uma volta, conta desde a volta) */
  sincePR: number
  stagnant: boolean
  /** Voltando de afastamento (abaixo do recorde de antes da pausa) */
  returning: ProgressState['returning']
  /** O último registro é o primeiro depois de uma pausa ou lesão */
  justBack: boolean
}

export interface Report {
  from: number
  to: number
  workouts: number
  sets: number
  reps: number
  muscles: Record<Muscle, number>
  prevMuscles: Record<Muscle, number>
  prs: PrEvent[]
  best?: { name: string; detail: string }
  /** afterBreak: a queda atravessa um afastamento ou lesão (esperada, não é regressão) */
  worst?: { name: string; detail: string; afterBreak?: boolean }
  prevWorkouts: number
  period: 'week' | 'month'
  /** Afastamentos (14+ dias sem treinar) que tocam o período */
  breaks: TrainingBreak[]
}

export interface ReportOptions {
  now?: number
  events?: readonly TimelineEvent[]
  period?: Report['period']
}

/** Séries válidas de trabalho (sem aquecimento). Cada mini-série do Myo conta como uma. */
function countSets(sessions: Session[]) {
  let sets = 0
  let reps = 0
  for (const s of sessions)
    for (const b of s.blocks) {
      if (b.warmup) continue
      for (const e of b.exercises)
        for (const x of e.sets)
          if (x.done) {
            sets++
            if (e.def.type !== 'isometric') reps += setReps(x, e.def)
          }
    }
  return { sets, reps }
}

export function buildReport(all: Session[], library: LibraryExercise[], from: number, to: number, prevFrom: number, opts: ReportOptions = {}): Report {
  const now = opts.now ?? to
  const cur = inRange(all, from, to)
  const prev = inRange(all, prevFrom, from)
  const { sets, reps } = countSets(cur)
  const prs: PrEvent[] = []
  let best: Report['best']
  let worst: Report['worst']
  let bestScore = -Infinity
  // a pior queda sem explicação tem prioridade; uma queda depois de afastamento só aparece se não houver outra
  let worstScore = Infinity
  let explained: Report['worst']
  let explainedScore = Infinity
  for (const ex of library) {
    prs.push(...prEvents(all, ex.id, ex.name).filter((p) => p.ts >= from && p.ts < to))
    const entries = entriesFor(all, ex.id)
    let lastIdx = -1
    let beforeIdx = -1
    for (let i = 0; i < entries.length; i++) {
      if (entries[i].ts < from) beforeIdx = i
      else if (entries[i].ts < to) lastIdx = i
    }
    if (lastIdx === -1 || beforeIdx === -1) continue
    const last = entries[lastIdx]
    const before = entries[beforeIdx]
    const delta = (last.bestE1rm - before.bestE1rm) / before.bestE1rm
    const c = compare(last, before)
    if (delta > bestScore) { bestScore = delta; best = { name: ex.name, detail: c.detail } }
    const afterBreak = comebacks(entries, opts.events).some((b) => b.index > beforeIdx && b.index <= lastIdx)
    if (afterBreak) {
      if (delta < explainedScore) { explainedScore = delta; explained = { name: ex.name, detail: c.detail, afterBreak: true } }
    } else if (delta < worstScore) { worstScore = delta; worst = { name: ex.name, detail: c.detail } }
  }
  if (bestScore <= 0) best = undefined
  if (worstScore >= 0 || (best && worst && best.name === worst.name)) worst = undefined
  if (!worst && explainedScore < 0 && explained?.name !== best?.name) worst = explained
  const breaks = trainingBreaks(all, now, BREAK_DAYS).filter((b) => b.from < to && b.to > from)
  return {
    from, to, workouts: cur.length, prevWorkouts: prev.length, sets, reps,
    muscles: setsPerMuscle(cur, library), prevMuscles: setsPerMuscle(prev, library),
    prs, best, worst,
    period: opts.period ?? (to - from > 8 * DAY ? 'month' : 'week'), breaks,
  }
}

export function weeklyReport(all: Session[], library: LibraryExercise[], now = Date.now(), events: readonly TimelineEvent[] = []) {
  const thisWeek = weekStart(now)
  const from = thisWeek - 7 * DAY
  return buildReport(all, library, from, thisWeek, from - 7 * DAY, { now, events, period: 'week' })
}

export function monthlyReport(all: Session[], library: LibraryExercise[], now = Date.now(), events: readonly TimelineEvent[] = []) {
  const thisMonth = monthStart(now)
  const from = monthStart(thisMonth - DAY)
  return buildReport(all, library, from, thisMonth, monthStart(from - DAY), { now, events, period: 'month' })
}

/** Situação de cada exercício com registros: sinal do último treino, 1RM, estagnação e volta de afastamento. */
export function exerciseStatuses(sessions: Session[], library: LibraryExercise[], events: readonly TimelineEvent[] = []): ExerciseStatus[] {
  const out: ExerciseStatus[] = []
  for (const ex of library) {
    const entries = entriesFor(sessions, ex.id)
    if (!entries.length) continue
    const last = entries[entries.length - 1]
    const c = compare(last, entries[entries.length - 2])
    const p = progressState(entries, events)
    out.push({
      id: ex.id, name: ex.name, muscle: ex.muscle, signal: c.signal, detail: c.detail,
      lastTs: last.ts, e1rm: last.bestE1rm, sincePR: p.sincePR, stagnant: p.stagnant,
      returning: p.returning, justBack: p.comeback?.index === entries.length - 1,
    })
  }
  return out.sort((a, b) => b.lastTs - a.lastTs)
}
