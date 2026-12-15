import type { Adversity, BodyPart, DayCheckIn, Exercise, ExerciseLog, LoadSuggestion, Muscle } from '../types'
import { e1rm, predictedReps } from '../lib/progress'
import { num } from '../lib/format'
import { guessMuscles } from './muscles'

/**
 * Estado do dia ("como estou hoje?"): ajuste modesto das cargas sugeridas e avisos de segurança.
 * Especificação, pesos e fontes: docs/ESTADO-DO-DIA.md.
 *
 * Regras:
 * - cada adversidade tem um peso pequeno (−2,5% a −5%); a soma tem teto de −15%;
 * - passou do teto (ou doente): "treino leve hoje" — mesma carga, menos séries e RIR mais alto,
 *   em vez de cortar muita carga;
 * - cannabis, ressaca, dor de cabeça ou doente: nunca sugerir subir carga nem tentar recorde (noPR);
 * - a carga é arredondada para baixo no degrau do exercício, sem passar do teto;
 * - a primeira série manda: se ela sair bem diferente do previsto, vale mais que o check-in (firstSetCheck).
 */

/** Item que pesa no ajuste: as adversidades e o Body Battery baixo. */
export type DayKey = Adversity | 'lowBattery'

export interface AdversityInfo {
  /** Texto do botão do check-in */
  label: string
  /** Forma curta para frases ("Nos dias de sono ruim…", "−5% (sono ruim)") */
  short: string
  /** Peso na carga (fração, ≤ 0) */
  weight: number
  /** Dia de risco: sem subir carga e sem recorde */
  risk?: boolean
  /** Sozinho já pede treino leve */
  light?: boolean
}

/** Teto da soma dos ajustes. Passou disso: treino leve em vez de cortar mais carga. */
export const DAY_CAP = 0.15

export const ADVERSITY_INFO: Record<Adversity, AdversityInfo> = {
  poorSleep: { label: 'Dormi mal', short: 'sono ruim', weight: -0.05 },
  tired: { label: 'Cansaço', short: 'cansaço', weight: -0.025 },
  hungry: { label: 'Fome ou jejum', short: 'fome/jejum', weight: -0.025 },
  stress: { label: 'Estresse alto', short: 'estresse', weight: -0.025 },
  heat: { label: 'Calor ou pouca água', short: 'calor/pouca água', weight: -0.05 },
  sore: { label: 'Dor muscular do treino', short: 'dor muscular', weight: -0.025 },
  headache: { label: 'Dor de cabeça', short: 'dor de cabeça', weight: -0.025, risk: true },
  hangover: { label: 'Bebi ontem / ressaca', short: 'ressaca', weight: -0.05, risk: true },
  high: { label: 'Cannabis', short: 'cannabis', weight: -0.05, risk: true },
  sick: { label: 'Gripe ou resfriado', short: 'doente', weight: -0.05, risk: true, light: true },
  pain: { label: 'Dor ou lesão', short: 'dor/lesão', weight: -0.1 },
  other: { label: 'Outra coisa', short: 'outro', weight: 0 },
}

/** Ordem dos botões no check-in (mais comuns primeiro). */
export const ADVERSITY_ORDER: Adversity[] = [
  'poorSleep', 'tired', 'hungry', 'stress', 'heat', 'sore', 'headache', 'hangover', 'high', 'sick', 'pain',
]

export const BODY_PART_LABEL: Record<BodyPart, string> = {
  hand: 'Mão/dedos',
  wrist: 'Punho',
  elbow: 'Cotovelo',
  shoulder: 'Ombro',
  neck: 'Pescoço',
  back: 'Costas/lombar',
  hip: 'Quadril',
  knee: 'Joelho',
  ankle: 'Tornozelo',
}

export const BODY_PARTS = Object.keys(BODY_PART_LABEL) as BodyPart[]

/** Rótulo curto de um item (inclui o Body Battery). */
export function dayKeyShort(k: DayKey): string {
  return k === 'lowBattery' ? 'Body Battery baixo' : ADVERSITY_INFO[k].short
}

/** Peso do Body Battery (Garmin, 0–100, digitado). Sem evidência publicada: heurística conservadora. */
export function bodyBatteryWeight(bb: number | undefined): number {
  if (bb == null || !Number.isFinite(bb)) return 0
  if (bb <= 25) return -0.05
  if (bb <= 50) return -0.025
  return 0
}

/** Pesos aprendidos com os seus dados (dayInsights.learnedWeights). Substituem os pesos iniciais. */
export type LearnedWeights = Partial<Record<DayKey, number>>

