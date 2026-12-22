import type { BodyEntry, BodyFatMethod, BodyGoalKind, Settings, Sex } from '../types'
import { BODY_FAT_METHODS, BODY_RANGES, HEIGHT_RANGE, dailySeries, dayStart, weeklyRate, weightTrend, type MeasureKey } from './body'
import type { TrendPoint } from './trend'

/*
 * Composição corporal (0.5): % de gordura estimada pela fita, cintura ÷ altura, massa magra, FFMI,
 * mudança no tempo e alertas. Tudo CALCULADO na hora a partir de `body` e `settings`: nada disto é guardado
 * (não existe método "navy" nos dados), então uma fórmula melhor no futuro não exige migração.
 * O % medido por aparelho (bioimpedância, adipômetro, DEXA) fica sempre em séries separadas, por método:
 * nunca se mistura com a estimativa. Fontes e limites em docs/COMPOSICAO.md.
 */

const DAY = 86_400_000

/** Erro típico (± pontos de %) da fórmula da Marinha contra pesagem hidrostática (Hodgdon e Beckett 1984). */
export const NAVY_ERROR: Record<Sex, number> = { m: 3.5, f: 4 }
/** Erro típico (± pontos de %) de cada método medido. Usado só para a faixa provável. */
export const MEASURED_ERROR: Record<BodyFatMethod, number> = { bioimpedance: 5, caliper: 4, dexa: 2, other: 5 }
/** Abaixo disto, a mudança do % estimado é ruído da fita (≈ 1,5 cm de cintura). */
export const FAT_NOISE_PTS = 2
/** FFMI normalizado acima disto é raro sem anabolizantes: o % provavelmente está subestimado. */
export const FFMI_HIGH = 25
/** Faixa de resultado aceita (fora dela é erro de medida, não um número). */
const FAT_RANGE: [number, number] = [2, 60]

export type FatSource = 'navy' | BodyFatMethod

export interface FatEstimate {
  /** % de gordura (sem arredondar; a tela mostra inteiro com "≈") */
  value: number
  /** Faixa provável: ± o erro típico do método */
  low: number
  high: number
  source: FatSource
  /** Início do dia do registro */
  date: number
}

export type NavyMissing = 'height' | 'sex' | 'neck' | 'waist' | 'hip'
export type NavyResult = { ok: true; value: number; low: number; high: number } | { ok: false; reason: 'missing'; missing: NavyMissing[] } | { ok: false; reason: 'invalid' }

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const inRange = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi
const validHeight = (h: unknown): h is number => finite(h) && inRange(h, HEIGHT_RANGE)

/**
 * % de gordura pela fórmula da Marinha dos EUA (Hodgdon e Beckett, 1984), versão em centímetros:
 * homem: 495 / (1,0324 − 0,19077·log10(cintura − pescoço) + 0,15456·log10(altura)) − 450
 * mulher: 495 / (1,29579 − 0,35004·log10(cintura + quadril − pescoço) + 0,22100·log10(altura)) − 450
 * Cintura na altura do umbigo; resultado com a faixa provável (± erro típico). Dado impossível: 'invalid', nunca um número.
 */
export function navyBodyFat(i: { sex?: Sex; heightCm?: number; waistCm?: number; neckCm?: number; hipCm?: number }): NavyResult {
  const missing: NavyMissing[] = []
  if (i.heightCm == null) missing.push('height')
  if (i.sex == null) missing.push('sex')
  if (i.neckCm == null) missing.push('neck')
  if (i.waistCm == null) missing.push('waist')
  if (i.sex === 'f' && i.hipCm == null) missing.push('hip')
  if (missing.length) return { ok: false, reason: 'missing', missing }
  const { sex, heightCm: h, waistCm: w, neckCm: n, hipCm: hip } = i as Required<typeof i>
  if (!validHeight(h) || !finite(w) || !finite(n) || !inRange(w, BODY_RANGES.waist) || !inRange(n, BODY_RANGES.neck)) return { ok: false, reason: 'invalid' }
  let value: number
  if (sex === 'f') {
    if (!finite(hip) || !inRange(hip, BODY_RANGES.hip) || w + hip - n <= 0) return { ok: false, reason: 'invalid' }
    value = 495 / (1.29579 - 0.35004 * Math.log10(w + hip - n) + 0.221 * Math.log10(h)) - 450
  } else {
    if (w - n <= 0) return { ok: false, reason: 'invalid' }
    value = 495 / (1.0324 - 0.19077 * Math.log10(w - n) + 0.15456 * Math.log10(h)) - 450
  }
  if (!finite(value) || !inRange(value, FAT_RANGE)) return { ok: false, reason: 'invalid' }
  const err = NAVY_ERROR[sex]
  return { ok: true, value, low: Math.max(FAT_RANGE[0], value - err), high: value + err }
}

