import type { BodyEntry, BodyFatMethod, BodyGoal } from '../types'
import type { TrendPoint } from './trend'

/*
 * Peso e medidas do corpo: contas puras (sem tela). Regras e fontes em docs/DECISOES.md (21/12/2026) e no "Como medir".
 * Valores estranhos nos dados (texto, NaN, fora da faixa) são ignorados aqui, nunca apagados.
 */

const DAY = 86_400_000

export type MeasureKey = 'neck' | 'shoulders' | 'chest' | 'waist' | 'hip' | 'arm' | 'forearm' | 'thigh' | 'calf'
export type BodyMetric = 'weight' | MeasureKey | 'bodyFat'

export interface MeasureInfo {
  key: MeasureKey
  label: string
  group: 'trunk' | 'limbs'
  /** Onde passar a fita (protocolo "Como medir") */
  how: string
}

/** Medidas na ordem do formulário: tronco de cima para baixo, depois membros. */
export const MEASURES: MeasureInfo[] = [
  { key: 'neck', label: 'Pescoço', group: 'trunk', how: 'Logo abaixo do pomo de adão, a fita um pouco inclinada para baixo na frente.' },
  { key: 'shoulders', label: 'Ombros', group: 'trunk', how: 'A maior volta passando pelos deltoides, braços soltos ao lado, no fim de uma expiração normal.' },
  { key: 'chest', label: 'Peito', group: 'trunk', how: 'Na linha dos mamilos, braços soltos, no fim de uma expiração normal.' },
  { key: 'waist', label: 'Cintura', group: 'trunk', how: 'Na altura do umbigo (não na parte mais fina), barriga relaxada, no fim de uma expiração normal.' },
  { key: 'hip', label: 'Quadril', group: 'trunk', how: 'A maior volta dos glúteos, pés juntos.' },
  { key: 'arm', label: 'Braço', group: 'limbs', how: 'Contraído (cotovelo a 90°, punho fechado), na maior volta.' },
  { key: 'forearm', label: 'Antebraço', group: 'limbs', how: 'A maior volta, braço esticado, mão aberta e relaxada.' },
  { key: 'thigh', label: 'Coxa', group: 'limbs', how: 'No meio, entre a dobra da virilha e a patela, peso nas duas pernas.' },
  { key: 'calf', label: 'Panturrilha', group: 'limbs', how: 'A maior volta, de pé, peso nas duas pernas.' },
]

export const BODY_FAT_METHODS: { value: BodyFatMethod; label: string }[] = [
  { value: 'bioimpedance', label: 'Bioimpedância' },
  { value: 'caliper', label: 'Adipômetro' },
  { value: 'dexa', label: 'DEXA' },
  { value: 'other', label: 'Outro' },
]

/** Faixas aceitas (fora delas o valor é erro de digitação). */
export const BODY_RANGES: Record<BodyMetric, [number, number]> = {
  weight: [20, 400],
  neck: [20, 80],
  shoulders: [60, 200],
  chest: [50, 200],
  waist: [40, 200],
  hip: [50, 200],
  arm: [15, 80],
  forearm: [15, 60],
  thigh: [25, 120],
  calf: [20, 80],
  bodyFat: [2, 70],
}
export const HEIGHT_RANGE: [number, number] = [100, 250]

export const unitOf = (key: BodyMetric) => (key === 'weight' ? 'kg' : key === 'bodyFat' ? '%' : 'cm')

