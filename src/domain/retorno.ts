import type { Exercise, ExerciseLog, LoadSuggestion, Meta, Session, TimelineEvent } from '../types'
import { finishedSessions, metGoal, sideWarmup } from '../lib/progress'
import { num } from '../lib/format'
import { DAY, longestStopDays, sessionTimes } from './breaks'
import { BODY_PART_SHORT, bodyPartInput, usesBodyPart } from './bodyParts'
import type { SuggestContext } from './suggest'

const WEEK = 7 * DAY

/**
 * Volta de afastamento: todos os números num lugar só, para recalibrar com os seus dados
 * (scripts/analisar-cargas.ts). Fontes e o que é estudo × heurística: docs/CARGA-RETORNO.md.
 */
export const RETURN_RULES = {
  /**
   * Desconto sobre a carga normal de antes da pausa, por dias parado (interpolado dentro da faixa).
   * Estudo: força máxima quase não cai até ~4 semanas (Bosquet 2013). Faixas: regra do dono (heurística).
   */
  bands: [
    { maxDays: 14, from: 0, to: 0 },
    { maxDays: 28, from: 0.05, to: 0.1 },
    { maxDays: 56, from: 0.15, to: 0.2 },
    { maxDays: 112, from: 0.25, to: 0.3 },
    { maxDays: 224, from: 0.35, to: 0.4 },
  ],
  /** Acima da última faixa */
  maxDiscount: 0.4,
  /** Acima disso, a 1ª semana pede uma série a menos (heurística) */
  fewerSetsAfterDays: 112,
  /** Tempo para voltar ≈ metade do tempo parado (estudos de retreino; Stronger by Science) */
  rampFraction: 0.5,
  /** Rampa: no mínimo 1 semana e no máximo 16 (heurística) */
  rampMinDays: 7,
  rampMaxDays: 112,
  /** "Carga de antes" = maior carga de trabalho nos últimos N dias antes da pausa (nunca o recorde antigo) */
  referenceWindowDays: 28,
  /** Plano manual sem pausa detectada: olha até N dias antes de ligar o modo retorno */
  planReferenceDays: 84,
  /** Exercício parado mas você treinando outras coisas: os dias contam pela metade (heurística) */
  exerciseOnlyFactor: 0.5,
  /** Treino bom na rampa = meta batida com RIR ≥ este valor (RIR anotado é o da última série) */
  minRirForRamp: 2,
  /** Um degrau da rampa nunca passa de 10% da carga de antes (heurística) */
  maxStepFraction: 0.1,
  /** Rampa abandonada (volta a regra normal) depois de 3× o número de treinos previsto */
  staleFactor: 3,
  /** Lesão que usa a parte do corpo: desconto extra (heurística; imobilização: Campbell 2019) */
  injuryExtra: 0.1,
  immobilizedExtra: 0.2,
  /** Desconto total nunca passa disso */
  maxTotalDiscount: 0.5,
  /** Com lesão, uma pausa a partir de N dias já conta como volta */
  injuryMinDays: 7,
  /** Lesão registrada até N dias antes do último treino normal ainda conta */
  injuryLookbackDays: 14,
  /** Lesão sem data de liberação: considera N dias */
  injuryDefaultDays: 21,
  /** Aviso de lesão na tela Hoje até N dias depois da liberação */
  injuryWatchDays: 42,
} as const

/** Desconto (0–0,4) para N dias parado. */
export function breakDiscount(days: number): number {
  let prevMax = 0
  for (const b of RETURN_RULES.bands) {
    if (days <= b.maxDays) {
      if (b.to === 0) return 0
      const t = (days - prevMax) / (b.maxDays - prevMax)
      return Math.round((b.from + (b.to - b.from) * t) * 1000) / 1000
    }
    prevMax = b.maxDays
  }
  return RETURN_RULES.maxDiscount
}

/** Dias para voltar à carga de antes (≈ metade do tempo parado). */
export function rampDays(offDays: number): number {
  return Math.min(RETURN_RULES.rampMaxDays, Math.max(RETURN_RULES.rampMinDays, Math.round(offDays * RETURN_RULES.rampFraction)))
}

