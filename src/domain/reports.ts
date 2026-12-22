import type { AppState, BodyEntry, LibraryExercise, Muscle, RoutineVersion, Session, TimelineEvent } from '../types'
import { finishedSessions, sessionVolume, setReps } from '../lib/progress'
import { buildReport, type Report } from './analytics'
import { dailySeries } from './body'
import { trainingBreaks, type TrainingBreak } from './breaks'
import { addDays, dayStart, weekStart } from './dates'
import { MUSCLES } from './muscles'
import { currentRoutineName, currentRoutineStart } from './routine'
import { BREAK_DAYS, entriesFor, type PrEvent } from './signals'
import { countSets, muscleSets } from './volume'

/*
 * Relatórios de progresso (Semana, Mês, Ano e Ficha) com comparação JUSTA com o período anterior.
 * Tudo calculado na hora a partir do histórico; nada é guardado. Regras (docs/DECISOES.md, padrão de 22/12/2026):
 * - período em andamento compara com o MESMO TRECHO do anterior (1 a 22/12 × 1 a 22/11);
 * - períodos de tamanhos diferentes (fevereiro × janeiro, fichas) comparam POR SEMANA;
 * - séries seguem a regra única `countSets` (volume.ts); recordes vêm de records.ts (via buildReport);
 * - pausa (14+ dias sem treinar) e lesão registrada explicam a queda: nunca aparece como piora.
 */

const DAY = 86_400_000

export type CalendarKind = 'week' | 'month' | 'year'
export type ReportKind = CalendarKind | 'routine'

export interface Period {
  kind: ReportKind
  /** Início (00:00, hora local) */
  from: number
  /** Fim exclusivo. Ficha atual: Infinity */
  to: number
  /** Ficha: id da versão ('current' = a atual) e nome */
  routineId?: string
  name?: string
}

export interface Window {
  from: number
  to: number
}

/** Dias de calendário entre dois instantes (o horário de verão não muda a conta). */
export const dayCount = (from: number, to: number) => Math.max(0, Math.round((dayStart(to) - dayStart(from)) / DAY))

/** Semana (segunda a domingo), mês ou ano que contém `anchor`, na hora local. */
export function periodOf(kind: CalendarKind, anchor: number): Period {
  if (kind === 'week') {
    const from = weekStart(anchor)
    return { kind, from, to: addDays(from, 7) }
  }
  const d = new Date(anchor)
  if (kind === 'month') return { kind, from: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() }
  return { kind, from: new Date(d.getFullYear(), 0, 1).getTime(), to: new Date(d.getFullYear() + 1, 0, 1).getTime() }
}

/** O período `n` passos antes (n < 0) ou depois. Só para semana, mês e ano (fichas andam pela lista de versões). */
export function shiftPeriod(p: Period, n: number): Period {
  if (p.kind === 'routine') throw new Error('shiftPeriod: ficha anda pela lista de versões')
  const d = new Date(p.from)
  if (p.kind === 'week') return periodOf('week', addDays(p.from, 7 * n))
  if (p.kind === 'month') return periodOf('month', new Date(d.getFullYear(), d.getMonth() + n, 1).getTime())
  return periodOf('year', new Date(d.getFullYear() + n, 0, 1).getTime())
}

/** Fim de hoje (00:00 de amanhã). */
const endOfToday = (now: number) => addDays(dayStart(now), 1)

export function inWindow(sessions: Session[], w: Window): Session[] {
  return finishedSessions(sessions).filter((s) => s.startedAt >= w.from && s.startedAt < w.to)
}

// ---------------------------------------------------------------- comparação justa

/**
 * same: períodos completos do mesmo tamanho (semana × semana, julho × agosto);
 * toDate: período em andamento × o mesmo número de dias do anterior;
 * perWeek: tamanhos diferentes (meses, fichas): compara por semana.
 */
export type CompareMode = 'same' | 'toDate' | 'perWeek'

export interface FairCompare {
  cur: Window
  prev: Window | null
  mode: CompareMode
  curDays: number
  prevDays: number
}

/**
 * Janelas da comparação. `prev` só para ficha (a versão anterior); semana/mês/ano usam o período anterior do calendário.
 * Período em andamento: termina hoje, e o anterior é cortado no mesmo número de dias.
 */