export type WhtBand = 'healthy' | 'increased' | 'high'
export const WHT_BAND_LABEL: Record<WhtBand, string> = { healthy: 'saudável', increased: 'aumentado', high: 'alto' }

/** Cintura ÷ altura com as faixas do NICE (NG246): < 0,5 saudável · 0,5 a 0,59 aumentado · ≥ 0,6 alto. */
export function waistToHeight(waistCm: number | undefined, heightCm: number | undefined): { value: number; band: WhtBand } | null {
  if (!validHeight(heightCm) || !finite(waistCm) || !inRange(waistCm, BODY_RANGES.waist)) return null
  const value = waistCm / heightCm
  // compara com 2 casas, como o número é mostrado (0,599 aparece "0,60" e é "alto")
  const r = Math.round(value * 100) / 100
  return { value, band: r < 0.5 ? 'healthy' : r < 0.6 ? 'increased' : 'high' }
}

/** Massa gorda e magra (kg) a partir do peso e do %; a faixa vem da faixa do %. */
export function leanMass(weightKg: number, fat: { value: number; low: number; high: number }) {
  return {
    fatKg: (weightKg * fat.value) / 100,
    leanKg: weightKg * (1 - fat.value / 100),
    leanLow: weightKg * (1 - fat.high / 100),
    leanHigh: weightKg * (1 - fat.low / 100),
  }
}

/** FFMI = massa magra ÷ altura² (Kouri e outros, 1995); normalizado para 1,80 m: + 6,1 × (1,8 − altura em m). */
export function ffmi(leanKg: number, heightCm: number) {
  const m = heightCm / 100
  const value = leanKg / (m * m)
  const normalized = value + 6.1 * (1.8 - m)
  return { value, normalized, high: normalized > FFMI_HIGH }
}

export interface CompositionPoint {
  date: number
  fat: FatEstimate
  /** Tendência do peso no dia (pesagem até 7 dias de distância), se houver */
  weight?: number
  leanKg?: number
  leanLow?: number
  leanHigh?: number
  ffmi?: ReturnType<typeof ffmi>
  waistToHeight?: { value: number; band: WhtBand }
}

/** Tendência do peso mais perto de `date` (até 7 dias), ou undefined. */
function weightNear(trend: TrendPoint[], date: number): number | undefined {
  let best: TrendPoint | undefined
  for (const p of trend) if (Math.abs(p.ts - date) <= 7 * DAY && (!best || Math.abs(p.ts - date) < Math.abs(best.ts - date))) best = p
  return best?.v
}

/** Valores de um dia (média se houver dois registros) para as medidas pedidas. */
function byDay(body: BodyEntry[], keys: MeasureKey[]): Map<number, Partial<Record<MeasureKey, number>>> {
  const out = new Map<number, Partial<Record<MeasureKey, number>>>()
  for (const k of keys)
    for (const p of dailySeries(body, k)) {
      const row = out.get(p.ts) ?? {}
      row[k] = p.v
      out.set(p.ts, row)
    }
  return out
}

/**
 * Estimativas pela fita no tempo (só dias com pescoço e cintura, e quadril para mulher), em ordem de data.
 * Sem altura ou sexo em Ajustes: vazio. Cada ponto traz massa magra e FFMI quando há pesagem perto.
 */
export function navySeries(body: BodyEntry[], settings: Pick<Settings, 'heightCm' | 'sex'>): CompositionPoint[] {
  const { heightCm, sex } = settings
  if (!validHeight(heightCm) || !sex) return []
  const trend = weightTrend(dailySeries(body, 'weight'))
  const out: CompositionPoint[] = []
  for (const [date, m] of [...byDay(body, ['neck', 'waist', 'hip']).entries()].sort((a, b) => a[0] - b[0])) {
    const r = navyBodyFat({ sex, heightCm, waistCm: m.waist, neckCm: m.neck, hipCm: m.hip })
    if (!r.ok) continue
    const p: CompositionPoint = { date, fat: { value: r.value, low: r.low, high: r.high, source: 'navy', date } }
    const w = weightNear(trend, date)
    if (w != null) {
      const l = leanMass(w, r)
      Object.assign(p, { weight: w, leanKg: l.leanKg, leanLow: l.leanLow, leanHigh: l.leanHigh, ffmi: ffmi(l.leanKg, heightCm) })
    }
    const wht = waistToHeight(m.waist, heightCm)
    if (wht) p.waistToHeight = wht
    out.push(p)
  }
  return out
}