/** Um registro do exercício: quando e a maior carga feita. */
export interface HistPoint {
  ts: number
  top: number
  log: ExerciseLog
}

/** Histórico do exercício (mais antigo primeiro), só treinos finalizados e séries feitas com carga. */
export function historyPoints(sessions: Session[], exerciseId: string, excludeId?: string): HistPoint[] {
  const out: HistPoint[] = []
  for (const s of [...finishedSessions(sessions)].reverse()) {
    if (s.id === excludeId) continue
    for (const b of s.blocks)
      for (const log of b.exercises) {
        if (log.exerciseId !== exerciseId || log.def.type === 'isometric' || sideWarmup(s, b, exerciseId)) continue
        const loads = log.sets.filter((x) => x.done && x.load != null).map((x) => x.load as number)
        if (loads.length) out.push({ ts: s.startedAt, top: Math.max(...loads), log })
      }
  }
  return out
}

/** Carga normal de antes: a maior dos últimos `windowDays` até `until` (inclusive). Não é o recorde. */
export function referenceLoad(hist: HistPoint[], until: number, windowDays: number = RETURN_RULES.referenceWindowDays): number | null {
  const pts = hist.filter((h) => h.ts <= until && h.ts >= until - windowDays * DAY)
  return pts.length ? Math.max(...pts.map((h) => h.top)) : null
}

const round2 = (x: number) => Math.round(x * 100) / 100

/**
 * Arredonda PARA BAIXO (segurança) para um múltiplo do incremento, como os pesos da academia
 * (halteres de 2 em 2 kg, placas de 5 kg…). Nunca menos que um incremento.
 */
export function roundDown(target: number, increment: number): number {
  return Math.max(increment, round2(Math.floor(round2(target / increment)) * increment))
}

/** Marcos de lesão com parte do corpo. */
export function injuryEvents(events: TimelineEvent[]): TimelineEvent[] {
  return events.filter((e) => e.kind === 'injury' && e.bodyPart)
}

/** Fim da lesão: liberação, ou a data + padrão. */
export function injuryEnd(ev: TimelineEvent): number {
  return ev.clearedAt ?? ev.date + RETURN_RULES.injuryDefaultDays * DAY
}

/** Modo retorno manual ligado agora? */
export function activePlan(meta: Meta, now: number): NonNullable<Meta['returnPlan']> | null {
  const p = meta.returnPlan
  if (!p || p.weeks <= 0) return null
  return now >= p.startedAt && now < p.startedAt + p.weeks * WEEK ? p : null
}

/** Treinos por semana deste exercício antes de `ts` (para saber quantos treinos cabem na rampa). */
function frequencyBefore(hist: HistPoint[], ts: number): number {
  if (!hist.length) return 1
  const window = 56 * DAY
  const span = Math.min(window, ts - hist[0].ts + WEEK)
  const n = hist.filter((h) => h.ts <= ts && h.ts > ts - window).length
  return Math.min(3, Math.max(0.5, n / (span / WEEK)))
}

export const offLabel = (days: number) => (days < 21 ? `${days} dias` : `${Math.floor(days / 7)} semanas`)
const pct = (x: number) => `${Math.round(x * 100)}%`

function injuryWarning(ev: TimelineEvent, now: number, first: boolean): string {
  const part = BODY_PART_SHORT[ev.bodyPart!]
  if (ev.clearedAt && now < ev.clearedAt) return `Lesão (${part}) ainda não liberada: só com ok médico.`
  return first ? `Lesão (${part}): comece leve e pare se doer.` : `Lesão (${part}): pare se doer.`
}

/**
 * Sugestão da volta de afastamento (ou null se o exercício está em dia).
 * Parte SEMPRE da carga normal de antes da pausa, nunca do recorde, e nunca mexe no histórico.
 */
