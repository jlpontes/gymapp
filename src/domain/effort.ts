import type { ExerciseLog } from '../types'
import { setReps } from '../lib/progress'
import type { ExerciseLogItem } from './records'
import { BREAK_DAYS } from './signals'

/*
 * Esforço (RIR e RPE) de um exercício, a partir do RIR anotado depois da última série.
 * Decisão do dono: o RIR é um só por exercício e por treino (não é por série). O valor guardado é sempre
 * o RIR (0, 1, 2 e 3 = "3+"); o RPE é só outro jeito de mostrar: RPE = 10 − RIR.
 * Nada aqui muda carga, sugestão ou recorde: só descreve. Regras em docs/ANALISE-EXERCICIO.md.
 */

const DAY = 86_400_000

/** Quantos treinos o cartão "Esforço" mostra. */
export const EFFORT_SESSIONS = 8
/** Média de RIR: os últimos treinos com RIR anotado. */
export const EFFORT_AVG_SESSIONS = 4
/** Tendência na mesma carga: mínimo de treinos com RIR, seguidos, com a mesma carga. */
export const EFFORT_TREND_MIN = 3

/** "0", "1", "2", "3+" (ou "—" sem RIR). */
export const rirLabel = (rir: number | null | undefined) => (rir == null ? '—' : rir >= 3 ? '3+' : String(rir))

/** RPE equivalente (10 − RIR). RIR 3+ vira ≤ 7: não dá para saber quanto sobrou além de 3. */
export const rpeOf = (rir: number | null | undefined): number | null => (rir == null ? null : 10 - Math.min(rir, 3))

/** "10", "9", "8", "≤7" (ou "—"). */
export const rpeLabel = (rir: number | null | undefined) => (rir == null ? '—' : rir >= 3 ? '≤7' : String(10 - rir))

/** O RIR em palavras (VoiceOver e explicações). */
export function rirMeaning(rir: number): string {
  if (rir <= 0) return 'nenhuma rep sobrando'
  if (rir === 1) return 'sobrava 1 rep'
  if (rir === 2) return 'sobravam 2 reps'
  return 'sobravam 3 ou mais'
}

export interface EffortPoint {
  ts: number
  sessionId: string
  rir: number | null
  /** Maior carga do treino (0 = peso do corpo) */
  load: number
  /** Reps da 1ª e da última série feitas (Myo: ativação e último mini) */
  firstReps: number | null
  lastReps: number | null
}

export interface EffortTrend {
  load: number
  /** RIR do primeiro e do último treino da sequência */
  from: number
  to: number
  sessions: number
  direction: 'easier' | 'harder'
}

export interface EffortSummary {
  /** Últimos treinos (até 8), do mais antigo para o mais novo */
  points: EffortPoint[]
  /** Quantos desses têm RIR anotado */
  withRir: number
  /** Quantos treinos com RIR 0, 1, 2 e 3+ (entre os mostrados) */
  distribution: Record<0 | 1 | 2 | 3, number>
  /** Média de RIR dos últimos 4 treinos com RIR (3+ conta como 3), uma casa */
  avgRir: number | null
  /** 10 − média de RIR */
  avgRpe: number | null
  /** Treinos seguidos com RIR 0, do mais novo para trás (sem RIR ou pausa de 14+ dias interrompem) */
  zeroStreak: number
  /** RIR mudou na mesma carga (3+ treinos seguidos com RIR): ficou mais fácil ou mais difícil */
  trendAtLoad: EffortTrend | null
}

const round1 = (n: number) => Math.round(n * 10) / 10

function pointOf(item: ExerciseLogItem): EffortPoint | null {
  const log: ExerciseLog = item.log
  const done = log.sets.filter((s) => s.done)
  if (!done.length) return null
  const reps = done.map((s) => setReps(s, log.def))
  return {
    ts: item.ts,
    sessionId: item.sessionId,
    rir: log.rir,
    load: Math.max(0, ...done.map((s) => s.load ?? 0)),
    firstReps: reps[0] ?? null,
    lastReps: reps[reps.length - 1] ?? null,
  }
}

/**
 * Resumo do esforço de um exercício a partir dos treinos (`exerciseLogs` de records.ts).
 * Isometria não tem RIR (o app não pede); aquecimento não conta. Sem nenhum treino válido: null.
 */
export function effortSummary(logs: readonly ExerciseLogItem[]): EffortSummary | null {
  // um ponto por treino (se o exercício apareceu duas vezes no treino, vale o último registro)
  const bySession = new Map<string, EffortPoint>()
  for (const it of logs) {
    if (it.warmup || it.log.def.type === 'isometric') continue
    const p = pointOf(it)
    if (p) bySession.set(it.sessionId, p.rir == null && bySession.get(it.sessionId)?.rir != null ? bySession.get(it.sessionId)! : p)
  }
  const all = [...bySession.values()].sort((a, b) => a.ts - b.ts)
  if (!all.length) return null
  const points = all.slice(-EFFORT_SESSIONS)
  const rated = points.filter((p) => p.rir != null)

  const distribution: EffortSummary['distribution'] = { 0: 0, 1: 0, 2: 0, 3: 0 }
  for (const p of rated) distribution[Math.min(3, Math.max(0, p.rir!)) as 0 | 1 | 2 | 3]++

  const recent = all.filter((p) => p.rir != null).slice(-EFFORT_AVG_SESSIONS)
  const avgRir = recent.length ? round1(recent.reduce((a, p) => a + Math.min(3, p.rir!), 0) / recent.length) : null

  let zeroStreak = 0
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].rir !== 0) break
    zeroStreak++
    if (i > 0 && all[i].ts - all[i - 1].ts >= BREAK_DAYS * DAY) break
  }

  return { points, withRir: rated.length, distribution, avgRir, avgRpe: avgRir == null ? null : round1(10 - avgRir), zeroStreak, trendAtLoad: trendAtLoad(all) }
}

/** Sequência mais recente de treinos com RIR e a mesma carga máxima: o RIR subiu ou desceu? */
function trendAtLoad(all: EffortPoint[]): EffortTrend | null {
  const rated = all.filter((p) => p.rir != null)
  const last = rated[rated.length - 1]
  if (!last) return null
  const run: EffortPoint[] = []
  for (let i = rated.length - 1; i >= 0 && rated[i].load === last.load; i--) run.unshift(rated[i])
  if (run.length < EFFORT_TREND_MIN) return null
  const from = Math.min(3, run[0].rir!)
  const to = Math.min(3, last.rir!)
  if (from === to) return null
  return { load: last.load, from, to, sessions: run.length, direction: to > from ? 'easier' : 'harder' }
}

/** Os treinos do cartão em texto, para o VoiceOver ("05/01 RIR 1, RPE 9; 12/01 sem RIR"). */
export function effortSpoken(points: readonly EffortPoint[]): string {
  const d = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const items = points.map((p) => `${d(p.ts)} ${p.rir == null ? 'sem RIR' : `RIR ${rirLabel(p.rir)}, RPE ${rpeLabel(p.rir)}`}`)
  return `Esforço na última série dos últimos ${points.length} treinos, do mais antigo ao mais novo: ${items.join('; ')}.`
}