export function fairCompare(p: Period, now: number, prev?: Period | null): FairCompare {
  const inProgress = now >= p.from && now < p.to
  const curTo = inProgress ? Math.min(p.to, endOfToday(now)) : p.to
  const curDays = dayCount(p.from, curTo)
  const cur = { from: p.from, to: curTo }
  if (p.kind === 'routine') {
    if (!prev) return { cur, prev: null, mode: 'perWeek', curDays, prevDays: 0 }
    const pw = { from: prev.from, to: Math.min(prev.to, p.from) }
    return { cur, prev: pw, mode: 'perWeek', curDays, prevDays: dayCount(pw.from, pw.to) }
  }
  const pp = shiftPeriod(p, -1)
  const prevTo = inProgress ? Math.min(pp.to, addDays(pp.from, curDays)) : pp.to
  const prevDays = dayCount(pp.from, prevTo)
  const mode: CompareMode = curDays !== prevDays ? 'perWeek' : inProgress ? 'toDate' : 'same'
  return { cur, prev: { from: pp.from, to: prevTo }, mode, curDays, prevDays }
}

/** Valor por semana num período de `days` dias (período curto conta como 1 semana: nunca divide por quase zero). */
export const perWeek = (value: number, days: number) => value / Math.max(1, days / 7)

// ---------------------------------------------------------------- números do período

export interface PeriodStats {
  from: number
  to: number
  days: number
  workouts: number
  /** Dias diferentes com treino */
  trainedDays: number
  /** Séries pela regra única (countSets): aquecimento e isometria fora, Myo = ativação + minis ÷ 2 */
  sets: number
  /** Reps das séries feitas (sem aquecimento e sem isometria) */
  reps: number
  /** Volume em kg, a mesma conta do Histórico (halter em dobro) */
  volume: number
  /** Tempo de treino (início → fim) em minutos */
  minutes: number
  /** Séries por músculo (principal 1, secundário 0,5) */
  muscles: Record<Muscle, number>
  /** Fichas mais feitas (nome mais recente), da mais feita para a menos */
  workoutsById: { id: string; name: string; count: number }[]
  /** Exercícios mais feitos: nº de treinos, depois séries */
  exercises: { id: string; name: string; sessions: number; sets: number }[]
}