const UPPER: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps']

/**
 * O exercício carrega esta parte do corpo? Heurística por grupo muscular e equipamento,
 * a mesma ideia da regra de lesão do motor de retorno (lesão na mão → exercícios de pegada).
 */
export function loadsBodyPart(def: Pick<Exercise, 'id' | 'name' | 'equipment'>, part: BodyPart): boolean {
  const [m, sec] = guessMuscles(def.id, def.name)
  const all = [m, ...sec]
  const has = (...ms: Muscle[]) => ms.some((x) => all.includes(x))
  const upper = UPPER.includes(m)
  switch (part) {
    case 'hand':
    case 'wrist':
      // tudo que você segura: membros superiores e pesos livres (stiff, agachamento com barra)
      return upper || def.equipment === 'dumbbell' || def.equipment === 'barbell'
    case 'elbow':
      return upper
    case 'shoulder':
      return has('chest', 'shoulders', 'back') || m === 'triceps'
    case 'neck':
      return has('shoulders', 'back')
    case 'back':
      return has('back', 'hamstrings', 'glutes', 'quads')
    case 'hip':
      return has('quads', 'hamstrings', 'glutes')
    case 'knee':
      return has('quads', 'hamstrings', 'calves')
    case 'ankle':
      return has('quads', 'calves')
  }
}

export interface DayPlan {
  /** Ajuste da carga já com teto (fração, ≤ 0) */
  factor: number
  /** Soma sem teto */
  raw: number
  /** Treino leve hoje (mesma carga, menos séries, RIR mais alto) */
  light: boolean
  /** Sem subir carga e sem recorde */
  noPR: boolean
  /** Aviso curto (o mais importante do dia) */
  warning?: string
  /** O que pesou, para explicar ("sono ruim, Body Battery 20") */
  causes: string[]
}

const WARN = {
  sick: 'Com febre, dor no corpo ou sintomas do pescoço para baixo, o melhor é não treinar hoje. Só nariz e garganta: treino leve.',
  high: 'Equilíbrio e coordenação podem estar alterados: técnica primeiro, sem tentar recorde.',
  hangover: 'Beba água; equilíbrio e reflexo podem estar alterados. Técnica primeiro, sem tentar recorde.',
  headache: 'Evite prender a respiração no esforço. Se a dor de cabeça piorar com a série, pare.',
  heat: 'Beba água entre as séries.',
}

function painWarning(part: BodyPart | undefined): string {
  const where = part ? ` (${BODY_PART_LABEL[part].toLowerCase()})` : ''
  return `Se a dor${where} piorar durante o exercício, o melhor é parar este exercício hoje.`
}

/**
 * Plano do dia a partir do check-in. Com `def`, a dor com parte do corpo só pesa nos exercícios
 * que usam aquela parte; sem `def` (prévia do check-in), descreve o dia em geral.
 */
export function dayPlan(checkin: DayCheckIn, def?: Pick<Exercise, 'id' | 'name' | 'equipment'>, learned?: LearnedWeights): DayPlan {
  if (checkin.ok) return { factor: 0, raw: 0, light: false, noPR: false, causes: [] }
  const items = new Set(checkin.items)
  const weightOf = (k: DayKey, prior: number) => (learned?.[k] != null ? Math.min(0, learned[k]!) : prior)
  let raw = 0
  let light = false
  let noPR = false
  const causes: string[] = []
  let painHere = false
  for (const k of ADVERSITY_ORDER) {
    if (!items.has(k)) continue
    const info = ADVERSITY_INFO[k]
    if (k === 'pain') {
      painHere = !def || !checkin.painPart || loadsBodyPart(def, checkin.painPart)
      if (!painHere) continue
      // dor sem parte do corpo: peso geral pequeno; com parte: só nos exercícios daquela parte
      const w = checkin.painPart ? weightOf(k, info.weight) : weightOf(k, -0.025)
      raw += w
      causes.push(checkin.painPart ? `dor: ${BODY_PART_LABEL[checkin.painPart].toLowerCase()}` : info.short)
      continue
    }
    raw += weightOf(k, info.weight)
    if (info.risk) noPR = true
    if (info.light) light = true
    if (info.weight < 0) causes.push(info.short)
  }
  const bbPrior = bodyBatteryWeight(checkin.bodyBattery)
  if (bbPrior < 0) {
    raw += learned?.lowBattery != null ? Math.min(0, learned.lowBattery) : bbPrior
    causes.push(`Body Battery ${checkin.bodyBattery}`)
  }
  if (painHere) noPR = true
  if (raw < -DAY_CAP - 1e-9) light = true
  const factor = Math.max(raw, -DAY_CAP)
  const warning =
    items.has('sick') ? WARN.sick
    : painHere ? painWarning(checkin.painPart)
    : items.has('high') ? WARN.high
    : items.has('hangover') ? WARN.hangover
    : items.has('headache') ? WARN.headache
    : items.has('heat') ? WARN.heat
    : undefined
  return { factor: round4(factor), raw: round4(raw), light, noPR, warning, causes }
}

