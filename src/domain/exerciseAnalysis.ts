import type { AppState, Exercise, Session, TimelineEvent } from '../types'
import { e1rm } from '../lib/progress'
import { num, prescription } from '../lib/format'
import { comebacks, entriesFor, progressState, type Entry, type ProgressState } from './signals'
import { exerciseLogs, exerciseRecords, logVolume, volumeOf, type ExerciseLogItem } from './records'
import { effortSummary, rirLabel, type EffortSummary } from './effort'
import { MUSCLE_LABEL } from './muscles'

/*
 * Análise de um exercício ao longo do tempo: "como está", tendência do 1RM estimado e do volume, alvo para sair
 * do estagnado, sinais de fadiga e consistência. Só explica: nenhuma regra nova de progressão.
 * - 1RM estimado: `bestE1rm` do índice de signals.ts (Epley de lib/progress.ts); volume: `logVolume`/`volumeOf` de records.ts.
 * - Estagnado e "voltando": `progressState` (signals.ts), sem mudar a regra.
 * - O alvo é a meta da ficha (lib/progress.ts `metGoal`, a mesma que faz o motor de suggest.ts sugerir +incremento).
 * Regras e porquês em docs/ANALISE-EXERCICIO.md.
 */

const DAY = 86_400_000

/** Tendência: últimas sessões consideradas, mínimo de sessões e de dias cobertos. */
export const TREND_WINDOW = 8
export const TREND_MIN_SESSIONS = 4
export const TREND_MIN_DAYS = 21
/** Abaixo de ±1% por mês é "estável": o 1RM varia alguns % de um dia para o outro. */
export const TREND_FLAT_PCT = 1
/** Fadiga: queda de reps da 1ª para a última série (fração) e RIR máximo para contar como "no limite". */
export const FATIGUE_DROP = 0.25
export const FATIGUE_FLOOR = 0.2
export const FATIGUE_ABOVE_NORMAL = 0.1
export const FATIGUE_MAX_RIR = 1
export const FATIGUE_RUN = 3