/** Números de um período [from, to). Treino em andamento (sem fim) não entra. */
export function periodStats(sessions: Session[], library: LibraryExercise[], from: number, to: number): PeriodStats {
  const list = inWindow(sessions, { from, to })
  const lib = new Map(library.map((e) => [e.id, e]))
  const perSide = (id: string, s: Session) =>
    lib.get(id)?.perSide ?? s.blocks.some((b) => b.exercises.some((e) => e.exerciseId === id && e.def.equipment === 'dumbbell'))
  let sets = 0
  let reps = 0
  let volume = 0
  let minutes = 0
  const days = new Set<number>()
  const byWorkout = new Map<string, { id: string; name: string; count: number }>()
  const byExercise = new Map<string, { id: string; name: string; sessions: number; sets: number }>()
  // do mais novo para o mais antigo: o primeiro nome visto é o mais recente
  for (const s of list) {
    days.add(dayStart(s.startedAt))
    if (s.finishedAt && s.finishedAt > s.startedAt) minutes += (s.finishedAt - s.startedAt) / 60_000
    volume += sessionVolume(s, (id) => perSide(id, s))
    const w = byWorkout.get(s.workoutId) ?? { id: s.workoutId, name: s.workoutName, count: 0 }
    w.count++
    byWorkout.set(s.workoutId, w)
    const seen = new Set<string>()
    for (const b of s.blocks)
      for (const e of b.exercises) {
        const n = countSets(e, b)
        sets += n
        if (!b.warmup && e.def.type !== 'isometric') for (const x of e.sets) if (x.done) reps += setReps(x, e.def)
        if (!e.sets.some((x) => x.done)) continue
        const ex = byExercise.get(e.exerciseId) ?? { id: e.exerciseId, name: lib.get(e.exerciseId)?.name ?? e.def.name, sessions: 0, sets: 0 }
        if (!seen.has(e.exerciseId)) ex.sessions++
        seen.add(e.exerciseId)
        ex.sets += n
        byExercise.set(e.exerciseId, ex)
      }
  }
  const ms = muscleSets(list, library)
  return {
    from, to, days: dayCount(from, to),
    workouts: list.length, trainedDays: days.size, sets, reps, volume: Math.round(volume), minutes: Math.round(minutes),
    muscles: Object.fromEntries(MUSCLES.map((m) => [m, ms[m].total])) as Record<Muscle, number>,
    workoutsById: [...byWorkout.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    exercises: [...byExercise.values()].sort((a, b) => b.sessions - a.sessions || b.sets - a.sets || a.name.localeCompare(b.name)),
  }
}

// ---------------------------------------------------------------- semanas na meta e sequência

/**
 * met: bateu a meta; current: semana de hoje, ainda em andamento (não quebra a sequência);
 * injury: semana com lesão registrada (até a liberação) sem bater a meta: "congelada", não quebra nem conta;
 * paused: semana sem bater a meta dentro de uma pausa de 14+ dias (quebra, mas aparece em cor neutra);
 * missed: não bateu a meta.
 */
export type WeekState = 'met' | 'missed' | 'paused' | 'injury' | 'current'

export interface WeekMark {
  /** Segunda-feira 00:00 */
  from: number
  count: number
  state: WeekState
}

export interface Streak {
  /** Semanas seguidas na meta até agora (a semana em andamento não quebra) */
  current: number
  /** Maior sequência de todas */
  best: number
  bestFrom?: number
  /** Fim (exclusivo) da última semana da maior sequência */
  bestTo?: number
  thisWeek: { done: number; goal: number }
  /** Todas as semanas desde a do primeiro treino, da mais antiga para a atual */
  weeks: WeekMark[]
}

/** Lesões registradas com a janela de cada uma: da data até a liberação (sem liberação: até o primeiro treino depois dela, ou hoje). */
function injuryList(sessions: Session[], events: readonly TimelineEvent[], now: number): { event: TimelineEvent; window: Window }[] {
  const times = finishedSessions(sessions).map((s) => s.startedAt).reverse()
  return events
    .filter((e) => e.kind === 'injury' && typeof e.date === 'number')
    .map((e) => {
      const from = dayStart(e.date)
      const to = e.clearedAt ?? times.find((t) => t > e.date) ?? now
      return { event: e, window: { from, to: Math.max(from, to) } }
    })
}

/** Janelas de lesão (ver injuryList). */
export function injuryWindows(sessions: Session[], events: readonly TimelineEvent[], now: number): Window[] {
  return injuryList(sessions, events, now).map((x) => x.window)
}

const overlaps = (a: Window, b: Window) => a.from < b.to && a.to > b.from

const streakCache = new WeakMap<Session[], Map<string, Streak>>()

/** Semanas na meta e sequência, desde a semana do primeiro treino. Meta = treinos por semana (Ajustes). */
export function weekStreak(sessions: Session[], goal: number, now: number, events: readonly TimelineEvent[] = []): Streak {
  const key = `${goal}|${now}|${events.length}|${events.map((e) => `${e.id}:${e.date}:${e.clearedAt ?? ''}:${e.kind ?? ''}`).join(',')}`
  const cached = streakCache.get(sessions)?.get(key)
  if (cached) return cached
  const g = Math.max(1, goal)
  const done = finishedSessions(sessions)
  const counts = new Map<number, number>()
  for (const s of done) {
    const w = weekStart(s.startedAt)
    counts.set(w, (counts.get(w) ?? 0) + 1)
  }
  const thisWeek = weekStart(now)
  const first = done.at(-1)
  const weeks: WeekMark[] = []
  if (first) {
    const breaks = trainingBreaks(sessions, now, BREAK_DAYS)
    const injuries = injuryWindows(sessions, events, now)
    for (let w = weekStart(first.startedAt); w <= thisWeek; w = addDays(w, 7)) {
      const count = counts.get(w) ?? 0
      const win = { from: w, to: addDays(w, 7) }
      let state: WeekState
      if (count >= g) state = 'met'
      else if (w === thisWeek) state = 'current'
      else if (injuries.some((i) => overlaps(i, win))) state = 'injury'
      else if (breaks.some((b) => overlaps(b, win))) state = 'paused'
      else state = 'missed'
      weeks.push({ from: w, count, state })
    }
  }
  let run = 0
  let runFrom = 0
  let best = 0
  let bestFrom: number | undefined
  let bestTo: number | undefined
  for (const w of weeks) {
    if (w.state === 'met') {
      if (run === 0) runFrom = w.from
      run++
      if (run > best) {
        best = run
        bestFrom = runFrom
        bestTo = addDays(w.from, 7)
      }
    } else if (w.state === 'missed' || w.state === 'paused') run = 0
  }
  const out: Streak = { current: run, best, bestFrom, bestTo, thisWeek: { done: counts.get(thisWeek) ?? 0, goal: g }, weeks }
  const map = streakCache.get(sessions) ?? new Map<string, Streak>()
  if (map.size > 20) map.clear()
  map.set(key, out)
  streakCache.set(sessions, map)
  return out
}

// ---------------------------------------------------------------- fichas (mesociclos)

export interface RoutinePeriod {
  /** Id da versão; 'current' = as fichas de agora */
  id: string
  name: string
  from: number
  /** Fim exclusivo; a atual: Infinity */
  to: number
  current: boolean
}

/** Versões das fichas (Rotina › Versões) + a atual, da mais antiga para a mais nova. */
export function routinePeriods(state: Pick<AppState, 'routines' | 'meta' | 'sessions'>, now: number): RoutinePeriod[] {
  const old = [...state.routines]
    .filter((r) => typeof r.startedAt === 'number' && typeof r.endedAt === 'number')
    .sort((a, b) => a.startedAt - b.startedAt)
    .map((r) => ({ id: r.id, name: r.name, from: dayStart(r.startedAt), to: r.endedAt, current: false }))
  const from = dayStart(currentRoutineStart(state, now))
  return [...old, { id: 'current', name: currentRoutineName(state.meta), from, to: Infinity, current: true }]
}

export const routineToPeriod = (r: RoutinePeriod): Period => ({ kind: 'routine', from: r.from, to: r.to, routineId: r.id, name: r.name })

// ---------------------------------------------------------------- relatório completo

export interface ReportInput {
  sessions: Session[]
  library: LibraryExercise[]
  events: readonly TimelineEvent[]
  body: BodyEntry[]
  /** Meta semanal (Ajustes) */
  goal: number
  routines: RoutineVersion[]
  meta: AppState['meta']
}

/** Destaque do período (um só). O texto sai de reportText.ts. */
export type Highlight =
  | { kind: 'records'; exerciseId: string; name: string; count: number; last: PrEvent }
  | { kind: 'streak'; weeks: number }
  | { kind: 'mostWorkouts'; workouts: number }
  | { kind: 'comeback'; days: number; weeks: number }
  | { kind: 'record'; exerciseId: string; name: string; last: PrEvent }

export interface MonthBar {
  from: number
  workouts: number
  /** Mês sem treino dentro de uma pausa (cinza, não "zero") */
  paused: boolean
  prs: number
}

export interface Lift {
  id: string
  name: string
  /** 1RM estimado: melhor dos 2 primeiros treinos da ficha × melhor dos 2 últimos */
  start: number
  end: number
  pct: number
}

export interface PeriodReport {
  period: Period
  inProgress: boolean
  compare: FairCompare
  stats: PeriodStats
  /** Período anterior equivalente (null: não há, ex.: primeira ficha) */
  prev: PeriodStats | null
  /** Antes do primeiro treino: não há histórico para comparar */
  prevBeforeHistory: boolean
  /** Semanas do período (a segunda-feira cai nele) */
  weeks: WeekMark[]
  weeksMet: number
  /** Semanas que contam (sem a em andamento e sem as de lesão) */
  weeksCounted: number
  streak: Streak
  prs: PrEvent[]
  best?: Report['best']
  worst?: Report['worst']
  /** Pausas de 14+ dias que tocam o período atual / o anterior */
  breaks: TrainingBreak[]
  prevBreaks: TrainingBreak[]
  /** Lesões registradas que tocam o período atual (texto só na tela, nunca na imagem) */
  injuries: TimelineEvent[]
  pausedDays: number
  highlight: Highlight | null
  body: { weight?: number; prevWeight?: number; waist?: number; prevWaist?: number }
  /** Ano: um por mês até hoje */
  months?: MonthBar[]
  bestMonth?: MonthBar
  /** Ficha: evolução do 1RM estimado por exercício, do que mais subiu para o que menos subiu */
  lifts?: Lift[]
  /** Primeiro treino registrado (para "desde 14/07") */
  firstSession?: number
  /** Ficha anterior (para o texto da comparação) */
  prevRoutine?: { name: string; days: number }
}

/** Dias de pausa dentro de uma janela. */
function overlapDays(breaks: TrainingBreak[], w: Window): number {
  let ms = 0
  for (const b of breaks) ms += Math.max(0, Math.min(b.to, w.to) - Math.max(b.from, w.from))
  return Math.floor(ms / DAY)
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : undefined)
const round1 = (n: number | undefined) => (n == null ? undefined : Math.round(n * 10) / 10)

function bodyIn(body: BodyEntry[], w: Window | null) {
  if (!w) return { weight: undefined, waist: undefined }
  const inside = (p: { ts: number }) => p.ts >= w.from && p.ts < w.to
  return {
    weight: round1(avg(dailySeries(body, 'weight').filter(inside).map((p) => p.v))),
    waist: round1(dailySeries(body, 'waist').filter(inside).at(-1)?.v),
  }
}

/** Evolução por exercício dentro de [from, to): melhor 1RM est. dos 2 primeiros treinos × dos 2 últimos (precisa de 3+ treinos). */
export function liftsIn(sessions: Session[], library: LibraryExercise[], w: Window): Lift[] {
  const out: Lift[] = []
  for (const ex of library) {
    const list = entriesFor(sessions, ex.id).filter((e) => e.ts >= w.from && e.ts < w.to && e.bestE1rm > 0)
    if (list.length < 3) continue
    const start = Math.max(...list.slice(0, 2).map((e) => e.bestE1rm))
    const end = Math.max(...list.slice(-2).map((e) => e.bestE1rm))
    out.push({ id: ex.id, name: ex.name, start, end, pct: Math.round(((end - start) / start) * 100) })
  }
  return out.sort((a, b) => b.pct - a.pct || a.name.localeCompare(b.name))
}

function highlightOf(r: Omit<PeriodReport, 'highlight'>, input: ReportInput, now: number): Highlight | null {
  // 1. exercício com mais recordes no período (2 ou mais)
  const byEx = new Map<string, PrEvent[]>()
  for (const p of r.prs) byEx.set(p.exerciseId, [...(byEx.get(p.exerciseId) ?? []), p])
  const gain = (p: PrEvent) => (p.prev > 0 ? p.value / p.prev : 1)
  let top: PrEvent[] | undefined
  for (const list of byEx.values())
    if (!top || list.length > top.length || (list.length === top.length && gain(list.at(-1)!) > gain(top.at(-1)!))) top = list
  if (top && top.length >= 2) return { kind: 'records', exerciseId: top[0].exerciseId, name: top[0].name, count: top.length, last: top.at(-1)! }
  // 2. maior sequência de todas batida neste período (3+ semanas)
  const s = r.streak
  if (s.best >= 3 && s.bestTo != null && s.bestTo > r.compare.cur.from && s.bestTo <= addDays(r.compare.cur.to, 7)) return { kind: 'streak', weeks: s.best }
  // 3. mês com mais treinos desde o começo (precisa de 2 meses anteriores com treino)
  if (r.period.kind === 'month' && r.stats.workouts > 0) {
    const prior = new Map<number, number>()
    for (const x of finishedSessions(input.sessions)) {
      if (x.startedAt >= r.period.from) continue
      const k = new Date(x.startedAt).getFullYear() * 12 + new Date(x.startedAt).getMonth()
      prior.set(k, (prior.get(k) ?? 0) + 1)
    }
    if (prior.size >= 2 && r.stats.workouts > Math.max(...prior.values())) return { kind: 'mostWorkouts', workouts: r.stats.workouts }
  }
  // 4. voltou de uma pausa e bateu a meta em todas as semanas completas desde então
  // pausa que terminou (com um treino) dentro do período; a pausa em andamento termina "agora" e não conta
  const back = r.breaks.find((b) => b.to > r.compare.cur.from && b.to < r.compare.cur.to && b.to !== now)
  if (back) {
    const after = r.weeks.filter((w) => w.from >= weekStart(back.to) && w.state !== 'current' && w.state !== 'injury')
    if (after.length >= 1 && after.every((w) => w.state === 'met')) return { kind: 'comeback', days: back.days, weeks: after.length }
  }
  // 5. um recorde: o de maior ganho (carga primeiro)
  if (r.prs.length) {
    const order = { carga: 0, reps: 1, '1RM': 2 } as const
    const p = [...r.prs].sort((a, b) => order[a.kind] - order[b.kind] || gain(b) - gain(a))[0]
    return { kind: 'record', exerciseId: p.exerciseId, name: p.name, last: p }
  }
  return null
}

/** Relatório de um período com a comparação justa, semanas na meta, recordes, destaque e corpo. */
export function buildPeriodReport(input: ReportInput, p: Period, now: number): PeriodReport {
  const { sessions, library, events, body } = input
  let prevPeriod: Period | null = null
  let prevRoutine: PeriodReport['prevRoutine']
  if (p.kind === 'routine') {
    const list = routinePeriods(input, now)
    const i = list.findIndex((r) => r.id === p.routineId)
    if (i > 0) {
      prevPeriod = routineToPeriod(list[i - 1])
      prevRoutine = { name: list[i - 1].name, days: dayCount(list[i - 1].from, Math.min(list[i - 1].to, p.from)) }
    }
  }
  const compare = fairCompare(p, now, prevPeriod)
  const { cur, prev } = compare
  const stats = periodStats(sessions, library, cur.from, cur.to)
  const first = finishedSessions(sessions).at(-1)?.startedAt
  const prevBeforeHistory = !prev || first == null || prev.to <= dayStart(first)
  const prevStats = prev && !prevBeforeHistory ? periodStats(sessions, library, prev.from, prev.to) : null
  const base = buildReport(sessions, library, cur.from, cur.to, prev?.from ?? cur.from, { now, events })
  const allBreaks = trainingBreaks(sessions, now, BREAK_DAYS)
  const streak = weekStreak(sessions, input.goal, now, events)
  const weeks = streak.weeks.filter((w) => w.from >= cur.from && w.from < cur.to)
  const counted = weeks.filter((w) => w.state !== 'current' && w.state !== 'injury')
  const injuryEvents = injuryList(sessions, events, now).filter((x) => overlaps(x.window, cur)).map((x) => x.event)
  const b = bodyIn(body, cur)
  const pb = bodyIn(body, prev)
  const report: Omit<PeriodReport, 'highlight'> = {
    period: p,
    inProgress: now >= p.from && now < p.to,
    compare,
    stats,
    prev: prevStats,
    prevBeforeHistory,
    weeks,
    weeksMet: counted.filter((w) => w.state === 'met').length,
    weeksCounted: counted.length,
    streak,
    prs: base.prs,
    best: base.best,
    worst: base.worst,
    breaks: allBreaks.filter((x) => overlaps(x, cur)),
    prevBreaks: prev ? allBreaks.filter((x) => overlaps(x, prev)) : [],
    injuries: injuryEvents,
    pausedDays: overlapDays(allBreaks, cur),
    body: { weight: b.weight, prevWeight: pb.weight, waist: b.waist, prevWaist: pb.waist },
    firstSession: first,
    ...(prevRoutine ? { prevRoutine } : {}),
  }
  if (p.kind === 'year') {
    const months: MonthBar[] = []
    for (let m = 0; m < 12; m++) {
      const from = new Date(new Date(p.from).getFullYear(), m, 1).getTime()
      if (from >= cur.to) break
      const to = new Date(new Date(p.from).getFullYear(), m + 1, 1).getTime()
      const workouts = inWindow(sessions, { from, to }).length
      months.push({ from, workouts, paused: workouts === 0 && allBreaks.some((x) => overlaps(x, { from, to })), prs: base.prs.filter((x) => x.ts >= from && x.ts < to).length })
    }
    report.months = months
    const bestMonth = [...months].sort((a, c) => c.workouts - a.workouts || c.prs - a.prs || a.from - c.from)[0]
    if (bestMonth?.workouts) report.bestMonth = bestMonth
  }
  if (p.kind === 'routine') report.lifts = liftsIn(sessions, library, cur)
  return { ...report, highlight: highlightOf(report, input, now) }
}

// ---------------------------------------------------------------- navegação

/** Período que abre primeiro: o atual; semana e mês sem treino ainda abrem o anterior. Ficha: a atual. */
export function defaultPeriod(kind: ReportKind, input: Pick<ReportInput, 'sessions' | 'routines' | 'meta'>, now: number): Period {
  if (kind === 'routine') return routineToPeriod(routinePeriods(input, now).at(-1)!)
  const p = periodOf(kind, now)
  if (kind !== 'year' && inWindow(input.sessions, { from: p.from, to: p.to }).length === 0) return shiftPeriod(p, -1)
  return p
}

/** Período anterior (-1) ou seguinte (+1), ou null se não houver (futuro, antes do primeiro treino, sem ficha). */
export function stepPeriod(p: Period, dir: -1 | 1, input: Pick<ReportInput, 'sessions' | 'routines' | 'meta'>, now: number): Period | null {
  if (p.kind === 'routine') {
    const list = routinePeriods(input, now)
    const i = list.findIndex((r) => r.id === p.routineId)
    const next = list[i + dir]
    return i === -1 || !next ? null : routineToPeriod(next)
  }
  const next = shiftPeriod(p, dir)
  if (dir > 0) return next.from > now ? null : next
  const first = finishedSessions(input.sessions).at(-1)?.startedAt
  return first == null || next.to <= first ? null : next
}
