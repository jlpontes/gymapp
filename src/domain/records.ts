import type { ExerciseLog, LibraryExercise, Session } from '../types'
import { e1rm, finishedSessions, setReps } from '../lib/progress'
import { num } from '../lib/format'

/**
 * Recordes pessoais, calculados só do histórico (nada é guardado à parte, então nada sai do lugar).
 *
 * Regras (docs/DECISOES.md, padrão de 21/12/2026):
 * - só séries marcadas como feitas; aquecimento não conta;
 * - Myo-Reps: só a série de ativação; halter: a carga de 1 halter (como você anota);
 * - Cluster: reps = soma dos miniblocos (conta de sempre), mas reps e 1RM do Cluster só se comparam com Cluster;
 * - peso do corpo: sem 1RM; série sem carga anotada vale 0 kg (recorde de reps); com lastro, vale a carga;
 * - isometria: maior duração completada (a da ficha), só na tela do exercício;
 * - recorde só quando supera (empate não conta) e o primeiro treino nunca é recorde.
 * Acrescentar um treino nunca diminui um recorde (teste de propriedade em records.test.ts).
 */

export { e1rm }

/** Com ★ no resumo do treino e na tela do exercício: carga, reps e 1RM. Duração e volume só na tela do exercício. */
export type RecordKind = 'carga' | 'reps' | '1RM' | 'duracao'
export type CelebratedKind = Exclude<RecordKind, 'duracao'>
/** Cluster tem reps "inchadas" pelas micropausas: só se compara com Cluster. */
export type RecordFamily = 'normal' | 'cluster'

export interface RecordEvent {
  ts: number
  sessionId: string
  exerciseId: string
  kind: RecordKind
  /** carga e 1RM: kg; reps: repetições; duracao: segundos */
  value: number
  /** Valor anterior do mesmo tipo (carga 0 = peso do corpo) */
  prev: number
  /** reps e 1RM: carga da série (0 = peso do corpo) */
  load?: number
  /** carga e 1RM: reps da série */
  reps?: number
  /** reps: carga em que o valor anterior foi feito */
  prevLoad?: number
  family: RecordFamily
}

export interface BestAtLoad {
  load: number
  reps: number
  /** Primeira vez que fez essas reps com essa carga */
  ts: number
}

export interface ExerciseRecords {
  exerciseId: string
  /** Nome e tipo no último treino */
  name: string
  family: RecordFamily
  bodyweight: boolean
  isometric: boolean
  lastTs: number
  /** Maior carga (> 0) e mais reps numa série com ela */
  maxLoad?: { value: number; reps: number; ts: number }
  /** Melhor 1RM estimado por família (peso do corpo e isometria: nenhum) */
  bestE1rm: Partial<Record<RecordFamily, { value: number; load: number; reps: number; ts: number }>>
  /** Mais reps numa série, com qualquer carga */
  mostReps?: { reps: number; load: number; ts: number }
  /** Maior volume num treino (carga × reps de todas as séries; carga de 1 lado: use volumeOf para dobrar) */
  volume?: { value: number; ts: number }
  /** Isometria: maior duração completada (s) */
  longestHold?: { value: number; ts: number }
  /** Melhor série por carga, da maior para a menor carga */
  byLoad: Partial<Record<RecordFamily, BestAtLoad[]>>
  /** Recordes batidos, do mais antigo para o mais novo */
  events: RecordEvent[]
}

/** Um treino com este exercício (inclui aquecimento e exercícios sem carga), para o histórico. */
export interface ExerciseLogItem {
  ts: number
  sessionId: string
  log: ExerciseLog
  warmup: boolean
}

const round1 = (n: number) => Math.round(n * 10) / 10
const familyOf = (log: ExerciseLog): RecordFamily => (log.def.type === 'cluster' ? 'cluster' : 'normal')

interface WorkSet {
  load: number
  reps: number
  family: RecordFamily
}

/** O que um exercício teve num treino (séries de trabalho de todos os blocos que não são aquecimento). */
interface SessionGroup {
  last: ExerciseLog
  sets: WorkSet[]
  volume: number
  hold: number | null
}