/** % medido por um método (nunca junto com outro método nem com a estimativa), com a faixa típica do método. */
export function measuredFatSeries(body: BodyEntry[], method: BodyFatMethod): FatEstimate[] {
  const err = MEASURED_ERROR[method]
  return dailySeries(body, 'bodyFat', { method }).map((p) => ({ value: p.v, low: Math.max(FAT_RANGE[0], p.v - err), high: p.v + err, source: method, date: p.ts }))
}

export interface CompositionChange {
  days: number
  from: CompositionPoint
  to: CompositionPoint
  /** Diferença do % estimado (pontos) */
  fatDiff: number
  /** |fatDiff| < 2 pontos: "≈ igual" (ruído da fita) */
  same: boolean
  leanDiff?: number
  whtDiff?: number
}

export interface CompositionNow {
  /** O que falta para estimar pela fita (vazio = dá para estimar, se houver medidas válidas) */
  missing: NavyMissing[]
  /** Última estimativa pela fita até `now` */
  estimate?: CompositionPoint
  /** Última cintura ÷ altura (não precisa de pescoço) */
  waistToHeight?: { value: number; band: WhtBand; date: number }
  /** Mudança desde a estimativa mais antiga nas últimas 12 semanas */
  change?: CompositionChange
  /** Todas as estimativas até `now` (para o gráfico) */
  series: CompositionPoint[]
}

const CHANGE_DAYS = 84

/** O cartão de composição: última estimativa, cintura ÷ altura, mudança em 12 semanas e o que falta. */
export function compositionNow(body: BodyEntry[], settings: Pick<Settings, 'heightCm' | 'sex'>, now: number): CompositionNow {
  const past = body.filter((e) => typeof e.date === 'number' && e.date <= now)
  const last = (k: MeasureKey) => dailySeries(past, k).at(-1)
  const missing: NavyMissing[] = []
  if (!validHeight(settings.heightCm)) missing.push('height')
  if (!settings.sex) missing.push('sex')
  if (!last('neck')) missing.push('neck')
  if (!last('waist')) missing.push('waist')
  if (settings.sex === 'f' && !last('hip')) missing.push('hip')

  const series = navySeries(past, settings)
  const out: CompositionNow = { missing, series }
  const w = last('waist')
  const wht = w && waistToHeight(w.v, settings.heightCm)
  if (wht && w) out.waistToHeight = { ...wht, date: w.ts }
  const to = series.at(-1)
  if (!to) return out
  out.estimate = to
  const from = series.find((p) => p.date >= dayStart(now) - CHANGE_DAYS * DAY)
  if (from && from !== to) {
    const fatDiff = to.fat.value - from.fat.value
    const change: CompositionChange = { days: Math.round((to.date - from.date) / DAY), from, to, fatDiff, same: Math.abs(fatDiff) < FAT_NOISE_PTS }
    if (from.leanKg != null && to.leanKg != null) change.leanDiff = to.leanKg - from.leanKg
    if (from.waistToHeight && to.waistToHeight) change.whtDiff = to.waistToHeight.value - from.waistToHeight.value
    out.change = change
  }
  return out
}

// ---------- Alertas ----------

export type BodyAlertId = 'leanLoss' | 'waistUp' | 'fastLoss' | 'fastGain' | 'oddMeasure' | 'recomp'

export interface BodyAlert {
  id: BodyAlertId
  /** attention = vale olhar (texto + ícone, sem cor de alarme); good = boa notícia; info = qualidade do dado */
  tone: 'attention' | 'good' | 'info'
  title: string
  /** Texto para a tela */
  text: string
  /** Frase curta para o Coach ("- Alertas do app: ...") */
  coach: string
}

const ALERT_DAYS = 63 // ~8 semanas (com 1 semana de folga para medidas a cada 2–4 semanas)
const MIN_SPAN_DAYS = 14
export const MAX_ALERTS = 3

interface WindowChange {
  first: number
  last: number
  diff: number
  firstDate: number
  lastDate: number
}