export function returnSuggestion(def: Exercise, ctx: SuggestContext): LoadSuggestion | null {
  const R = RETURN_RULES
  const hist = historyPoints(ctx.sessions, def.id, ctx.excludeSessionId)
  if (!hist.length) return null
  const inc = def.increment > 0 ? def.increment : 0.5
  const times = sessionTimes(ctx.sessions, ctx.excludeSessionId)
  const input = bodyPartInput(def, ctx.library)
  const injuries = injuryEvents(ctx.events)
    .filter((ev) => ev.date <= ctx.now && usesBodyPart(input, ev.bodyPart!))
    // imobilização primeiro, depois a mais recente
    .sort((a, b) => Number(!!b.immobilized) - Number(!!a.immobilized) || b.date - a.date)
  const injuryBetween = (from: number, to: number) => injuries.find((ev) => ev.date >= from - R.injuryLookbackDays * DAY && ev.date <= to)
  const off = (from: number, to: number, injured: boolean) =>
    Math.max(longestStopDays(times, from, to), Math.floor(((to - from) / DAY) * (injured ? 1 : R.exerciseOnlyFactor)))
  const isBreak = (days: number, injured: boolean) => breakDiscount(days) > 0 || (injured && days >= R.injuryMinDays)
  const extra = (ev?: TimelineEvent) => (ev ? (ev.immobilized ? R.immobilizedExtra : R.injuryExtra) : 0)
  const last = hist[hist.length - 1]
  const warnings: string[] = []

  // A) A próxima sessão é a primeira depois da pausa: desconto sobre a carga de antes.
  const injNow = injuryBetween(last.ts, ctx.now)
  const offNow = off(last.ts, ctx.now, !!injNow)
  if (isBreak(offNow, !!injNow)) {
    const reference = referenceLoad(hist, last.ts) ?? last.top
    const discount = Math.min(R.maxTotalDiscount, breakDiscount(offNow) + extra(injNow))
    let load = Math.min(reference, roundDown(reference * (1 - discount), inc))
    // o arredondamento para baixo não pode passar do desconto máximo
    while (1 - load / reference > R.maxTotalDiscount + 1e-9 && load + inc <= reference) load = round2(load + inc)
    const fullStop = longestStopDays(times, last.ts, ctx.now)
    const what = injNow
      ? `Lesão (${BODY_PART_SHORT[injNow.bodyPart!]}${injNow.immobilized ? ', imobilizada' : ''}) + ${offLabel(offNow)}`
      : fullStop >= offNow ? `${offLabel(offNow)} parado` : `${offLabel(Math.floor((ctx.now - last.ts) / DAY))} sem este exercício`
    if (injNow) warnings.push(injuryWarning(injNow, ctx.now, true))
    const light = offNow > R.fewerSetsAfterDays
    if (light) warnings.push('1ª semana: faça 1 série a menos.')
    return {
      load,
      source: 'return',
      reason: `${what}: −${pct(1 - load / reference)} sobre ${num(reference)} kg de antes`,
      ...(light ? { light: true } : {}),
      ...(warnings.length ? { warning: warnings.join(' ') } : {}),
    }
  }

  // B) Rampa: já voltou; procura a pausa mais recente e sobe rumo à carga de antes.
  const horizon = ctx.now - (R.rampMaxDays * R.staleFactor + 28) * DAY
  let ramp: { start: number; reference: number; weeks: number; freq: number; inj?: TimelineEvent } | null = null
  for (let i = hist.length - 1; i >= 1 && hist[i].ts >= horizon; i--) {
    const inj = injuryBetween(hist[i - 1].ts, hist[i].ts)
    const d = off(hist[i - 1].ts, hist[i].ts, !!inj)
    if (!isBreak(d, !!inj)) continue
    const reference = referenceLoad(hist, hist[i - 1].ts) ?? hist[i - 1].top
    ramp = { start: hist[i].ts, reference, weeks: rampDays(d) / 7, freq: frequencyBefore(hist, hist[i - 1].ts), inj }
    break
  }
  const plan = activePlan(ctx.meta, ctx.now)
  if (plan) {
    if (ramp && plan.startedAt >= ramp.start - R.referenceWindowDays * DAY) ramp.weeks = plan.weeks
    else if (!ramp) {
      const before = hist.filter((h) => h.ts <= plan.startedAt)
      const reference = referenceLoad(hist, plan.startedAt, R.planReferenceDays)
      if (before.length && reference != null)
        ramp = { start: plan.startedAt, reference, weeks: plan.weeks, freq: frequencyBefore(hist, plan.startedAt) }
    }
  }
  if (!ramp) return null
  const current = last.top
  if (current >= ramp.reference) return null // chegou: volta a regra normal de progressão
  const done = hist.filter((h) => h.ts >= ramp.start).length
  const expected = Math.max(1, Math.round(ramp.weeks * ramp.freq))
  if (done > expected * R.staleFactor || ctx.now - ramp.start > (ramp.weeks * WEEK + 4 * WEEK) * R.staleFactor) return null
  if (!metGoal(last.log)) return null // treino difícil: mantém a carga (sem botão)
  const easy = last.log.rir != null && last.log.rir >= R.minRirForRamp
  let next: number
  if (easy) {
    const left = Math.max(1, expected - done)
    const step = Math.min((ramp.reference - current) / left, ramp.reference * R.maxStepFraction)
    next = current + Math.max(inc, Math.floor(round2(step / inc)) * inc)
  } else next = current + inc
  next = round2(Math.min(next, ramp.reference))
  if (ramp.inj) warnings.push(injuryWarning(ramp.inj, ctx.now, false))
  const reason =
    next >= ramp.reference ? `De volta aos ${num(ramp.reference)} kg de antes da pausa.`
    : easy ? `Volta: rumo aos ${num(ramp.reference)} kg de antes (treino ${done + 1} de ~${Math.max(expected, done + 1)}).`
    : `Bateu a meta: +${num(next - current)} kg rumo aos ${num(ramp.reference)} kg de antes.`
  return { load: next, source: 'return', reason, ...(warnings.length ? { warning: warnings.join(' ') } : {}) }
}

