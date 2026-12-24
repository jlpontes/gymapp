import type { ExerciseLog, Session, TimelineEvent } from '../types'
import { e1rm, finishedSessions, setReps, sideWarmup } from '../lib/progress'
import { num } from '../lib/format'
import { exerciseRecords, headlineEvents, type CelebratedKind, type RecordFamily } from './records'

const DAY = 86_400_000

/** Um registro de um exercício numa sessão. */
export interface Entry {
  ts: number
  sessionId: string
  log: ExerciseLog
  /** Séries válidas (Myo: só a ativação conta para carga/1RM) */
  sets: { load: number; reps: number }[]
  maxLoad: number
  /** Soma das reps nas séries com a carga máxima */
  repsAtMax: number
  bestE1rm: number
  volume: number
}

export function entryOf(s: Session, log: ExerciseLog): Entry | null {
  if (log.def.type === 'isometric') return null
  const done = log.sets.filter((x) => x.done && x.load != null)
  if (!done.length) return null
  const all = done.map((x) => ({ load: x.load as number, reps: setReps(x, log.def) }))
  const main = log.def.type === 'myo' ? all.slice(0, 1) : all
  const maxLoad = Math.max(...main.map((x) => x.load))
  return {
    ts: s.startedAt,
    sessionId: s.id,
    log,
    sets: all,
    maxLoad,
    repsAtMax: main.filter((x) => x.load === maxLoad).reduce((a, x) => a + x.reps, 0),
    bestE1rm: Math.round(Math.max(...main.map((x) => e1rm(x.load, x.reps))) * 10) / 10,
    volume: all.reduce((a, x) => a + x.load * x.reps, 0),
  }
}

/**
 * Histórico de todos os exercícios, montado numa passada só e guardado por lista de sessões.
 * O estado vem do immer (listas novas a cada mudança, nunca alteradas no lugar), então a lista
 * serve de chave: mudou um treino, a lista é outra e o índice é refeito.
 */
const indexCache = new WeakMap<Session[], Map<string, readonly Entry[]>>()

function entriesIndex(sessions: Session[]): Map<string, readonly Entry[]> {
  const cached = indexCache.get(sessions)
  if (cached) return cached
  const index = new Map<string, Entry[]>()
  for (const s of [...finishedSessions(sessions)].reverse())
    for (const b of s.blocks)
      for (const log of b.exercises) {
        const e = entryOf(s, log)
        if (!e || sideWarmup(s, b, log.exerciseId)) continue
        const list = index.get(log.exerciseId)
        if (list) list.push(e)
        else index.set(log.exerciseId, [e])
      }
  for (const list of index.values()) Object.freeze(list)
  indexCache.set(sessions, index)
  return index
}

const NONE: readonly Entry[] = Object.freeze([])

/** Histórico de um exercício, do mais antigo para o mais recente (não altere a lista devolvida). */
export function entriesFor(sessions: Session[], exerciseId: string): Entry[] {
  return (entriesIndex(sessions).get(exerciseId) ?? NONE) as Entry[]
}

export type Signal = 'load_up' | 'reps_up' | 'same' | 'down' | 'first'

export const SIGNAL_LABEL: Record<Signal, string> = {
  load_up: '▲ Carga subiu',
  reps_up: '▲ Reps subiram',
  same: '= Manteve',
  down: '▼ Caiu',
  first: '● Primeiro registro',
}

/** Compara um registro com o anterior. Regra visível ao usuário. */
export function compare(cur: Entry, prev: Entry | undefined): { signal: Signal; detail: string } {
  if (!prev) return { signal: 'first', detail: 'sem registro anterior' }
  if (cur.maxLoad > prev.maxLoad) return { signal: 'load_up', detail: `${num(prev.maxLoad)} → ${num(cur.maxLoad)} kg` }
  if (cur.maxLoad < prev.maxLoad) return { signal: 'down', detail: `${num(prev.maxLoad)} → ${num(cur.maxLoad)} kg` }
  const d = cur.repsAtMax - prev.repsAtMax
  if (d > 0) return { signal: 'reps_up', detail: `mesma carga, +${d} rep${d > 1 ? 's' : ''}` }
  if (d < 0) return { signal: 'down', detail: `mesma carga, ${d} rep${d < -1 ? 's' : ''}` }
  return { signal: 'same', detail: 'mesma carga e reps' }
}

export interface Records {
  maxLoad?: { value: number; ts: number }
  bestE1rm?: { value: number; ts: number }
  bestVolume?: { value: number; ts: number }
  /** Mais reps numa única série com a maior carga já usada */
  mostRepsAtMax?: { load: number; reps: number; ts: number }
}

export function recordsOf(entries: Entry[]): Records {
  const r: Records = {}
  for (const e of entries) {
    if (!r.maxLoad || e.maxLoad > r.maxLoad.value) r.maxLoad = { value: e.maxLoad, ts: e.ts }
    if (!r.bestE1rm || e.bestE1rm > r.bestE1rm.value) r.bestE1rm = { value: e.bestE1rm, ts: e.ts }
    if (!r.bestVolume || e.volume > r.bestVolume.value) r.bestVolume = { value: Math.round(e.volume), ts: e.ts }
  }
  if (r.maxLoad) {
    for (const e of entries)
      for (const s of e.sets)
        if (s.load === r.maxLoad.value && (!r.mostRepsAtMax || s.reps > r.mostRepsAtMax.reps))
          r.mostRepsAtMax = { load: s.load, reps: s.reps, ts: e.ts }
  }
  return r
}