/** Primeira e última medida dentro de `days` dias até `now` (2 medidas, com pelo menos 14 dias entre elas). */
function windowChange(body: BodyEntry[], key: MeasureKey, now: number, days: number, minSpan = MIN_SPAN_DAYS): WindowChange | null {
  const from = dayStart(now) - days * DAY
  const s = dailySeries(body, key).filter((p) => p.ts >= from && p.ts <= now)
  if (s.length < 2) return null
  const a = s[0]
  const b = s[s.length - 1]
  if ((b.ts - a.ts) / DAY < minSpan) return null
  return { first: a.v, last: b.v, diff: b.v - a.v, firstDate: a.ts, lastDate: b.ts }
}

/** Número com até `d` casas, vírgula e sinal "−" (unicode) para negativos. */
export function fmtNum(v: number, d = 1, plus = false): string {
  const r = Math.round(Math.abs(v) * 10 ** d) / 10 ** d
  const s = String(r).replace('.', ',')
  if (r === 0) return '0'
  return v < 0 ? `−${s}` : plus ? `+${s}` : s
}
const cm = (v: number) => `${fmtNum(v, 1, true)} cm`

const LIMB_LABEL: Partial<Record<MeasureKey, string>> = { arm: 'braço', thigh: 'coxa', chest: 'peito' }

/**
 * Alertas e boas notícias do corpo (no máximo 3, por ordem de importância). Só informam: não mudam nada.
 * - leanLoss: peso caindo (≥ 0,5%/sem) com braço ou coxa caindo 1 cm ou mais em ~8 semanas → possível perda de massa magra;
 * - waistUp: no ganho (peso subindo ou meta "ganhar"), cintura +1,5 cm ou mais e mais que o dobro do braço e mais que o peito;
 * - fastLoss / fastGain: ritmo de 4 semanas abaixo de −1% ou acima de +0,5% do peso por semana;
 * - oddMeasure: uma circunferência mudou mais de 3 cm em até 7 dias (confira onde passou a fita);
 * - recomp: peso estável (±0,25%/sem), cintura −1,5 cm ou mais e braço mantido (≥ −0,5 cm).
 */