/** Situação geral da volta, para o aviso da tela Hoje. */
export interface ReturnStatus {
  /** break = a próxima sessão é a primeira depois da pausa; ramp = voltando; plan = modo retorno manual; injury = só lesão */
  phase: 'break' | 'ramp' | 'plan' | 'injury'
  /** Dias sem treinar nada (pausa atual ou a última) */
  offDays: number
  /** Desconto típico da próxima sessão (fase break) */
  discount: number
  /** Quando a volta deve terminar (aproximado) */
  endsAt?: number
  /** Lesões a lembrar (até algumas semanas depois da liberação) */
  injuries: TimelineEvent[]
  plan: NonNullable<Meta['returnPlan']> | null
}

export function returnStatus(ctx: Pick<SuggestContext, 'sessions' | 'events' | 'meta' | 'now'>): ReturnStatus | null {
  const { now } = ctx
  const times = sessionTimes(ctx.sessions)
  const plan = activePlan(ctx.meta, now)
  const injuries = injuryEvents(ctx.events).filter((ev) => ev.date <= now && now <= injuryEnd(ev) + RETURN_RULES.injuryWatchDays * DAY)
  const last = times[times.length - 1]
  const offNow = last != null ? Math.floor((now - last) / DAY) : 0
  if (last != null && breakDiscount(offNow) > 0)
    return { phase: 'break', offDays: offNow, discount: breakDiscount(offNow), endsAt: now + rampDays(offNow) * DAY, injuries, plan }
  // última pausa já encerrada: ainda dentro da rampa?
  for (let i = times.length - 1; i >= 1; i--) {
    const d = Math.floor((times[i] - times[i - 1]) / DAY)
    if (breakDiscount(d) <= 0) continue
    const endsAt = plan ? plan.startedAt + plan.weeks * WEEK : times[i] + rampDays(d) * DAY
    if (now < endsAt) return { phase: 'ramp', offDays: d, discount: 0, endsAt, injuries, plan }
    break
  }
  if (plan) return { phase: 'plan', offDays: offNow, discount: 0, endsAt: plan.startedAt + plan.weeks * WEEK, injuries, plan }
  if (injuries.length) return { phase: 'injury', offDays: offNow, discount: 0, injuries, plan }
  return null
}