/** Sessões desde o último recorde de 1RM estimado (0 = recorde na última). */
export function sessionsSincePR(entries: Entry[]): number {
  let best = -1
  let lastPr = -1
  entries.forEach((e, i) => {
    if (e.bestE1rm > best) {
      best = e.bestE1rm
      lastPr = i
    }
  })
  return lastPr === -1 ? 0 : entries.length - 1 - lastPr
}

export const STAGNATION_SESSIONS = 4
/** Dias sem fazer o exercício que contam como afastamento. */
export const BREAK_DAYS = 14
/** Por quantas sessões depois da volta o exercício aparece como "voltando de afastamento". */
export const RETURN_WINDOW = 8

/**
 * Volta depois de uma pausa: registro feito 14+ dias depois do anterior deste exercício,
 * ou o primeiro depois de uma lesão registrada na Jornada (data da lesão ou da liberação).
 */
export interface Comeback {
  /** Posição (em entries) do primeiro registro depois da pausa */
  index: number
  ts: number
  /** Último registro antes da pausa */
  prevTs: number
  gapDays: number
  injury?: { title: string; date: number }
}

export function comebacks(entries: readonly Entry[], events: readonly TimelineEvent[] = []): Comeback[] {
  const injuries = events.filter((e) => e.kind === 'injury')
  const out: Comeback[] = []
  for (let i = 1; i < entries.length; i++) {
    const prevTs = entries[i - 1].ts
    const ts = entries[i].ts
    const gapDays = Math.floor((ts - prevTs) / DAY)
    const between = (t?: number) => t != null && t > prevTs && t <= ts
    const injury = injuries.find((e) => between(e.date) || between(e.clearedAt))
    if (gapDays >= BREAK_DAYS || injury) {
      out.push({ index: i, ts, prevTs, gapDays, ...(injury ? { injury: { title: injury.title, date: injury.date } } : {}) })
    }
  }
  return out
}

export interface ProgressState {
  /** Sessões sem superar a melhor marca (contando só depois da última volta, se houver) */
  sincePR: number
  stagnant: boolean
  /** Última volta de afastamento ou lesão */
  comeback: Comeback | null
  /** Voltando: ainda abaixo do recorde de antes da pausa, nas primeiras sessões depois da volta */
  returning: {
    /** Melhor 1RM est. desde a volta ÷ recorde de antes (%) */
    pct: number
    /** Sessões desde a volta (inclui a da volta) */
    sessions: number
    prE1rm: number
    prLoad: number
    bestE1rm: number
  } | null
}

/**
 * Situação de progresso de um exercício, ciente de afastamentos.
 * Depois de uma pausa de 14+ dias ou de uma lesão, a contagem de "sem melhorar" recomeça:
 * a melhor marca passa a ser a melhor desde a volta. Os recordes nunca mudam nem somem.
 */
export function progressState(entries: readonly Entry[], events: readonly TimelineEvent[] = []): ProgressState {
  const list = comebacks(entries, events)
  const comeback = list.length ? list[list.length - 1] : null
  const since = comeback ? entries.slice(comeback.index) : entries
  const sincePR = sessionsSincePR(since as Entry[])
  const stagnant = since.length > STAGNATION_SESSIONS && sincePR >= STAGNATION_SESSIONS
  let returning: ProgressState['returning'] = null
  if (comeback) {
    const before = entries.slice(0, comeback.index)
    const prE1rm = Math.max(...before.map((e) => e.bestE1rm))
    const prLoad = Math.max(...before.map((e) => e.maxLoad))
    const bestE1rm = Math.max(...since.map((e) => e.bestE1rm))
    if (bestE1rm < prE1rm && since.length <= RETURN_WINDOW) {
      returning = { pct: Math.round((bestE1rm / prE1rm) * 100), sessions: since.length, prE1rm, prLoad, bestE1rm }
    }
  }
  return { sincePR, stagnant, comeback, returning }
}

/** Estagnado: 4+ sessões sem superar a melhor marca (depois de uma pausa, a melhor desde a volta). */
export function isStagnant(entries: Entry[], events: readonly TimelineEvent[] = []) {
  return progressState(entries, events).stagnant
}

export interface PrEvent {
  ts: number
  exerciseId: string
  name: string
  kind: CelebratedKind
  value: number
  /** Valor anterior (carga 0 = peso do corpo) */
  prev: number
  /** reps e 1RM: carga da série */
  load?: number
  family: RecordFamily
}

/**
 * Recordes batidos ao longo do tempo, um por treino (carga > reps > 1RM), para a Linha do tempo e os relatórios.
 * As regras estão em records.ts (o primeiro registro não conta, empate não conta, aquecimento fora).
 */
export function prEvents(sessions: Session[], exerciseId: string, name: string): PrEvent[] {
  const r = exerciseRecords(sessions, exerciseId)
  if (!r) return []
  return headlineEvents(r.events).map((e) => ({
    ts: e.ts, exerciseId, name, kind: e.kind as CelebratedKind, value: e.value, prev: e.prev, family: e.family,
    ...(e.load != null ? { load: e.load } : {}),
  }))
}

/**
 * Conselho curto para o próximo treino, além da sugestão de carga do motor.
 * No máximo uma mensagem: menos texto, mais claro.
 */
export function adviceFor(state: ProgressState): string | null {
  if (state.stagnant) {
    const since = state.comeback ? ' desde a volta' : ''
    return `Sem melhorar há ${state.sincePR} sessões${since}. Considere mudar a faixa de reps, trocar a variação ou fazer uma semana mais leve.`
  }
  if (state.returning) {
    return `Voltando de afastamento: seu melhor desde a volta é ${state.returning.pct}% do recorde. O recorde continua valendo.`
  }
  return null
}