export function bodyAlerts(body: BodyEntry[], settings: Pick<Settings, 'bodyGoal'>, now: number): BodyAlert[] {
  const out: BodyAlert[] = []
  const rate = weeklyRate(dailySeries(body, 'weight'), now)
  const pct = rate?.pctPerWeek
  const ch = (k: MeasureKey) => windowChange(body, k, now, ALERT_DAYS)
  const waist = ch('waist')
  const arm = ch('arm')
  const thigh = ch('thigh')
  const chest = ch('chest')
  const pctTxt = pct != null ? `${fmtNum(pct, 2, true)}%/semana` : ''

  const shrinking = ([['arm', arm], ['thigh', thigh]] as const).filter(([, c]) => c && c.diff <= -1)
  if (pct != null && pct <= -0.5 && shrinking.length) {
    const what = shrinking.map(([k, c]) => `${LIMB_LABEL[k]} ${cm(c!.diff)}`).join(', ')
    out.push({
      id: 'leanLoss',
      tone: 'attention',
      title: 'Peso caindo com braço ou coxa menores',
      text: `O peso está caindo ${fmtNum(pct, 2)}% por semana e, em ~8 semanas, ${what}. Pode ser perda de massa magra, não só de gordura. Perder até 1% do peso por semana, com proteína e treino pesado mantidos, preserva melhor o músculo.`,
      coach: `peso caindo (${pctTxt}) com ${what} em ~8 semanas: possível perda de massa magra`,
    })
  }
  const gaining = (pct != null && pct > 0.1) || settings.bodyGoal?.kind === 'gain'
  if (gaining && waist && waist.diff >= 1.5 && waist.diff > 2 * (arm?.diff ?? 0) && (!chest || waist.diff > chest.diff)) {
    const others = [arm && `braço ${cm(arm.diff)}`, chest && `peito ${cm(chest.diff)}`].filter(Boolean).join(' e ')
    out.push({
      id: 'waistUp',
      tone: 'attention',
      title: 'Cintura subindo mais que o resto',
      text: `Em ~8 semanas a cintura subiu ${fmtNum(waist.diff)} cm${others ? ` e ${others}` : ''}. Sinal de que parte do ganho está vindo como gordura. Se o objetivo é ganhar massa, um ritmo de peso um pouco mais lento costuma ajudar.`,
      coach: `cintura subindo mais que braço e peito (cintura ${cm(waist.diff)}${others ? `, ${others}` : ''} em ~8 semanas)`,
    })
  }
  if (pct != null && pct < -1 && !out.some((a) => a.id === 'leanLoss'))
    out.push({
      id: 'fastLoss',
      tone: 'attention',
      title: 'Perda de peso rápida',
      text: `O peso está caindo ${fmtNum(pct, 2)}% por semana nas últimas 4 semanas. Acima de 1% por semana aumenta o risco de perder massa magra e força.`,
      coach: `perda de peso acima de 1% do peso por semana nas últimas 4 semanas (${pctTxt})`,
    })
  if (pct != null && pct > 0.5)
    out.push({
      id: 'fastGain',
      tone: 'attention',
      title: 'Ganho de peso rápido',
      text: `O peso está subindo ${fmtNum(pct, 2)}% por semana nas últimas 4 semanas. Acima de 0,5% por semana, boa parte do ganho tende a ser gordura.`,
      coach: `ganho de peso acima de 0,5% do peso por semana nas últimas 4 semanas (${pctTxt})`,
    })
  const odd = oddMeasure(body, now)
  if (odd) {
    const label = MEASURE_LABEL[odd.key]
    out.push({
      id: 'oddMeasure',
      tone: 'info',
      title: 'Confira uma medida',
      text: `${label} mudou ${fmtNum(Math.abs(odd.diff))} cm em ${odd.days} ${odd.days === 1 ? 'dia' : 'dias'}. O corpo não muda tanto assim: confira se mediu no mesmo lugar e do mesmo jeito (veja Como medir).`,
      coach: `medida estranha: ${label.toLowerCase()} ${cm(odd.diff)} em ${odd.days} dias (provável erro de fita)`,
    })
  }
  if (pct != null && Math.abs(pct) <= 0.25 && waist && waist.diff <= -1.5 && arm && arm.diff >= -0.5)
    out.push({
      id: 'recomp',
      tone: 'good',
      title: 'Sinal de recomposição',
      text: `Peso estável, cintura ${cm(waist.diff)} e braço ${cm(arm.diff)} em ~8 semanas: menos gordura com a mesma massa (ou mais).`,
      coach: `recomposição: peso estável, cintura ${cm(waist.diff)} e braço ${cm(arm.diff)} em ~8 semanas`,
    })
  return out.slice(0, MAX_ALERTS)
}

const MEASURE_LABEL: Record<MeasureKey, string> = {
  neck: 'Pescoço',
  shoulders: 'Ombros',
  chest: 'Peito',
  waist: 'Cintura',
  hip: 'Quadril',
  arm: 'Braço',
  forearm: 'Antebraço',
  thigh: 'Coxa',
  calf: 'Panturrilha',
}

/** A maior mudança de mais de 3 cm entre duas medidas seguidas com até 7 dias entre elas, nas últimas ~8 semanas. */
function oddMeasure(body: BodyEntry[], now: number): { key: MeasureKey; diff: number; days: number } | null {
  const from = dayStart(now) - ALERT_DAYS * DAY
  let best: { key: MeasureKey; diff: number; days: number } | null = null
  for (const key of Object.keys(MEASURE_LABEL) as MeasureKey[]) {
    const s = dailySeries(body, key).filter((p) => p.ts >= from && p.ts <= now)
    for (let i = 1; i < s.length; i++) {
      const days = Math.round((s[i].ts - s[i - 1].ts) / DAY)
      const diff = s[i].v - s[i - 1].v
      if (days <= 7 && Math.abs(diff) > 3 && (!best || Math.abs(diff) > Math.abs(best.diff))) best = { key, diff, days }
    }
  }
  return best
}

// ---------- Fatos para o Coach (tipo "corpo", gymcoach/docs/CONTRATO-TIPOS.md) ----------