const round4 = (x: number) => Math.round(x * 10_000) / 10_000 + 0

/** "−7,5%" */
export function pct(f: number): string {
  const v = Math.round(Math.abs(f) * 1000) / 10
  return `${f < 0 ? '−' : '+'}${num(v)}%`
}

/**
 * Carga com o ajuste, arredondada para baixo no degrau do exercício, sem passar do teto.
 * Corte menor que meio degrau: mantém a carga (trocar 22 por 20 kg num ajuste de 2,5% cortaria 9%);
 * nesse caso o ajuste vira "pare 1 rep antes".
 */
export function adjustedLoad(load: number, factor: number, increment: number): number {
  if (factor >= 0 || load <= 0) return load
  const step = increment > 0 ? increment : 0.5
  const cut = load * -factor
  if (cut < step / 2) return load
  let k = Math.ceil(cut / step - 1e-9)
  while (k > 1 && (k * step) / load > DAY_CAP + 1e-9) k--
  return Math.max(0, round4(load - k * step))
}

/**
 * Ajuste do dia por cima de qualquer sugestão (chamado por suggest.ts).
 * Devolve null quando não há nada a sugerir (ex: base "mesma carga" sem mudança nem aviso).
 * `learned`: pesos aprendidos com os seus dados (opcional).
 */
export function dayAdjustment(base: LoadSuggestion, def: Exercise, checkin: DayCheckIn, learned?: LearnedWeights): LoadSuggestion | null {
  const plan = dayPlan(checkin, def, learned)
  const nothing = plan.factor === 0 && !plan.light && !plan.noPR && !plan.warning
  if (nothing) return base.source === 'day' ? null : base

  // Dia comprometido não é dia de subir: a progressão vira "mesma carga da última vez".
  const progress = base.source === 'progress'
  const start = progress ? Math.max(0, base.load - def.increment) : base.load
  const source = progress ? 'day' : base.source
  const why = plan.causes.join(', ')
  const prefix =
    progress ? 'Meta batida, mas hoje sem subir. '
    : base.source === 'day' ? ''
    : `${base.reason} `

  if (plan.light) {
    return {
      ...base,
      load: start,
      source,
      light: true,
      noPR: true,
      dayFactor: undefined,
      reason: `${prefix}Treino leve hoje: mesma carga, 1 série a menos e pare 2–3 reps antes da falha.`,
      ...(plan.warning ? { warning: plan.warning } : {}),
    }
  }

  const load = adjustedLoad(start, plan.factor, def.increment)
  const kept = load === start
  const what =
    plan.factor === 0 ? (progress ? 'Mesma carga hoje.' : '')
    : kept ? `Hoje ${pct(plan.factor)} (${why}): mantenha a carga e pare 1 rep antes.`
    : `Hoje ${pct(plan.factor)} (${why}).`
  const out: LoadSuggestion = {
    ...base,
    load,
    source,
    reason: `${prefix}${what}`.trim() || base.reason,
    ...(plan.factor < 0 ? { dayFactor: plan.factor } : {}),
    ...(plan.noPR ? { noPR: true } : {}),
    ...(plan.warning ? { warning: plan.warning } : {}),
  }
  if (source === 'day' && base.source === 'day' && kept && plan.factor === 0 && !plan.warning) return null
  return out
}

// ---------------------------------------------------------------------------------------------
// A primeira série manda (autorregulação)

export interface FirstSetCheck {
  kind: 'heavier' | 'lighter'
  /** Carga sugerida para as próximas séries */
  load: number
  /** Reps previstas para a 1ª série (da última vez ajustadas à carga, ou a faixa) */
  predicted: number
  /** Reps feitas */
  reps: number
  /** Uma linha para a tela */
  text: string
}

/** Diferença de reps que conta como "bem diferente" (~6% de carga pela fórmula de Epley). */
export const FIRST_SET_MARGIN = 2