interface Acc {
  rec: ExerciseRecords
  hasPrior: boolean
  /** Maior carga já feita (inclui 0 = peso do corpo) */
  maxAll: number
  holdPrior: number | null
  front: Record<RecordFamily, Map<number, BestAtLoad>>
}

/** Séries que contam para recorde, ou null se a série não conta. */
function workSets(log: ExerciseLog): WorkSet[] {
  const def = log.def
  if (def.type === 'isometric') return []
  const bodyweight = def.equipment === 'bodyweight'
  const family = familyOf(log)
  const out: WorkSet[] = []
  for (const x of def.type === 'myo' ? log.sets.slice(0, 1) : log.sets) {
    if (!x.done) continue
    const load = x.load ?? (bodyweight ? 0 : null)
    if (load == null || load < 0) continue
    const reps = setReps(x, def)
    if (reps <= 0) continue
    out.push({ load, reps, family })
  }
  return out
}

/** Volume do exercício no treino (mesma regra do volume do treino: Cluster conta os miniblocos marcados). */
export function logVolume(log: ExerciseLog): number {
  if (log.def.type === 'isometric') return 0
  let v = 0
  for (const x of log.sets) if ((x.done || log.def.type === 'cluster') && x.load) v += x.load * setReps(x, log.def)
  return v
}

/** Melhores reps já feitas com carga ≥ load (e a menor carga em que isso aconteceu). */
function bestAtOrAbove(front: Map<number, BestAtLoad>, load: number): { reps: number; load: number } | null {
  let best: { reps: number; load: number } | null = null
  for (const b of front.values()) {
    if (b.load < load) continue
    if (!best || b.reps > best.reps || (b.reps === best.reps && b.load < best.load)) best = { reps: b.reps, load: b.load }
  }
  return best
}

function newAcc(exerciseId: string, log: ExerciseLog, ts: number): Acc {
  return {
    rec: {
      exerciseId, name: log.def.name, family: familyOf(log), bodyweight: log.def.equipment === 'bodyweight',
      isometric: log.def.type === 'isometric', lastTs: ts, bestE1rm: {}, byLoad: {}, events: [],
    },
    hasPrior: false,
    maxAll: -Infinity,
    holdPrior: null,
    front: { normal: new Map(), cluster: new Map() },
  }
}

