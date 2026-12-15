import type { LibraryExercise, Muscle, Session } from '../types'
import { finishedSessions, setReps } from '../lib/progress'
import { MUSCLES } from './muscles'
import { compare, entriesFor, isStagnant, prEvents, sessionsSincePR as sessionsSincePRCount, type PrEvent, type Signal } from './signals'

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

/** Treinos por semana nas últimas N semanas (a mais antiga primeiro). */
export function weeklyCounts(sessions: Session[], weeks = 12, now = Date.now()) {
  const start = weekStart(now)
  return Array.from({ length: weeks }, (_, i) => {
    const from = start - (weeks - 1 - i) * 7 * DAY
    return { from, count: inRange(sessions, from, from + 7 * DAY).length }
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

/** Treinos feitos ÷ planejados no período (meta semanal). */
export function consistency(sessions: Session[], weeklyGoal: number, days: number, now = Date.now()) {
  const done = inRange(sessions, now - days * DAY, now + 1).length
  const planned = Math.max(1, Math.round((weeklyGoal * days) / 7))
  return { done, planned, pct: Math.min(100, Math.round((done / planned) * 100)) }
}

export interface ExerciseStatus {
  id: string
  name: string
  muscle: Muscle
  signal: Signal
  detail: string
  lastTs: number
  e1rm: number
  sincePR: number
  stagnant: boolean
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
  worst?: { name: string; detail: string }
  prevWorkouts: number
}

export function buildReport(all: Session[], library: LibraryExercise[], from: number, to: number, prevFrom: number): Report {
  const cur = inRange(all, from, to)
  const prev = inRange(all, prevFrom, from)
  let sets = 0
  let reps = 0
  for (const s of cur)
    for (const b of s.blocks)
      for (const e of b.exercises)
        for (const x of e.sets)
          if (x.done) {
            sets++
            if (e.def.type !== 'isometric') reps += setReps(x, e.def)
          }
  const prs: PrEvent[] = []
  let best: Report['best']
  let worst: Report['worst']
  let bestScore = -Infinity
  let worstScore = Infinity
  for (const ex of library) {
    prs.push(...prEvents(all, ex.id, ex.name).filter((p) => p.ts >= from && p.ts < to))
    const entries = entriesFor(all, ex.id)
    const inPeriod = entries.filter((e) => e.ts >= from && e.ts < to)
    if (!inPeriod.length) continue
    const last = inPeriod[inPeriod.length - 1]
    const before = entries.filter((e) => e.ts < from).pop()
    if (!before) continue
    const delta = (last.bestE1rm - before.bestE1rm) / before.bestE1rm
    const c = compare(last, before)
    if (delta > bestScore) { bestScore = delta; best = { name: ex.name, detail: c.detail } }
    if (delta < worstScore) { worstScore = delta; worst = { name: ex.name, detail: c.detail } }
  }
  if (best && worst && best.name === worst.name) worst = undefined
  if (worstScore >= 0) worst = undefined
  return {
    from, to, workouts: cur.length, prevWorkouts: prev.length, sets, reps,
    muscles: setsPerMuscle(cur, library), prevMuscles: setsPerMuscle(prev, library),
    prs, best: bestScore > 0 ? best : undefined, worst,
  }
}

export function weeklyReport(all: Session[], library: LibraryExercise[], now = Date.now()) {
  const thisWeek = weekStart(now)
  const from = thisWeek - 7 * DAY
  return buildReport(all, library, from, thisWeek, from - 7 * DAY)
}

export function monthlyReport(all: Session[], library: LibraryExercise[], now = Date.now()) {
  const thisMonth = monthStart(now)
  const from = monthStart(thisMonth - DAY)
  return buildReport(all, library, from, thisMonth, monthStart(from - DAY))
}

/** Situação de cada exercício com registros: sinal do último treino, 1RM e estagnação. */
export function exerciseStatuses(sessions: Session[], library: LibraryExercise[]): ExerciseStatus[] {
  const out: ExerciseStatus[] = []
  for (const ex of library) {
    const entries = entriesFor(sessions, ex.id)
    if (!entries.length) continue
    const last = entries[entries.length - 1]
    const c = compare(last, entries[entries.length - 2])
    const since = sessionsSincePRCount(entries)
    out.push({
      id: ex.id, name: ex.name, muscle: ex.muscle, signal: c.signal, detail: c.detail,
      lastTs: last.ts, e1rm: last.bestE1rm, sincePR: since, stagnant: isStagnant(entries),
    })
  }
  return out.sort((a, b) => b.lastTs - a.lastTs)
}