const valid = (key: BodyMetric, v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= BODY_RANGES[key][0] && v <= BODY_RANGES[key][1]

/** Início do dia na hora local (ms). */
export function dayStart(ts: number) {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

const round1 = (v: number) => Math.round(v * 10) / 10

/**
 * Uma série com um ponto por dia (média, se houver dois registros no mesmo dia), em ordem de data.
 * Registros sem o campo ou com valor inválido ficam de fora. `bodyFat` só de um método (sem método = 'other').
 */
export function dailySeries(body: BodyEntry[], key: BodyMetric, opts: { method?: BodyFatMethod } = {}): TrendPoint[] {
  const byDay = new Map<number, number[]>()
  for (const e of body) {
    const v = e[key]
    if (!valid(key, v) || typeof e.date !== 'number') continue
    if (key === 'bodyFat' && opts.method && (e.bodyFatMethod ?? 'other') !== opts.method) continue
    const day = dayStart(e.date)
    byDay.set(day, [...(byDay.get(day) ?? []), v])
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).map(([ts, vs]) => ({ ts, v: vs.reduce((a, b) => a + b, 0) / vs.length }))
}

/** Dias inteiros entre dois inícios de dia (o horário de verão muda 1 hora, não o dia). */
const daysBetween = (a: number, b: number) => Math.max(1, Math.round((b - a) / DAY))

/**
 * Tendência do peso: média móvel exponencial que respeita o tempo entre pesagens
 * (The Hacker's Diet). A cada pesagem: tendência += (1 − (1 − α)^dias) × (peso − tendência), α = 10% por dia.
 * Pesando todo dia, um dia fora do normal move a tendência só 10% da diferença; depois de uma semana sem pesar,
 * a pesagem nova vale ~52%. Sem arredondar (a tela arredonda).
 */
export function weightTrend(points: TrendPoint[], alphaPerDay = 0.1): TrendPoint[] {
  const out: TrendPoint[] = []
  let t = 0
  points.forEach((p, i) => {
    if (i === 0) t = p.v
    else t += (1 - (1 - alphaPerDay) ** daysBetween(points[i - 1].ts, p.ts)) * (p.v - t)
    out.push({ ts: p.ts, v: t })
  })
  return out
}

export interface WeeklyRate {
  kgPerWeek: number
  /** % do peso por semana (sobre o peso da reta no fim da janela) */
  pctPerWeek: number
  /** Pesagens usadas */
  n: number
  /** Dias entre a primeira e a última pesagem usadas */
  spanDays: number
}

/** Mínimo para calcular o ritmo: 4 pesagens cobrindo 10 dias. */
export const RATE_MIN_POINTS = 4
export const RATE_MIN_SPAN_DAYS = 10

/**
 * Ritmo do peso: inclinação (mínimos quadrados) das pesagens de `days` dias até `now`.
 * null com menos de 4 pesagens ou se elas cobrem menos de 10 dias.
 */
export function weeklyRate(points: TrendPoint[], now: number, days = 28): WeeklyRate | null {
  const from = now - days * DAY
  const win = points.filter((p) => p.ts >= from && p.ts <= now)
  if (win.length < RATE_MIN_POINTS) return null
  const spanDays = Math.round((win[win.length - 1].ts - win[0].ts) / DAY)
  if (spanDays < RATE_MIN_SPAN_DAYS) return null
  const xs = win.map((p) => (p.ts - win[0].ts) / DAY)
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = win.reduce((a, p) => a + p.v, 0) / win.length
  let sxy = 0
  let sxx = 0
  xs.forEach((x, i) => {
    sxy += (x - mx) * (win[i].v - my)
    sxx += (x - mx) ** 2
  })
  const perDay = sxy / sxx
  const end = my + perDay * (xs[xs.length - 1] - mx)
  return { kgPerWeek: perDay * 7, pctPerWeek: ((perDay * 7) / end) * 100, n: win.length, spanDays }
}

/** O que falta para calcular o ritmo (null se já dá). */
export function rateHint(points: TrendPoint[], now: number, days = 28): string | null {
  const win = points.filter((p) => p.ts >= now - days * DAY && p.ts <= now)
  if (!win.length) return `pese pelo menos ${RATE_MIN_POINTS} vezes em ${RATE_MIN_SPAN_DAYS} dias para calcular`
  const more = RATE_MIN_POINTS - win.length
  if (more > 0) return `pese mais ${more} ${more === 1 ? 'vez' : 'vezes'} para calcular`
  const span = Math.round((win[win.length - 1].ts - win[0].ts) / DAY)
  if (span < RATE_MIN_SPAN_DAYS) return `as pesagens precisam cobrir ${RATE_MIN_SPAN_DAYS} dias (faltam ${RATE_MIN_SPAN_DAYS - span})`
  return null
}

export type GoalState = 'on' | 'fast' | 'slow' | 'wrongWay' | 'noData'

export const GOAL_KIND_LABEL = { gain: 'Ganhar', maintain: 'Manter', lose: 'Perder' } as const

/** Rótulo da situação da meta (manter fora da faixa diz para que lado). */
export function goalStateLabel(kind: BodyGoal['kind'], s: { state: GoalState; direction?: 'up' | 'down' }): string {
  if (s.state === 'noData') return 'Sem ritmo ainda'
  if (s.state === 'on') return 'No ritmo'
  if (kind === 'maintain') return s.direction === 'down' ? 'Fora da faixa: descendo' : 'Fora da faixa: subindo'
  return s.state === 'fast' ? 'Rápido demais' : s.state === 'slow' ? 'Devagar' : 'Ao contrário da meta'
}

/** Ritmos oferecidos na meta (% do peso por semana) e o padrão de cada uma. */
export const GOAL_RATES: Record<'gain' | 'lose', { value: number; label: string }[]> = {
  gain: [
    { value: 0.25, label: '0,25%/sem: devagar, menos gordura' },
    { value: 0.5, label: '0,5%/sem' },
  ],
  lose: [
    { value: 0.5, label: '0,5%/sem: preserva músculo' },
    { value: 0.75, label: '0,75%/sem' },
    { value: 1, label: '1%/sem: o máximo' },
  ],
}
/** Manter: ±0,2% por semana ainda é "manter" */
export const MAINTAIN_BAND = 0.2

/**
 * Situação do ritmo atual em relação à meta. A faixa (em %/semana, com sinal) é alvo × 0,5 a alvo × 1,5;
 * manter é ±0,2%. Menos de 0,1%/sem para o lado errado é ruído: conta como "devagar".
 */
export function goalStatus(
  goal: BodyGoal,
  rate: WeeklyRate | null,
): { state: GoalState; band: [number, number]; direction?: 'up' | 'down' } {
  const r = Math.abs(goal.ratePct)
  const sign = goal.kind === 'lose' ? -1 : 1
  const band: [number, number] =
    goal.kind === 'maintain' ? [-MAINTAIN_BAND, MAINTAIN_BAND] : sign > 0 ? [r * 0.5, r * 1.5] : [-r * 1.5, -r * 0.5]
  if (!rate) return { state: 'noData', band }
  const pct = rate.pctPerWeek
  const direction = pct > 0 ? 'up' : pct < 0 ? 'down' : undefined
  if (goal.kind === 'maintain') return { state: Math.abs(pct) <= MAINTAIN_BAND + 1e-9 ? 'on' : 'fast', band, direction }
  const s = pct * sign
  if (s < -0.1) return { state: 'wrongWay', band, direction }
  if (s < r * 0.5) return { state: 'slow', band, direction }
  if (s > r * 1.5) return { state: 'fast', band, direction }
  return { state: 'on', band, direction }
}

/** Semanas até o peso-alvo no ritmo atual (0 se já chegou; null sem alvo, parado ou indo para o outro lado). */
export function weeksToTarget(goal: BodyGoal, trendNow: number, kgPerWeek: number): number | null {
  if (goal.targetWeight == null) return null
  const left = goal.targetWeight - trendNow
  if (Math.abs(left) < 0.1) return 0
  if (kgPerWeek === 0 || Math.sign(kgPerWeek) !== Math.sign(left)) return null
  return left / kgPerWeek
}

/**
 * Confere um valor digitado: fora da faixa = erro (não salva); longe da referência = "Confere?" (salva no 2º toque).
 * Referência: tendência do peso (> 3%), última medida (> 5%) ou último % de gordura (> 5 pontos).
 */
export function checkBodyValue(key: BodyMetric, value: number, ref?: number): { ok: false; error: string } | { ok: true; suspect: boolean } {
  const [min, max] = BODY_RANGES[key]
  if (!Number.isFinite(value) || value < min || value > max) return { ok: false, error: `Use de ${min} a ${max} ${unitOf(key)}` }
  if (ref == null || !Number.isFinite(ref) || ref <= 0) return { ok: true, suspect: false }
  const far = key === 'bodyFat' ? Math.abs(value - ref) > 5 : Math.abs(value - ref) / ref > (key === 'weight' ? 0.03 : 0.05)
  return { ok: true, suspect: far }
}

/** Referências do "Confere?" no formulário: tendência do peso e último valor de cada medida, sem o próprio registro. */
export function refValues(body: BodyEntry[], exceptId?: string): Partial<Record<BodyMetric, number>> {
  const others = body.filter((e) => e.id !== exceptId)
  const out: Partial<Record<BodyMetric, number>> = {}
  const w = weightTrend(dailySeries(others, 'weight')).at(-1)
  if (w) out.weight = w.v
  for (const k of [...MEASURES.map((m) => m.key), 'bodyFat'] as const) {
    const last = dailySeries(others, k).at(-1)
    if (last) out[k] = last.v
  }
  return out
}

/** Abaixo disto a diferença de uma medida com fita é ruído (aparece "=") */
export const TAPE_NOISE_CM = 0.5

export interface MeasureChange {
  last: number
  lastDate: number
  prev?: number
  prevDate?: number
  /** last − prev, arredondado a 0,1 */
  diff?: number
  /** |diff| < 0,5 cm: igual (ruído de fita) */
  same?: boolean
}

/** Variação de uma medida: a última (até `now`) menos a mais próxima de `days` dias antes (Infinity = a primeira). */
export function measureChange(body: BodyEntry[], key: MeasureKey | 'bodyFat', now: number, days: number, method?: BodyFatMethod): MeasureChange | null {
  const s = dailySeries(body, key, { method }).filter((p) => p.ts <= now)
  const last = s.at(-1)
  if (!last) return null
  const before = s.slice(0, -1)
  if (!before.length) return { last: last.v, lastDate: last.ts }
  const target = last.ts - days * DAY
  const prev = Number.isFinite(target) ? before.reduce((b, p) => (Math.abs(p.ts - target) < Math.abs(b.ts - target) ? p : b)) : before[0]
  const diff = round1(last.v - prev.v)
  return { last: last.v, lastDate: last.ts, prev: prev.v, prevDate: prev.ts, diff, same: Math.abs(diff) < TAPE_NOISE_CM }
}

/**
 * Lê o peso do texto copiado do app Saúde (atalho "Peso para GymApp").
 * Ignora datas e horas ("20/12", "2026-12-20", "07:30", "20 de dez."), prefere o número antes de "kg",
 * aceita vírgula ou ponto e arredonda para 0,1. Fora de 20–400 kg: null.
 */
export function parseHealthWeight(text: string): number | null {
  const t = text
    .replace(/\d{4}-\d{1,2}-\d{1,2}/g, ' ')
    .replace(/\d{1,2}\/\d{1,2}(?:\/\d{2,4})?/g, ' ')
    .replace(/\d{1,2}:\d{2}(?::\d{2})?/g, ' ')
    .replace(/\b\d{1,2}\s+de\s+[a-zç]+\.?/gi, ' ')
  const nums = [...t.matchAll(/(?<![\d.,])(\d+(?:[.,]\d+)?)(?![\d])(\s*kg)?/gi)].map((m) => ({
    v: parseFloat(m[1].replace(',', '.')),
    kg: !!m[2],
  }))
  const ok = (v: number) => v >= BODY_RANGES.weight[0] && v <= BODY_RANGES.weight[1]
  const pick = nums.find((x) => x.kg) ?? nums.find((x) => ok(x.v))
  return pick && ok(pick.v) ? round1(pick.v) : null
}

/** Última pesagem até `now` (média do dia, se houver duas). */
export function latestWeight(body: BodyEntry[], now: number): TrendPoint | null {
  return dailySeries(body, 'weight').filter((p) => p.ts <= now).at(-1) ?? null
}

/** Botões −0,1/+0,1: partem do valor digitado ou, com o campo vazio, da última pesagem. */
export function nudgeWeight(current: number | null, last: number | undefined, delta: number): number | null {
  const base = current ?? last
  return base == null ? null : round1(base + delta)
}

/** Grava o peso do dia: troca o peso do registro desse dia ou cria um novo. Para usar dentro de update(). */
export function setDayWeight(body: BodyEntry[], ts: number, weight: number, newId: () => string) {
  const day = dayStart(ts)
  const e = body.find((x) => dayStart(x.date) === day)
  if (e) e.weight = weight
  else body.push({ id: newId(), date: day, weight })
}

/** Outro registro no mesmo dia (para abrir o de hoje em vez de criar outro, ou avisar ao mudar a data). */
export function sameDayEntry(body: BodyEntry[], ts: number, exceptId?: string): BodyEntry | undefined {
  const day = dayStart(ts)
  return body.find((x) => x.id !== exceptId && dayStart(x.date) === day)
}

export type BodyPeriod = '3m' | '6m' | '1y' | 'all'
export const BODY_PERIODS: { value: BodyPeriod; label: string }[] = [
  { value: '3m', label: '3 meses' },
  { value: '6m', label: '6 meses' },
  { value: '1y', label: '1 ano' },
  { value: 'all', label: 'Tudo' },
]

/** Início do período (início do dia, N meses antes de `now`). */
export function periodStart(now: number, period: BodyPeriod): number {
  if (period === 'all') return -Infinity
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setMonth(d.getMonth() - (period === '3m' ? 3 : period === '6m' ? 6 : 12))
  return d.getTime()
}

const fmtNum = (n: number) => {
  const r = round1(n)
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',')
}
const fmtDay = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** Resumo de uma série para o VoiceOver (o desenho do gráfico fica escondido dele). */
export function seriesSummary(label: string, points: TrendPoint[], unit: string): string {
  if (!points.length) return `${label}: sem registros no período.`
  const a = points[0]
  const b = points[points.length - 1]
  const n = `${points.length} ${points.length === 1 ? 'registro' : 'registros'}`
  if (points.length === 1) return `${label}: ${fmtNum(a.v)} ${unit} em ${fmtDay(a.ts)}; ${n}.`
  return `${label}: de ${fmtNum(a.v)} ${unit} em ${fmtDay(a.ts)} a ${fmtNum(b.v)} ${unit} em ${fmtDay(b.ts)}; ${n}.`
}