/** Compara o treino com tudo o que veio antes e atualiza os recordes. */
function applySession(acc: Acc, s: Session, g: SessionGroup) {
  const rec = acc.rec
  const ts = s.startedAt
  const base = { ts, sessionId: s.id, exerciseId: rec.exerciseId }
  rec.name = g.last.def.name
  rec.family = familyOf(g.last)
  rec.bodyweight = g.last.def.equipment === 'bodyweight'
  rec.isometric = g.last.def.type === 'isometric'
  rec.lastTs = ts

  if (g.sets.length) {
    const sessionMax = Math.max(...g.sets.map((x) => x.load))
    const repsAt = (load: number) => Math.max(...g.sets.filter((x) => x.load === load).map((x) => x.reps))

    // carga: maior que tudo antes (o primeiro treino não conta)
    if (acc.hasPrior && sessionMax > 0 && sessionMax > acc.maxAll)
      rec.events.push({ ...base, kind: 'carga', value: sessionMax, prev: Math.max(0, acc.maxAll), reps: repsAt(sessionMax), family: rec.family })

    // reps: nenhuma série anterior (da mesma família) teve carga ≥ e reps ≥; fica a de maior carga
    let cand: RecordEvent | null = null
    for (const x of g.sets) {
      const prev = bestAtOrAbove(acc.front[x.family], x.load)
      if (!prev || x.reps <= prev.reps) continue
      if (cand && (x.load < cand.load! || (x.load === cand.load && x.reps <= cand.value))) continue
      cand = { ...base, kind: 'reps', value: x.reps, prev: prev.reps, load: x.load, prevLoad: prev.load, family: x.family }
    }
    if (cand) rec.events.push(cand)

    // 1RM estimado, por família (peso do corpo não tem)
    if (!rec.bodyweight)
      for (const f of ['normal', 'cluster'] as const) {
        let top: { value: number; load: number; reps: number } | null = null
        for (const x of g.sets) {
          if (x.family !== f || x.load <= 0) continue
          const v = round1(e1rm(x.load, x.reps))
          if (!top || v > top.value) top = { value: v, load: x.load, reps: x.reps }
        }
        if (!top) continue
        const prior = rec.bestE1rm[f]
        if (prior && top.value > prior.value) rec.events.push({ ...base, kind: '1RM', value: top.value, prev: prior.value, load: top.load, reps: top.reps, family: f })
        if (!prior || top.value > prior.value) rec.bestE1rm[f] = { ...top, ts }
      }

    // valores atuais
    if (sessionMax > 0) {
      const r = repsAt(sessionMax)
      if (!rec.maxLoad || sessionMax > rec.maxLoad.value || (sessionMax === rec.maxLoad.value && r > rec.maxLoad.reps))
        rec.maxLoad = { value: sessionMax, reps: r, ts }
    }
    for (const x of g.sets) {
      if (!rec.mostReps || x.reps > rec.mostReps.reps) rec.mostReps = { reps: x.reps, load: x.load, ts }
      const f = acc.front[x.family]
      const cur = f.get(x.load)
      if (!cur || x.reps > cur.reps) f.set(x.load, { load: x.load, reps: x.reps, ts })
    }
    acc.maxAll = Math.max(acc.maxAll, sessionMax)
    acc.hasPrior = true
  }

  if (g.volume > 0 && (!rec.volume || g.volume > rec.volume.value)) rec.volume = { value: Math.round(g.volume), ts }

  if (g.hold != null) {
    if (acc.holdPrior != null && g.hold > acc.holdPrior)
      rec.events.push({ ...base, kind: 'duracao', value: g.hold, prev: acc.holdPrior, family: 'normal' })
    if (!rec.longestHold || g.hold > rec.longestHold.value) rec.longestHold = { value: g.hold, ts }
    acc.holdPrior = Math.max(acc.holdPrior ?? -Infinity, g.hold)
  }
}

interface Index {
  records: Map<string, ExerciseRecords>
  logs: Map<string, ExerciseLogItem[]>
}

/**
 * Uma passada só pelo histórico, guardada por lista de sessões (como o índice de signals.ts):
 * o estado vem do immer, então mudou um treino, a lista é outra e o índice é refeito.
 */
const cache = new WeakMap<Session[], Index>()

function recordsIndex(sessions: Session[]): Index {
  const hit = cache.get(sessions)
  if (hit) return hit
  const accs = new Map<string, Acc>()
  const logs = new Map<string, ExerciseLogItem[]>()
  for (const s of [...finishedSessions(sessions)].reverse()) {
    const groups = new Map<string, SessionGroup>()
    for (const b of s.blocks)
      for (const log of b.exercises) {
        if (!log.sets.some((x) => x.done)) continue
        const item = { ts: s.startedAt, sessionId: s.id, log, warmup: !!b.warmup }
        const list = logs.get(log.exerciseId)
        if (list) list.push(item)
        else logs.set(log.exerciseId, [item])
        if (b.warmup) continue
        let g = groups.get(log.exerciseId)
        if (!g) groups.set(log.exerciseId, (g = { last: log, sets: [], volume: 0, hold: null }))
        g.last = log
        g.sets.push(...workSets(log))
        g.volume += logVolume(log)
        if (log.def.type === 'isometric' && log.sets.some((x) => x.done)) g.hold = Math.max(g.hold ?? 0, log.def.duration)
      }
    for (const [id, g] of groups) {
      if (!g.sets.length && g.hold == null && g.volume <= 0) continue
      let acc = accs.get(id)
      if (!acc) accs.set(id, (acc = newAcc(id, g.last, s.startedAt)))
      applySession(acc, s, g)
    }
  }
  const records = new Map<string, ExerciseRecords>()
  for (const [id, acc] of accs) {
    for (const f of ['normal', 'cluster'] as const)
      if (acc.front[f].size) acc.rec.byLoad[f] = [...acc.front[f].values()].sort((a, b) => b.load - a.load)
    records.set(id, Object.freeze(acc.rec))
  }
  const index = { records, logs }
  cache.set(sessions, index)
  return index
}