const round1 = (n: number) => Math.round(n * 10) / 10
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(Math.abs(n))}` : '0')
const ddmm = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const ddmmyyyy = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Inclinação de Theil–Sen: mediana das inclinações entre todos os pares (resiste a uma sessão ruim isolada). */
export function theilSen(xs: number[], ys: number[]): number {
  const slopes: number[] = []
  for (let i = 0; i < xs.length; i++)
    for (let j = i + 1; j < xs.length; j++) if (xs[j] !== xs[i]) slopes.push((ys[j] - ys[i]) / (xs[j] - xs[i]))
  return slopes.length ? median(slopes) : 0
}

export interface Trend {
  /** Variação por mês (30 dias), em % da mediana do período */
  pctPerMonth: number
  direction: 'up' | 'flat' | 'down'
  sessions: number
  days: number
  /** Primeira e última sessão da janela */
  from: number
  to: number
  /** Valor da primeira e da última sessão */
  first: number
  last: number
}

function trendOf(points: { ts: number; v: number }[]): Trend | null {
  const win = points.slice(-TREND_WINDOW)
  if (win.length < TREND_MIN_SESSIONS) return null
  const from = win[0].ts
  const to = win[win.length - 1].ts
  const days = Math.round((to - from) / DAY)
  if (days < TREND_MIN_DAYS) return null
  const mid = median(win.map((p) => p.v))
  if (mid <= 0) return null
  const slope = theilSen(win.map((p) => (p.ts - from) / DAY), win.map((p) => p.v))
  const pct = round1(((slope * 30) / mid) * 100) || 0
  const direction = pct >= TREND_FLAT_PCT ? 'up' : pct <= -TREND_FLAT_PCT ? 'down' : 'flat'
  return { pctPerMonth: pct, direction, sessions: win.length, days, from, to, first: win[0].v, last: win[win.length - 1].v }
}

/** Registros desde a última volta de pausa ou lesão (mesma regra de "estagnado"). */
function sinceComeback(entries: readonly Entry[], events: readonly TimelineEvent[]): { since: readonly Entry[]; from: number | null } {
  const list = comebacks(entries, events)
  const back = list[list.length - 1]
  return back ? { since: entries.slice(back.index), from: back.ts } : { since: entries, from: null }
}

/** Um ponto por treino (se o exercício apareceu duas vezes no treino, vale o maior). */
function perSession<T>(items: readonly T[], key: (t: T) => string, ts: (t: T) => number, v: (t: T) => number, add = false) {
  const map = new Map<string, { ts: number; v: number }>()
  for (const it of items) {
    const k = key(it)
    const cur = map.get(k)
    if (!cur) map.set(k, { ts: ts(it), v: v(it) })
    else cur.v = add ? cur.v + v(it) : Math.max(cur.v, v(it))
  }
  return [...map.values()].sort((a, b) => a.ts - b.ts)
}

/** Tendência do 1RM estimado (melhor série de cada treino), nas últimas 8 sessões desde a última volta. */
export function strengthTrend(entries: readonly Entry[], events: readonly TimelineEvent[] = []): Trend | null {
  const { since } = sinceComeback(entries, events)
  return trendOf(perSession(since, (e) => e.sessionId, (e) => e.ts, (e) => e.bestE1rm))
}

/** Tendência do volume do exercício por treino (carga × reps; halter conta em dobro), desde a última volta. */
export function volumeTrend(logs: readonly ExerciseLogItem[], entries: readonly Entry[], events: readonly TimelineEvent[], perSide: boolean): Trend | null {
  const { from } = sinceComeback(entries, events)
  const items = logs.filter((it) => !it.warmup && (from == null || it.ts >= from))
  const pts = perSession(items, (it) => it.sessionId, (it) => it.ts, (it) => volumeOf(logVolume(it.log), perSide), true).filter((p) => p.v > 0)
  return trendOf(pts)
}

/** Volume do exercício em cada treino (sem aquecimento; halter em dobro), os `n` mais recentes, do mais antigo ao mais novo. */
export function volumeSeries(logs: readonly ExerciseLogItem[], perSide: boolean, n = 12): { ts: number; v: number }[] {
  const items = logs.filter((it) => !it.warmup)
  return perSession(items, (it) => it.sessionId, (it) => it.ts, (it) => volumeOf(logVolume(it.log), perSide), true).filter((p) => p.v > 0).slice(-n)
}

/** A meta da ficha com uma carga, em palavras ("3×10 com 50 kg"). É a meta de lib/progress.ts (`metGoal`). */
export function goalAt(def: Exercise, load: number): string | null {
  if (def.type === 'isometric') return null
  const at = load > 0 ? ` com ${num(load)} kg` : ' com o peso do corpo'
  switch (def.type) {
    case 'cluster':
      return `${def.sets}× (${def.miniBlocks.join('+')})${at} e RIR ≥ ${def.minRir}`
    case 'myo':
      return `${def.repMax} + ${def.miniSets}×${def.miniReps}${at}`
    default:
      return `${def.sets}×${def.repMax}${at}`
  }
}

export interface StagnationTarget {
  load: number
  /** A meta da ficha nessa carga */
  goal: string
  /** Melhor 1RM estimado desde a volta (o que precisa ser superado) */
  best: number
  /** A menor série nessa carga que supera a melhor marca (null se passaria de 30 reps) */
  beat: { load: number; reps: number } | null
  text: string
}

/**
 * O que tira o exercício do estagnado, pelas regras de hoje (nada novo):
 * a meta da ficha na carga atual (batendo a meta, o motor sugere +incremento) e a menor série nessa carga
 * que supera a melhor marca desde a volta (o que zera "sessões sem melhorar"). Só quando estagnado.
 */
export function stagnationTarget(def: Exercise, entries: readonly Entry[], events: readonly TimelineEvent[], load: number): StagnationTarget | null {
  if (!progressState(entries, events).stagnant) return null
  const goal = goalAt(def, load)
  if (!goal) return null
  const { since } = sinceComeback(entries, events)
  const best = Math.max(...since.map((e) => e.bestE1rm))
  let beat: StagnationTarget['beat'] = null
  if (load > 0)
    for (let r = 1; r <= 30; r++)
      if (round1(e1rm(load, r)) > best) {
        beat = { load, reps: r }
        break
      }
  const up = def.increment > 0 ? `; aí o app sugere +${num(def.increment)} kg` : ''
  const what = def.type === 'myo' ? 'Uma ativação' : def.type === 'cluster' ? 'Uma série (miniblocos somados)' : 'Uma série'
  const tail = beat ? ` ${what} de ${num(load)} kg × ${beat.reps} já supera a sua melhor marca (1RM est. ${num(best)} kg).` : ''
  return { load, goal, best, beat, text: `Para sair: ${goal} (a meta da ficha${up}).${tail}` }
}

export interface FatigueSignal {
  /** within: reps caíram dentro do último treino; across: caíram de um treino para o outro na mesma carga */
  kind: 'within' | 'across'
  rir: number
  first?: number
  last?: number
  dropPct?: number
  /** Queda típica das sessões anteriores (%), quando houver */
  normalPct?: number
  text: string
}

/** Queda de reps da 1ª para a última série, só com a mesma carga em todas (Myo e isometria: não se aplica). */
function repDrop(e: Entry): { first: number; last: number; drop: number } | null {
  if (e.log.def.type === 'myo' || e.log.def.type === 'isometric') return null
  const sets = e.sets
  if (sets.length < 2 || sets.some((s) => s.load !== sets[0].load)) return null
  const first = sets[0].reps
  const last = sets[sets.length - 1].reps
  if (first <= 0) return null
  return { first, last, drop: (first - last) / first }
}

/**
 * Sinal de fadiga: reps caindo com RIR baixo (0 ou 1) no último treino.
 * - dentro do treino: queda ≥ 25% da 1ª para a última série (ou, com 3+ treinos anteriores, ≥ 10 pontos acima do seu normal e ≥ 20%);
 * - entre treinos: na mesma carga, o total de reps caiu 3 treinos seguidos.
 * É informação: não muda a sugestão de carga.
 */
export function fatigueSignal(entries: readonly Entry[]): FatigueSignal | null {
  const last = entries[entries.length - 1]
  const rir = last?.log.rir
  if (!last || rir == null || rir > FATIGUE_MAX_RIR) return null

  const d = repDrop(last)
  if (d && d.last < d.first) {
    const prev = entries.slice(-7, -1).map(repDrop).filter((x): x is NonNullable<typeof x> => x != null).map((x) => x.drop)
    const normal = prev.length >= 3 ? median(prev) : null
    const threshold = normal == null ? FATIGUE_DROP : Math.max(FATIGUE_FLOOR, normal + FATIGUE_ABOVE_NORMAL)
    if (d.drop >= threshold - 1e-9) {
      const pct = Math.round(d.drop * 100)
      const normalPct = normal == null ? undefined : Math.round(normal * 100)
      const usual = normalPct != null ? ` O seu normal é −${normalPct}%.` : ''
      return {
        kind: 'within', rir, first: d.first, last: d.last, dropPct: pct, normalPct,
        text: `No último treino as reps caíram de ${d.first} para ${d.last} (−${pct}%) da 1ª para a última série, com RIR ${rirLabel(rir)}.${usual}`,
      }
    }
  }

  const run = entries.slice(-FATIGUE_RUN)
  if (
    run.length === FATIGUE_RUN &&
    run.every((e) => e.maxLoad === last.maxLoad) &&
    run.every((e, i) => i === 0 || (e.repsAtMax < run[i - 1].repsAtMax && e.ts - run[i - 1].ts < 14 * DAY))
  ) {
    return {
      kind: 'across', rir,
      text: `Com ${num(last.maxLoad)} kg, o total de reps caiu em ${FATIGUE_RUN} treinos seguidos (${run.map((e) => e.repsAtMax).join(' → ')}), com RIR ${rirLabel(rir)} no último.`,
    }
  }
  return null
}

export interface ExerciseConsistency {
  /** Treinos com o exercício (sem aquecimento), em todo o histórico */
  sessions: number
  /** Treinos com o exercício nas últimas 4 semanas */
  last4Weeks: number
  /** Média por semana nas últimas 4 semanas */
  perWeek: number
  /** Intervalo típico entre treinos do exercício (mediana dos últimos 8 intervalos), em dias */
  medianGapDays: number | null
  /** Séries feitas e previstas nos últimos (até) 6 treinos */
  setsDone: number
  setsPlanned: number
  recentSessions: number
  /** O exercício só aparece no aquecimento (ex.: Wall Sit): então o aquecimento conta para a frequência */
  warmupOnly: boolean
}

/**
 * Frequência do exercício e séries feitas × previstas. Vale também para isometria e peso do corpo.
 * Aquecimento não conta, a não ser que o exercício só apareça no aquecimento.
 */
export function exerciseConsistency(logs: readonly ExerciseLogItem[], now: number): ExerciseConsistency | null {
  const past = logs.filter((it) => it.ts <= now)
  const work = past.filter((it) => !it.warmup)
  const warmupOnly = !work.length && past.length > 0
  const items = warmupOnly ? past : work
  const bySession = new Map<string, ExerciseLogItem[]>()
  for (const it of items) bySession.set(it.sessionId, [...(bySession.get(it.sessionId) ?? []), it])
  const groups = [...bySession.values()].sort((a, b) => a[0].ts - b[0].ts)
  if (!groups.length) return null
  const last4Weeks = groups.filter((g) => g[0].ts > now - 28 * DAY).length
  const ts = groups.map((g) => g[0].ts).slice(-9)
  const gaps = ts.slice(1).map((t, i) => Math.round((t - ts[i]) / DAY))
  const recent = groups.slice(-6)
  let setsDone = 0
  let setsPlanned = 0
  for (const g of recent)
    for (const it of g) {
      const def = it.log.def
      setsDone += it.log.sets.filter((s) => s.done).length
      setsPlanned += def.type === 'myo' ? 1 + def.miniSets : def.sets
    }
  return {
    sessions: groups.length, last4Weeks, perWeek: round1(last4Weeks / 4),
    medianGapDays: gaps.length ? Math.round(median(gaps)) : null,
    setsDone, setsPlanned, recentSessions: recent.length, warmupOnly,
  }
}

export type StatusKind = 'subindo' | 'estavel' | 'caindo' | 'estagnado' | 'voltando' | 'poucos-dados' | 'sem-carga'

export const STATUS_LABEL: Record<StatusKind, string> = {
  subindo: 'Subindo',
  estavel: 'Estável',
  caindo: 'Caindo',
  estagnado: 'Estagnado',
  voltando: 'Voltando',
  'poucos-dados': 'Poucos dados',
  'sem-carga': 'Sem carga',
}

export interface ExerciseStatus {
  kind: StatusKind
  /** Uma frase */
  text: string
}

export interface ExerciseAnalysis {
  status: ExerciseStatus
  progress: ProgressState
  strength: Trend | null
  volume: Trend | null
  target: StagnationTarget | null
  fatigue: FatigueSignal | null
  consistency: ExerciseConsistency | null
  effort: EffortSummary | null
}

export interface AnalysisInput {
  sessions: Session[]
  events: TimelineEvent[]
  exerciseId: string
  /** Prescrição atual (da ficha); sem ela, vale a do último treino */
  def?: Exercise
  /** Carga anotada de um lado só (halter): o volume conta em dobro */
  perSide: boolean
  now: number
  /** Carga sugerida pelo motor (suggest.ts) para o próximo treino; sem ela, a maior carga do último treino */
  suggestedLoad?: number | null
}

function statusOf(a: Omit<ExerciseAnalysis, 'status'>, entries: readonly Entry[], def: Exercise | undefined): ExerciseStatus {
  const c = a.consistency
  const noLoad = def?.type === 'isometric' || (!entries.length && !!c)
  if (noLoad) {
    const recent = c ? `${plural(c.last4Weeks, 'treino', 'treinos')} nas últimas 4 semanas${c.warmupOnly ? ' (no aquecimento)' : ''}` : 'sem treinos recentes'
    if (def?.type === 'isometric') return { kind: 'sem-carga', text: `Isometria progride por tempo: ${recent}, ${def.duration} s × ${def.sets} séries.` }
    return { kind: 'sem-carga', text: `Peso do corpo progride por reps: ${recent}.` }
  }
  const p = a.progress
  if (p.returning)
    return { kind: 'voltando', text: `Voltando de afastamento: já recuperou ${p.returning.pct}% do recorde em ${plural(p.returning.sessions, 'treino', 'treinos')}.` }
  if (p.stagnant) return { kind: 'estagnado', text: `${p.sincePR} treinos sem superar a sua melhor marca${p.comeback ? ' desde a volta' : ''}.` }
  const t = a.strength
  if (!t) {
    const since = p.comeback ? entries.length - p.comeback.index : entries.length
    const need = TREND_MIN_SESSIONS - since
    return {
      kind: 'poucos-dados',
      text: need > 0 ? `Com mais ${plural(need, 'treino', 'treinos')} o app mostra a sua tendência.` : 'A tendência aparece quando os treinos cobrirem 3 semanas.',
    }
  }
  const last = `nas últimas ${t.sessions} sessões`
  if (t.direction === 'up') return { kind: 'subindo', text: `Força ${signed(t.pctPerMonth)}% por mês ${last}.` }
  if (t.direction === 'down') return { kind: 'caindo', text: `Força ${signed(t.pctPerMonth)}% por mês ${last}.` }
  return { kind: 'estavel', text: `Força estável ${last} (entre −1% e +1% por mês).` }
}

/** Tudo o que a tela do exercício (e o Coach) precisam, numa conta só. */
export function analyzeExercise(input: AnalysisInput): ExerciseAnalysis {
  const { sessions, events, exerciseId, perSide, now } = input
  const entries = entriesFor(sessions, exerciseId)
  const logs = exerciseLogs(sessions, exerciseId)
  const last = entries[entries.length - 1]
  const def = input.def ?? logs[logs.length - 1]?.log.def
  const progress = progressState(entries, events)
  const load = input.suggestedLoad ?? last?.maxLoad ?? 0
  const rest = {
    progress,
    strength: strengthTrend(entries, events),
    volume: volumeTrend(logs, entries, events, perSide),
    target: def && last ? stagnationTarget(def, entries, events, load) : null,
    fatigue: fatigueSignal(entries),
    consistency: exerciseConsistency(logs, now),
    effort: effortSummary(logs),
  }
  return { status: statusOf(rest, entries, def), ...rest }
}

// ---------------------------------------------------------------------------------------------
// Fatos para o Coach (análise tipo "exercicio", gymcoach/docs/CONTRATO-TIPOS.md).
// A frente do Coach monta o pedido (linha 1, pausa/lesão, linha `permitido` e histórico); aqui ficam os fatos do exercício.

export type FactsState = Pick<AppState, 'sessions' | 'library' | 'events' | 'workouts'>

export type FactMethod = 'tradicional' | 'cluster' | 'myo-reps' | 'isometria'
const METHOD: Record<Exercise['type'], FactMethod> = { traditional: 'tradicional', cluster: 'cluster', myo: 'myo-reps', isometric: 'isometria' }

export interface E1rmAt {
  value: number
  ts: number
  /** Semanas antes do último treino (arredondado) */
  weeksBefore: number
}

export interface ExerciseFacts {
  exerciseId: string
  name: string
  /** "3× 6-8" (prescrição atual) */
  prescription: string
  method: FactMethod
  muscle?: string
  workout?: string
  superset?: { tag: string; with: string }
  /** Treinos com o exercício (sem aquecimento) e o primeiro deles */
  sessions: number
  firstTs: number
  /** Quantos vão no histórico do pedido (até 12) */
  historyCount: number
  record?: { load: number; reps: number; ts: number }
  /** 1RM estimado do último treino e o mais perto de 4 e de 12 semanas antes */
  e1rm?: { last: E1rmAt; weeks4?: E1rmAt; weeks12?: E1rmAt }
  sincePR: number
  stagnant: boolean
  /** Exercício com carga (tem 1RM e "sessões sem superar") */
  loaded: boolean
  /** Carga anotada de um lado só (halter): o volume conta em dobro */
  perSide: boolean
  analysis: ExerciseAnalysis
}

export const FACTS_HISTORY = 12

/** Fatos calculados de um exercício (só leitura). null = nenhum treino com ele. */
export function exerciseFacts(state: FactsState, exerciseId: string, now: number): ExerciseFacts | null {
  const logs = exerciseLogs(state.sessions, exerciseId).filter((it) => !it.warmup)
  if (!logs.length) return null
  const info = state.library.find((l) => l.id === exerciseId)
  let def: Exercise | undefined
  let workout: string | undefined
  let superset: ExerciseFacts['superset']
  for (const w of state.workouts)
    for (const b of w.blocks) {
      const i = b.exercises.findIndex((e) => e.id === exerciseId)
      if (i < 0 || def) continue
      def = b.exercises[i]
      workout = w.name
      if (b.exercises.length > 1) superset = { tag: String.fromCharCode(65 + i), with: b.exercises.filter((_, j) => j !== i).map((e) => e.name).join(' e ') }
    }
  def ??= logs[logs.length - 1].log.def

  const analysis = analyzeExercise({ sessions: state.sessions, events: state.events, exerciseId, def, perSide: !!info?.perSide, now })
  const entries = entriesFor(state.sessions, exerciseId)
  const sessionIds = new Set(logs.map((it) => it.sessionId))
  const rec = exerciseRecords(state.sessions, exerciseId)

  let e1rmFacts: ExerciseFacts['e1rm']
  const pts = perSession(entries, (e) => e.sessionId, (e) => e.ts, (e) => e.bestE1rm)
  const lastPt = pts[pts.length - 1]
  if (lastPt) {
    const at = (p: { ts: number; v: number }): E1rmAt => ({ value: p.v, ts: p.ts, weeksBefore: Math.round((lastPt.ts - p.ts) / (7 * DAY)) })
    const nearest = (weeks: number) => {
      const before = pts.slice(0, -1)
      if (!before.length) return undefined
      const target = lastPt.ts - weeks * 7 * DAY
      return before.reduce((a, b) => (Math.abs(b.ts - target) < Math.abs(a.ts - target) ? b : a))
    }
    const w4 = nearest(4)
    const w12 = nearest(12)
    e1rmFacts = { last: at(lastPt), ...(w4 ? { weeks4: at(w4) } : {}), ...(w12 && w12 !== w4 ? { weeks12: at(w12) } : {}) }
  }

  return {
    exerciseId,
    name: def.name,
    prescription: prescription(def),
    method: METHOD[def.type],
    ...(info ? { muscle: MUSCLE_LABEL[info.muscle] } : {}),
    ...(workout ? { workout } : {}),
    ...(superset ? { superset } : {}),
    sessions: sessionIds.size,
    firstTs: logs[0].ts,
    historyCount: Math.min(FACTS_HISTORY, sessionIds.size),
    ...(rec?.maxLoad ? { record: { load: rec.maxLoad.value, reps: rec.maxLoad.reps, ts: rec.maxLoad.ts } } : {}),
    ...(e1rmFacts && !rec?.bodyweight ? { e1rm: e1rmFacts } : {}),
    sincePR: analysis.progress.sincePR,
    stagnant: analysis.progress.stagnant,
    loaded: entries.length > 0,
    perSide: !!info?.perSide,
    analysis,
  }
}

/** As linhas "- ..." dos fatos do exercício, no formato do contrato (as obrigatórias primeiro, depois as da análise). */
export function exerciseFactLines(f: ExerciseFacts): string[] {
  const head = [`${f.name} (${f.prescription})`, `método: ${f.method}`]
  if (f.muscle) head.push(`músculo: ${f.muscle}`)
  if (f.workout) head.push(`ficha: ${f.workout}`)
  if (f.superset) head.push(`[Supersérie ${f.superset.tag}] com ${f.superset.with}`)
  const lines = [`- Exercício: ${head.join(' · ')}.`, `- Registros: ${plural(f.sessions, 'sessão', 'sessões')} desde ${ddmmyyyy(f.firstTs)}; abaixo, as últimas ${f.historyCount}.`]
  if (f.record) lines.push(`- Recorde: ${num(f.record.load)} kg × ${f.record.reps} em ${ddmm(f.record.ts)} (recorde nunca muda).`)
  if (f.e1rm) {
    const parts = [`${num(f.e1rm.last.value)} kg em ${ddmm(f.e1rm.last.ts)} (último treino)`]
    for (const p of [f.e1rm.weeks4, f.e1rm.weeks12]) if (p) parts.push(`${num(p.value)} kg em ${ddmm(p.ts)} (${plural(p.weeksBefore, 'semana', 'semanas')} antes)`)
    lines.push(`- 1RM estimado (Epley, melhor série da sessão): ${parts.join('; ')}.`)
  }
  if (!f.loaded) lines.push('- Sessões sem superar a melhor marca: não se aplica (sem carga).')
  else if (f.sincePR === 0 && f.sessions > 1) lines.push('- Sessões sem superar a melhor marca: 0 (superou no último treino).')
  else lines.push(`- Sessões sem superar a melhor marca: ${f.sincePR}${f.stagnant ? ' (estagnado)' : ''}.`)

  const a = f.analysis
  const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)
  lines.push(`- Como está (análise do app): ${STATUS_LABEL[a.status.kind].toLowerCase()}; ${lower(a.status.text)}`)
  if (a.volume) lines.push(`- Volume do exercício por treino: ${signed(a.volume.pctPerMonth)}% por mês nas últimas ${a.volume.sessions} sessões${f.perSide ? ' (halter conta em dobro)' : ''}.`)
  if (a.target) {
    const beat = a.target.beat ? `; ${num(a.target.beat.load)} kg × ${a.target.beat.reps} já supera a melhor marca (1RM est. ${num(a.target.best)} kg)` : ''
    lines.push(`- Alvo para sair do estagnado: ${a.target.goal} (meta da ficha)${beat}.`)
  }
  if (a.fatigue) lines.push(`- Fadiga: ${lower(a.fatigue.text)}`)
  const e = a.effort
  if (e && e.withRir) {
    const rated = e.points.filter((p) => p.rir != null).slice(-4)
    const parts = [`${rated.map((p) => rirLabel(p.rir)).join(', ')}`]
    if (e.avgRpe != null) parts.push(`RPE médio ${num(e.avgRpe)}`)
    if (e.zeroStreak >= 2) parts.push(`${e.zeroStreak} sessões seguidas com RIR 0`)
    if (e.trendAtLoad)
      parts.push(`com ${num(e.trendAtLoad.load)} kg, RIR de ${rirLabel(e.trendAtLoad.from)} para ${rirLabel(e.trendAtLoad.to)} em ${e.trendAtLoad.sessions} treinos (${e.trendAtLoad.direction === 'easier' ? 'mais fácil' : 'mais difícil'})`)
    lines.push(`- RIR da última série (últimos ${rated.length}): ${parts.join('; ')}.`)
  }
  const c = a.consistency
  if (c) {
    const gap = c.medianGapDays != null ? `; intervalo típico de ${plural(c.medianGapDays, 'dia', 'dias')}` : ''
    lines.push(
      `- Frequência do exercício: ${num(c.perWeek)} por semana nas últimas 4 semanas (${plural(c.last4Weeks, 'treino', 'treinos')})${gap}; ${c.setsDone} de ${c.setsPlanned} séries previstas nos últimos ${plural(c.recentSessions, 'treino', 'treinos')}.`,
    )
  }
  return lines
}
