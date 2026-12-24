import type { DayCheckIn, Session } from '../types'
import { e1rm, finishedSessions, setReps, sideWarmup } from '../lib/progress'
import { ADVERSITY_INFO, ADVERSITY_ORDER, bodyBatteryWeight, type DayKey, type LearnedWeights } from './dayState'

/**
 * "O que de fato afeta o seu treino": compara o desempenho nos dias com cada adversidade
 * com o desempenho nos dias em que você estava bem. Especificação: docs/ESTADO-DO-DIA.md.
 *
 * Desempenho de um treino = média, entre os exercícios com carga, do 1RM estimado (Epley) do dia
 * dividido pela mediana dos últimos 3 treinos "normais" daquele exercício (sem adversidade), −1.
 * Assim um dia 6% abaixo do seu normal vale −0,06, qualquer que seja o exercício.
 */

/** Mínimo de treinos com o item E de treinos "bem" para tirar conclusão. */
export const MIN_SAMPLE = 4
/** Quantos treinos anteriores formam o "seu normal" de cada exercício. */
const BASELINE = 3
/** Peso da estimativa inicial ao misturar com os seus dados (encolhimento: n / (n + K)). */
const PRIOR_STRENGTH = 4
/** Limite dos pesos aprendidos (nunca sobe carga por causa de uma adversidade). */
const LEARNED_MIN = -0.1

export interface DayInsight {
  key: DayKey
  /** Treinos com o item */
  n: number
  /** Treinos em que você estava bem */
  control: number
  /** Diferença média de desempenho (fração; −0,06 = 6% menor). null = amostra pequena */
  diff: number | null
  enough: boolean
}

export interface DayInsightsResult {
  /** Treinos com check-in */
  checkins: number
  /** Treinos "Estou bem" (ou sem nenhum item) com desempenho medido */
  control: number
  /** Itens que já apareceram, do maior efeito para o menor; os sem amostra no fim */
  insights: DayInsight[]
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const perfCache = new WeakMap<Session[], Map<string, number>>()

/** Desempenho de cada treino em relação ao seu normal (fração). Só treinos com base suficiente. */
export function sessionPerformance(sessions: Session[]): Map<string, number> {
  const hit = perfCache.get(sessions)
  if (hit) return hit
  const out = new Map<string, number>()
  const history = new Map<string, number[]>()
  for (const s of [...finishedSessions(sessions)].reverse()) {
    const ratios: number[] = []
    const today: [string, number][] = []
    for (const b of s.blocks)
      for (const e of b.exercises) {
        if (e.def.type === 'isometric' || e.def.equipment === 'bodyweight' || sideWarmup(s, b, e.exerciseId)) continue
        // Myo-Reps: só a ativação; demais: a melhor série
        const sets = (e.def.type === 'myo' ? e.sets.slice(0, 1) : e.sets).filter((x) => x.done && x.load)
        if (!sets.length) continue
        const best = Math.max(...sets.map((x) => e1rm(x.load!, setReps(x, e.def))))
        if (!(best > 0)) continue
        const past = history.get(e.exerciseId) ?? []
        if (past.length >= 2) ratios.push(best / median(past.slice(-BASELINE)))
        today.push([e.exerciseId, best])
      }
    // Dias com adversidade não entram no "seu normal" (senão o normal afunda junto e esconde o efeito).
    const normal = !s.checkin || checkinKeys(s.checkin).length === 0
    if (normal) for (const [id, best] of today) history.set(id, [...(history.get(id) ?? []), best].slice(-BASELINE))
    if (ratios.length) out.set(s.id, ratios.reduce((a, b) => a + b, 0) / ratios.length - 1)
  }
  perfCache.set(sessions, out)
  return out
}

/** Itens do check-in de um treino (inclui Body Battery baixo). */
export function checkinKeys(c: DayCheckIn): DayKey[] {
  if (c.ok) return []
  const keys: DayKey[] = c.items.filter((k) => k !== 'other')
  if (bodyBatteryWeight(c.bodyBattery) < 0) keys.push('lowBattery')
  return keys
}

const resultCache = new WeakMap<Session[], DayInsightsResult>()

export function dayInsights(sessions: Session[]): DayInsightsResult {
  const hit = resultCache.get(sessions)
  if (hit) return hit
  const perf = sessionPerformance(sessions)
  const withCheckin = finishedSessions(sessions).filter((s) => s.checkin)
  const good: number[] = []
  const byKey = new Map<DayKey, number[]>()
  const seen = new Map<DayKey, number>()
  for (const s of withCheckin) {
    const keys = checkinKeys(s.checkin!)
    for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1)
    const p = perf.get(s.id)
    if (p == null) continue
    if (!keys.length) good.push(p)
    for (const k of keys) byKey.set(k, [...(byKey.get(k) ?? []), p])
  }
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
  const base = good.length ? mean(good) : 0
  const insights: DayInsight[] = [...seen.keys()].map((key) => {
    const xs = byKey.get(key) ?? []
    const enough = xs.length >= MIN_SAMPLE && good.length >= MIN_SAMPLE
    return { key, n: xs.length, control: good.length, diff: enough ? Math.round((mean(xs) - base) * 1000) / 1000 : null, enough }
  })
  const order = (k: DayKey) => (k === 'lowBattery' ? ADVERSITY_ORDER.length : ADVERSITY_ORDER.indexOf(k))
  insights.sort((a, b) => (a.enough !== b.enough ? (a.enough ? -1 : 1) : a.enough ? a.diff! - b.diff! : order(a.key) - order(b.key)))
  const result = { checkins: withCheckin.length, control: good.length, insights }
  resultCache.set(sessions, result)
  return result
}

const learnedCache = new WeakMap<Session[], LearnedWeights>()

/**
 * Pesos do ajuste do dia aprendidos com os seus dados, quando há amostra suficiente.
 * Mistura o observado com a estimativa inicial (n / (n + 4)), entre −10% e 0:
 * uma adversidade nunca faz a sugestão subir. Os avisos de segurança não mudam.
 * Uso em suggest.ts: dayAdjustment(start, def, ctx.checkin, learnedWeights(ctx.sessions)).
 */
export function learnedWeights(sessions: Session[]): LearnedWeights {
  const hit = learnedCache.get(sessions)
  if (hit) return hit
  const out: LearnedWeights = {}
  for (const i of dayInsights(sessions).insights) {
    if (!i.enough || i.diff == null) continue
    // Dor com parte do corpo é local: o efeito no treino todo não mede o exercício afetado.
    if (i.key === 'pain') continue
    const prior = i.key === 'lowBattery' ? -0.025 : ADVERSITY_INFO[i.key].weight
    const w = (i.n * i.diff + PRIOR_STRENGTH * prior) / (i.n + PRIOR_STRENGTH)
    out[i.key] = Math.round(Math.min(0, Math.max(LEARNED_MIN, w)) * 1000) / 1000 + 0
  }
  learnedCache.set(sessions, out)
  return out
}