/** Recordes de um exercício (null = nenhuma série que conte). Não altere o objeto devolvido. */
export function exerciseRecords(sessions: Session[], exerciseId: string): ExerciseRecords | null {
  return recordsIndex(sessions).records.get(exerciseId) ?? null
}

const NO_LOGS: readonly ExerciseLogItem[] = Object.freeze([])

/** Todos os treinos com pelo menos uma série feita deste exercício, do mais antigo ao mais novo. */
export function exerciseLogs(sessions: Session[], exerciseId: string): readonly ExerciseLogItem[] {
  return recordsIndex(sessions).logs.get(exerciseId) ?? NO_LOGS
}

export const isCelebrated = (kind: RecordKind): kind is CelebratedKind => kind !== 'duracao'
const PRIORITY: Record<CelebratedKind, number> = { carga: 0, reps: 1, '1RM': 2 }

/** Um recorde por treino (o mais importante: carga > reps > 1RM). Duração não entra. */
export function headlineEvents(events: readonly RecordEvent[]): RecordEvent[] {
  const bySession = new Map<string, RecordEvent>()
  for (const e of events) {
    if (!isCelebrated(e.kind)) continue
    const cur = bySession.get(e.sessionId)
    if (!cur || PRIORITY[e.kind] < PRIORITY[cur.kind as CelebratedKind]) bySession.set(e.sessionId, e)
  }
  return [...bySession.values()].sort((a, b) => a.ts - b.ts)
}

/** O recorde que o exercício bateu neste treino (para o resumo do fim do treino). */
export function sessionRecord(sessions: Session[], sessionId: string, exerciseId: string): RecordEvent | undefined {
  const r = exerciseRecords(sessions, exerciseId)
  return r ? headlineEvents(r.events.filter((e) => e.sessionId === sessionId))[0] : undefined
}

/** Volume do exercício na convenção do app: carga de um lado (halter) conta em dobro. */
export const volumeOf = (value: number, perSide: boolean) => (perSide ? value * 2 : value)

const kgText = (n: number, spoken?: boolean) => (spoken ? `${num(n)} quilos` : `${num(n)} kg`)
const prevLoadText = (n: number, spoken?: boolean) => (n <= 0 ? 'peso do corpo' : spoken ? `${num(n)}` : kgText(n))

/**
 * "Recorde de carga: 26 kg (antes 24 kg)". Com spoken, o texto para o VoiceOver
 * ("Recorde de carga: 26 quilos, antes 24").
 */
export function recordText(e: RecordEvent, opts: { spoken?: boolean } = {}): string {
  const sp = opts.spoken
  const was = (t: string) => (sp ? `, antes ${t}` : ` (antes ${t})`)
  switch (e.kind) {
    case 'carga':
      return `Recorde de carga: ${kgText(e.value, sp)}${was(prevLoadText(e.prev, sp))}`
    case 'reps': {
      const load = e.load ?? 0
      if (load <= 0) return `Recorde de reps: ${e.value} ${sp ? 'repetições' : 'reps'}${was(String(e.prev))}`
      const other = e.prevLoad != null && e.prevLoad !== load
      if (sp) return `Recorde de reps: ${e.value} repetições com ${kgText(load, true)}${was(`${e.prev}${other ? ` com ${num(e.prevLoad!)}` : ''}`)}`
      return `Recorde de reps: ${kgText(load)} × ${e.value}${was(`× ${e.prev}${other ? ` com ${kgText(e.prevLoad!)}` : ''}`)}`
    }
    case '1RM': {
      const name = `${sp ? 'Recorde de 1RM estimado' : 'Recorde de 1RM est.'}${e.family === 'cluster' ? ' no Cluster' : ''}`
      return `${name}: ${kgText(e.value, sp)}${was(sp ? num(e.prev) : kgText(e.prev))}`
    }
    case 'duracao':
      return `Maior duração: ${e.value} ${sp ? 'segundos' : 's'}${was(sp ? String(e.prev) : `${e.prev} s`)}`
  }
}

