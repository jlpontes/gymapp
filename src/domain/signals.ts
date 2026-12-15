import type { ExerciseLog, Session } from '../types'
import { e1rm, finishedSessions, metGoal, setReps } from '../lib/progress'
import { num } from '../lib/format'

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
        if (!e) continue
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

export function isStagnant(entries: Entry[]) {
  return entries.length > STAGNATION_SESSIONS && sessionsSincePR(entries) >= STAGNATION_SESSIONS
}

export interface PrEvent {
  ts: number
  exerciseId: string
  name: string
  kind: 'carga' | '1RM'
  value: number
}

/** Recordes batidos ao longo do tempo (o primeiro registro não conta como recorde). */
export function prEvents(sessions: Session[], exerciseId: string, name: string): PrEvent[] {
  const out: PrEvent[] = []
  let load = -1
  let rm = -1
  entriesFor(sessions, exerciseId).forEach((e, i) => {
    if (i > 0 && e.maxLoad > load) out.push({ ts: e.ts, exerciseId, name, kind: 'carga', value: e.maxLoad })
    else if (i > 0 && e.bestE1rm > rm) out.push({ ts: e.ts, exerciseId, name, kind: '1RM', value: e.bestE1rm })
    load = Math.max(load, e.maxLoad)
    rm = Math.max(rm, e.bestE1rm)
  })
  return out
}

/** Recomendações em texto. Nunca alteram nada sozinhas. */
export function recommendations(entries: Entry[], increment: number): string[] {
  const out: string[] = []
  const n = entries.length
  if (n === 0) return out
  const last = entries[n - 1]
  if (n >= 2 && metGoal(last.log) && metGoal(entries[n - 2].log) && increment > 0) {
    out.push(`Bateu a meta 2 vezes seguidas com ${num(last.maxLoad)} kg. Considere subir para ${num(last.maxLoad + increment)} kg.`)
  }
  if (isStagnant(entries)) {
    out.push(
      `Sem novo recorde há ${sessionsSincePR(entries)} sessões. Considere mudar a faixa de reps, trocar a variação ou fazer uma semana mais leve.`,
    )
  }
  if (n >= 2 && compare(last, entries[n - 2]).signal === 'reps_up') {
    out.push('Reps subiram com a mesma carga: isso também é progresso.')
  }
  return out
}