export interface BodyCompositionFacts {
  /** Data das contas */
  now: number
  goal: BodyGoalKind | null
  /** Média de 7 dias das pesagens: hoje e 4, 8 e 12 semanas antes (sem pesagem na semana: ausente) */
  weightAvg: { now?: number; w4?: number; w8?: number; w12?: number }
  rate4?: { kgPerWeek: number; pctPerWeek: number }
  rate12?: { kgPerWeek: number; pctPerWeek: number }
  /** Pesagens nas últimas 4 semanas */
  weighings4: number
  /** O app só oferece a análise com 3+ pesagens em 4 semanas */
  canAnalyze: boolean
  /** Medidas com 2+ registros nas últimas 12 semanas (ordem do contrato) */
  measures: { key: MeasureKey; label: string; first: number; last: number; diff: number }[]
  waistToHeight?: { value: number; band: WhtBand }
  /** % de gordura: a estimativa pela fita; sem ela, o último % medido (com o método). Nunca mistura na comparação. */
  bodyFat?: FatEstimate & { previous?: { value: number; date: number } }
  lean?: { kg: number; ffmiNormalized?: number }
  alerts: BodyAlert[]
}

const FACT_MEASURES: MeasureKey[] = ['waist', 'chest', 'arm', 'thigh', 'hip', 'neck']

/** Média das pesagens nos 7 dias que terminam em `end` (início do dia), ou undefined. */
function avg7(points: TrendPoint[], end: number): number | undefined {
  const win = points.filter((p) => p.ts <= end && p.ts > end - 7 * DAY)
  return win.length ? win.reduce((a, p) => a + p.v, 0) / win.length : undefined
}

const rateBetween = (a: number | undefined, b: number | undefined, weeks: number) =>
  a != null && b != null ? { kgPerWeek: (a - b) / weeks, pctPerWeek: ((a - b) / weeks / b) * 100 } : undefined

/** Fatos do corpo para a análise "corpo" do Coach. Função pura: a frente do Coach monta o texto com `bodyFactLines`. */
export function bodyCompositionFacts(body: BodyEntry[], settings: Pick<Settings, 'heightCm' | 'sex' | 'bodyGoal'>, now: number): BodyCompositionFacts {
  const past = body.filter((e) => typeof e.date === 'number' && e.date <= now)
  const today = dayStart(now)
  const weights = dailySeries(past, 'weight')
  const at = (weeks: number) => avg7(weights, today - weeks * 7 * DAY)
  const weightAvg = { now: at(0), w4: at(4), w8: at(8), w12: at(12) }
  const weighings4 = weights.filter((p) => p.ts >= today - 28 * DAY).length
  const facts: BodyCompositionFacts = {
    now,
    goal: settings.bodyGoal?.kind ?? null,
    weightAvg,
    weighings4,
    canAnalyze: weighings4 >= 3,
    measures: [],
    alerts: bodyAlerts(past, settings, now),
  }
  const r4 = rateBetween(weightAvg.now, weightAvg.w4, 4)
  const r12 = rateBetween(weightAvg.now, weightAvg.w12, 12)
  if (r4) facts.rate4 = r4
  if (r12) facts.rate12 = r12

  for (const key of FACT_MEASURES) {
    const c = windowChange(past, key, now, CHANGE_DAYS, 1)
    if (c) facts.measures.push({ key, label: MEASURE_LABEL[key].toLowerCase(), first: c.first, last: c.last, diff: c.diff })
  }

  const comp = compositionNow(past, settings, now)
  if (comp.waistToHeight) facts.waistToHeight = { value: comp.waistToHeight.value, band: comp.waistToHeight.band }

  let fat: BodyCompositionFacts['bodyFat']
  let weightAtFat: number | undefined
  const prevOf = <T extends { date: number }>(list: T[], last: T) => {
    const earlier = list.filter((p) => p.date < last.date)
    const target = last.date - CHANGE_DAYS * DAY
    return earlier.length ? earlier.reduce((b, p) => (Math.abs(p.date - target) < Math.abs(b.date - target) ? p : b)) : undefined
  }
  if (comp.estimate) {
    const prev = prevOf(comp.series, comp.estimate)
    fat = { ...comp.estimate.fat, ...(prev ? { previous: { value: prev.fat.value, date: prev.date } } : {}) }
    weightAtFat = comp.estimate.weight
  } else {
    // sem fita: o último % medido (qualquer método), comparado só com o mesmo método
    const lastMeasured = BODY_FAT_METHODS.map((m) => measuredFatSeries(past, m.value).at(-1))
      .filter((x): x is FatEstimate => !!x)
      .sort((a, b) => b.date - a.date)[0]
    if (lastMeasured) {
      const series = measuredFatSeries(past, lastMeasured.source as BodyFatMethod)
      const prev = prevOf(series, lastMeasured)
      fat = { ...lastMeasured, ...(prev ? { previous: { value: prev.value, date: prev.date } } : {}) }
      weightAtFat = weightNear(weightTrend(weights), lastMeasured.date)
    }
  }
  if (fat) {
    facts.bodyFat = fat
    if (weightAtFat != null) {
      const l = leanMass(weightAtFat, fat)
      facts.lean = { kg: l.leanKg }
      if (validHeight(settings.heightCm)) facts.lean.ffmiNormalized = ffmi(l.leanKg, settings.heightCm).normalized
    }
  }
  return facts
}