/** Curto, para a Linha do tempo e os relatórios: "carga 26 kg", "reps 26 kg × 8", "1RM est. 33 kg". */
export function recordShort(e: Pick<RecordEvent, 'kind' | 'value' | 'load' | 'family'>): string {
  switch (e.kind) {
    case 'carga':
      return `carga ${kgText(e.value)}`
    case 'reps':
      return (e.load ?? 0) > 0 ? `reps ${kgText(e.load!)} × ${e.value}` : `${e.value} reps`
    case '1RM':
      return `1RM est. ${kgText(e.value)}${e.family === 'cluster' ? ' (Cluster)' : ''}`
    case 'duracao':
      return `duração ${e.value} s`
  }
}

/** Uma linha do histórico de recordes: "Carga 24 → 26 kg", "Reps com 26 kg: 7 → 8". */
export function recordChange(e: RecordEvent): string {
  switch (e.kind) {
    case 'carga':
      return `Carga ${e.prev <= 0 ? 'peso do corpo' : num(e.prev)} → ${kgText(e.value)}`
    case 'reps':
      return (e.load ?? 0) > 0 ? `Reps com ${kgText(e.load!)}: ${e.prev} → ${e.value}` : `Reps: ${e.prev} → ${e.value}`
    case '1RM':
      return `1RM est. ${num(e.prev)} → ${kgText(e.value)}${e.family === 'cluster' ? ' (Cluster)' : ''}`
    case 'duracao':
      return `Duração ${e.prev} → ${e.value} s`
  }
}

/** Séries feitas de um treino em texto: "24 kg × 8, 7", "24×8, 22×9", "8, 7 reps", "40 s × 2". */
export function logSetsText(log: ExerciseLog): string {
  const done = log.sets.filter((x) => x.done)
  if (log.def.type === 'isometric') return `${log.def.duration} s × ${done.length}`
  const sets = done.map((x) => ({ load: x.load ?? 0, reps: setReps(x, log.def) }))
  const loads = new Set(sets.map((x) => x.load))
  if (loads.size === 1 && sets[0].load <= 0) return `${sets.map((x) => x.reps).join(', ')} reps`
  if (loads.size === 1) return `${kgText(sets[0].load)} × ${sets.map((x) => x.reps).join(', ')}`
  return sets.map((x) => `${x.load > 0 ? num(x.load) : 'PC'}×${x.reps}`).join(', ')
}

/** Selo "novo" na lista de recordes. */
export const RECORD_NEW_DAYS = 30
const DAY = 86_400_000

export interface RecordsListItem {
  id: string
  name: string
  archived: boolean
  perSide: boolean
  records: ExerciseRecords
  maxLoad?: ExerciseRecords['maxLoad']
  /** 1RM da família do último treino */
  bestE1rm?: { value: number; ts: number }
  /** Último recorde com ★ (carga, reps ou 1RM) */
  last?: RecordEvent
  isNew: boolean
}

/** Lista de recordes: um item por exercício com treino, o recorde mais recente primeiro, arquivados no fim. */
export function recordsList(sessions: Session[], library: readonly LibraryExercise[], now: number): RecordsListItem[] {
  const out: RecordsListItem[] = []
  for (const ex of library) {
    const r = exerciseRecords(sessions, ex.id)
    if (!r || (!r.maxLoad && !r.mostReps && !r.longestHold)) continue
    const last = headlineEvents(r.events).at(-1)
    out.push({
      id: ex.id, name: ex.name, archived: !!ex.archived, perSide: ex.perSide, records: r,
      maxLoad: r.maxLoad, bestE1rm: r.bestE1rm[r.family], last,
      isNew: !!last && now - last.ts <= RECORD_NEW_DAYS * DAY,
    })
  }
  const key = (i: RecordsListItem) => i.last?.ts ?? 0
  return out.sort((a, b) => Number(a.archived) - Number(b.archived) || key(b) - key(a) || b.records.lastTs - a.records.lastTs)
}