/** Reps previstas na carga de hoje a partir da última vez (Epley), ou null. */
function predictAt(prev: ExerciseLog | null, load: number): number | null {
  const s = prev?.sets[0]
  if (!prev || !s?.done || s.load == null || s.reps == null || load <= 0) return null
  if (s.load === load) return predictedReps(prev, 0)
  const est = e1rm(s.load, s.reps)
  return Math.max(0, Math.round(30 * (est / load - 1)))
}

function stepDown(current: number, target: number, step: number): number {
  const k = Math.max(1, Math.ceil((current - target) / step - 1e-9))
  return Math.max(0, round4(current - k * step))
}

function stepUp(current: number, target: number, step: number): number {
  const k = Math.floor((target - current) / step + 1e-9)
  return round4(current + Math.max(0, k) * step)
}

/**
 * Autorregulação pela primeira série: compara as reps feitas com as previstas.
 * O RIR só é anotado depois da última série neste app; na primeira série usamos reps × previsão
 * (na mesma carga e esforço, cada rep a mais ou a menos ≈ 3% de força).
 * Só sugere enquanto há séries por fazer. `noPR`: dia de risco — pode voltar à carga
 * planejada, mas não passar da carga da última vez.
 */
export function firstSetCheck(log: ExerciseLog, prev: ExerciseLog | null, opts: { noPR?: boolean } = {}): FirstSetCheck | null {
  const { def, sets } = log
  // Myo-Reps: as mini-séries usam a mesma carga da ativação (protocolo); isometria não tem carga.
  if (def.type === 'isometric' || def.type === 'myo' || def.equipment === 'bodyweight') return null
  const first = sets[0]
  if (!first?.done || first.load == null || first.load <= 0) return null
  const rest = sets.slice(1).filter((s) => !s.done)
  if (!rest.length) return null
  const step = def.increment > 0 ? def.increment : 0.5
  const load = first.load
  // Você já mudou a carga das próximas: a dica some.
  const pending = (next: number) => rest.some((s) => s.load !== next)

  if (def.type === 'cluster') {
    // Cluster: só dá para ver "mais pesado" (miniblocos incompletos). RIR vem no fim.
    const target = def.miniBlocks.reduce((a, b) => a + b, 0)
    const done = (first.blocks ?? []).reduce((acc, ok, i) => acc + (ok ? (first.blockReps?.[i] ?? def.miniBlocks[i] ?? 0) : 0), 0)
    if (done >= target - 1) return null
    const next = stepDown(load, load, step)
    if (!pending(next)) return null
    return { kind: 'heavier', load: next, predicted: target, reps: done, text: `Saíram ${done} de ${target} reps: hoje está mais pesado. Que tal ${num(next)} kg nas próximas?` }
  }

  const reps = first.reps ?? 0
  const fromPrev = predictAt(prev, load)
  const predicted = Math.min(def.repMax, Math.max(def.repMin, fromPrev ?? Math.round((def.repMin + def.repMax) / 2)))
  // Sem histórico, a faixa é larga: só conta o que sair dela.
  const low = (fromPrev != null ? predicted : def.repMin) - FIRST_SET_MARGIN
  // Mais leve só quando passa com folga do topo da faixa (progressão dupla: aí já é hora de subir).
  const high = def.repMax + FIRST_SET_MARGIN
  const est = e1rm(load, Math.max(1, reps))
  // Nas próximas séries, mira o meio da faixa (com o cansaço das séries, ainda cabe na faixa).
  const aim = Math.round((def.repMin + def.repMax) / 2)

  if (reps <= low) {
    const target = est / (1 + aim / 30)
    const next = stepDown(load, target, step)
    if (!pending(next)) return null
    return {
      kind: 'heavier', load: next, predicted, reps,
      text: `Saíram ${reps} reps (previsto ~${predicted}): hoje está mais pesado. Que tal ${num(next)} kg nas próximas?`,
    }
  }
  if (reps >= high) {
    const target = est / (1 + aim / 30)
    const prevTop = prev ? Math.max(0, ...prev.sets.filter((s) => s.done && s.load != null).map((s) => s.load as number)) : 0
    const ceiling = opts.noPR ? Math.max(prevTop, load) : Infinity
    const next = Math.min(stepUp(load, target, step), ceiling)
    if (next <= load || !pending(next)) return null
    return {
      kind: 'lighter', load: next, predicted, reps,
      text: `Saíram ${reps} reps (previsto ~${predicted}): hoje está mais leve. Pode ir de ${num(next)} kg nas próximas.`,
    }
  }
  return null
}