const GOAL_LINE: Record<BodyGoalKind | 'none', string> = {
  gain: 'ganhar massa (faixa do app: +0,25 a +0,5% do peso por semana)',
  maintain: 'manter/recompor (faixa do app: ±0,25% do peso por semana)',
  lose: 'perder gordura (faixa do app: −0,5 a −1% do peso por semana)',
  none: 'não informado',
}
export const FAT_SOURCE_LABEL: Record<FatSource, string> = {
  navy: 'fita, fórmula da Marinha dos EUA',
  bioimpedance: 'bioimpedância, medida por aparelho',
  caliper: 'adipômetro (dobras cutâneas)',
  dexa: 'DEXA',
  other: 'outro método',
}
const ddmm = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const int = (v: number) => String(Math.round(v))

/**
 * Linhas "- ..." do corpo no formato do contrato (seção "# Fatos calculados pelo app" do tipo "corpo").
 * Só as linhas do corpo: as de treino, check-in, pausa e lesão são da frente do Coach. Nunca leva a altura em cm.
 */
export function bodyFactLines(f: BodyCompositionFacts): string[] {
  const out = [`- Objetivo: ${GOAL_LINE[f.goal ?? 'none']}.`]
  const w = f.weightAvg
  const avgs = [
    w.now != null && `${fmtNum(w.now)} kg hoje`,
    w.w4 != null && `${fmtNum(w.w4)} kg há 4 semanas`,
    w.w8 != null && `${fmtNum(w.w8)} kg há 8 semanas`,
    w.w12 != null && `${fmtNum(w.w12)} kg há 12 semanas`,
  ].filter(Boolean)
  out.push(`- Peso (média de 7 dias): ${avgs.length ? avgs.join('; ') : 'sem pesagens nas últimas 12 semanas'}.`)
  const rate = (r: { kgPerWeek: number; pctPerWeek: number }, weeks: number) =>
    `${fmtNum(r.kgPerWeek, 2, true)} kg/semana (${fmtNum(r.pctPerWeek, 2, true)}%/semana) nas últimas ${weeks} semanas`
  const rates = [f.rate4 && rate(f.rate4, 4), f.rate12 && rate(f.rate12, 12)].filter(Boolean)
  if (rates.length) out.push(`- Ritmo do peso: ${rates.join('; ')}.`)
  out.push(`- Pesagens: ${f.weighings4} nas últimas 4 semanas.`)
  if (f.measures.length)
    out.push(
      `- Medidas (primeira → última nas últimas 12 semanas, em cm): ${f.measures
        .map((m) => `${m.label} ${fmtNum(m.first)} → ${fmtNum(m.last)} (${fmtNum(m.diff, 1, true)})`)
        .join(' · ')}.`,
    )
  if (f.waistToHeight)
    out.push(`- Cintura/altura: ${f.waistToHeight.value.toFixed(2).replace('.', ',')} (NICE: abaixo de 0,5 saudável; 0,5 a 0,59 aumentado; 0,6 ou mais alto).`)
  if (f.bodyFat) {
    const b = f.bodyFat
    const prev = b.previous ? ` Anterior pelo mesmo método: ≈ ${int(b.previous.value)}% em ${ddmm(b.previous.date)}.` : ''
    out.push(`- Gordura estimada: ≈ ${int(b.value)}% (${FAT_SOURCE_LABEL[b.source]}; faixa provável ${int(b.low)}–${int(b.high)}%; medida em ${ddmm(b.date)}).${prev}`)
  }
  if (f.lean) out.push(`- Massa magra estimada: ≈ ${fmtNum(f.lean.kg)} kg${f.lean.ffmiNormalized != null ? `; FFMI normalizado ≈ ${fmtNum(f.lean.ffmiNormalized)}` : ''}.`)
  if (f.alerts.length) out.push(`- Alertas do app: ${f.alerts.map((a) => a.coach).join('; ')}.`)
  return out
}
