import type { ExerciseLog, LibraryExercise, MovementPattern, Muscle, Session } from '../types'
import { finishedSessions } from '../lib/progress'
import { num } from '../lib/format'
import { trainingBreaks } from './breaks'
import { addDays, dayStart, weekStart } from './dates'
import { exerciseProfile } from './library'
import { MUSCLE_LABEL, MUSCLES } from './muscles'
import { BREAK_DAYS } from './signals'

/*
 * Volume de treino por grupo muscular (séries por semana). Uma regra só para o app inteiro:
 * painel, mapa do corpo, relatórios e o texto do Coach contam séries com `countSets`.
 * Regras e fontes: docs/DECISOES.md (21/12/2026, "Volume por músculo").
 */

const DAY = 86_400_000

/**
 * Quanto uma execução de exercício vale em "séries" para o volume.
 * - Tradicional e Cluster: 1 por série marcada como feita. Série de Cluster incompleta (miniblocos tocados,
 *   mas a série não foi fechada) continua não contando, como sempre foi.
 * - Myo-Reps: ativação = 1 e cada 2 mini-séries = 1.
 * - Isometria: 0 (progride por tempo, não tem equivalência com série).
 * - Bloco de aquecimento: 0.
 */
export function countSets(log: ExerciseLog, block?: { warmup?: boolean }): number {
  if (block?.warmup || log.def.type === 'isometric') return 0
  if (log.def.type === 'myo') {
    const [act, ...minis] = log.sets
    return (act?.done ? 1 : 0) + minis.filter((x) => x.done).length / 2
  }
  return log.sets.filter((x) => x.done).length
}

/** Arredonda para 0,5 (o número que aparece na tela e vai para o Coach). */
export const roundHalf = (n: number) => Math.round(n * 2) / 2

export interface MuscleSets {
  /** Séries de exercícios em que este é o músculo principal */
  direct: number
  /** Séries de exercícios em que este é secundário (cada uma vale 0,5 no total) */
  indirect: number
  /** direct + indirect × 0,5 */
  total: number
}

const zeroSets = (): MuscleSets => ({ direct: 0, indirect: 0, total: 0 })

/** Séries por músculo nos treinos dados: principal = 1, secundário = 0,5. Exercício fora da biblioteca não conta. */
export function muscleSets(sessions: Session[], library: LibraryExercise[]): Record<Muscle, MuscleSets> {
  const lib = new Map(library.map((e) => [e.id, e]))
  const out = Object.fromEntries(MUSCLES.map((m) => [m, zeroSets()])) as Record<Muscle, MuscleSets>
  for (const s of sessions)
    for (const b of s.blocks)
      for (const e of b.exercises) {
        const info = lib.get(e.exerciseId)
        const n = info ? countSets(e, b) : 0
        if (!info || !n) continue
        out[info.muscle].direct += n
        for (const m of info.secondary) out[m].indirect += n
      }
  for (const m of MUSCLES) out[m].total = out[m].direct + out[m].indirect / 2
  return out
}

// ---------------------------------------------------------------- faixas

/**
 * Faixas de séries por semana por músculo. Mesmos números da base do Coach
 * (gymcoach/conhecimento/volume-semanal.md): < 6 pouco; 6–9 moderado; 10–20 faixa comum; > 20 acima.
 * Fontes: Schoenfeld, Ogborn e Krieger 2017; Baz-Valle et al. 2022; Pelland et al. (dose-resposta).
 * Descrevem quantidade; não são nota nem meta.
 */
export const VOLUME_BANDS = { moderate: 6, common: 10, high: 20 } as const

export type VolumeLevel = 'none' | 'low' | 'moderate' | 'common' | 'high'

export const VOLUME_LEVEL_LABEL: Record<VolumeLevel, string> = {
  none: 'sem séries',
  low: 'pouco',
  moderate: 'moderado',
  common: 'na faixa comum',
  high: 'acima da faixa comum',
}

/** Nível em palavras, a partir do número arredondado que aparece na tela (5,8 aparece "6" e é moderado). */
export function volumeLevel(perWeek: number): VolumeLevel {
  const v = roundHalf(perWeek)
  if (v <= 0) return 'none'
  if (v < VOLUME_BANDS.moderate) return 'low'
  if (v < VOLUME_BANDS.common) return 'moderate'
  if (v <= VOLUME_BANDS.high) return 'common'
  return 'high'
}

/** Nível de cor do mapa (tokens heat-0…5). */
export type HeatLevel = 0 | 1 | 2 | 3 | 4 | 5

/**
 * Cor do mapa: 6 faixas FIXAS (iguais em todo período), cada uma dentro de um nível de `volumeLevel`:
 * 0 · < 6 · 6–9 · 10–14 · 15–20 · > 20. A faixa comum (10–20) ganha duas cores para mostrar onde você está nela.
 */
export function heatLevel(perWeek: number): HeatLevel {
  const v = roundHalf(perWeek)
  if (v <= 0) return 0
  if (v < VOLUME_BANDS.moderate) return 1
  if (v < VOLUME_BANDS.common) return 2
  if (v < 15) return 3
  if (v <= VOLUME_BANDS.high) return 4
  return 5
}

export const HEAT_LEGEND: { level: HeatLevel; label: string }[] = [
  { level: 0, label: '0' },
  { level: 1, label: '< 6' },
  { level: 2, label: '6–9' },
  { level: 3, label: '10–14' },
  { level: 4, label: '15–20' },
  { level: 5, label: '> 20' },
]

// ---------------------------------------------------------------- períodos

export type VolumePeriod = 'week' | 'month' | 'year' | 'all'

/**
 * Semanas em cada período. Semana = os últimos 7 dias; nos outros, semanas COMPLETAS de segunda a domingo
 * (as mesmas barras do detalhe do músculo). "Tudo" = desde a semana do primeiro treino.
 */
export const PERIOD_WEEKS: Record<Exclude<VolumePeriod, 'all'>, number> = { week: 1, month: 4, year: 52 }

export interface MuscleSource {
  exerciseId: string
  name: string
  /** Séries no período em que o exercício tem este músculo como principal */
  direct: number
  /** ... como secundário */
  indirect: number
}

export interface MuscleRow extends MuscleSets {
  muscle: Muscle
  /** Média de séries por semana (total ÷ semanas com treino) */
  perWeek: number
  level: VolumeLevel
  heat: HeatLevel
  /** Dias diferentes em que o músculo recebeu séries no período */
  days: number
  daysPerWeek: number
  /** Último treino do período com séries para este músculo */
  lastAt?: number
  /** Exercícios que deram o volume, do que mais deu para o que menos deu */
  sources: MuscleSource[]
}

/** Séries DIRETAS por semana em cada lado. Informativo: não existe proporção ideal comprovada. */
export interface Balance {
  push: number
  pull: number
  upper: number
  lower: number
  front: number
  back: number
}

export interface MuscleVolume {
  period: VolumePeriod
  /** Início (00:00) e fim (00:00 de amanhã) da janela */
  from: number
  to: number
  /** Semanas de 7 dias na janela */
  weeks: number
  /** Semanas com pelo menos um treino finalizado (a média divide por elas) */
  weeksUsed: number
  /** Semanas sem treino, que ficaram fora da média */
  weeksSkipped: number
  rows: Record<Muscle, MuscleRow>
  balance: Balance
}

const UPPER: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps']
const LOWER: Muscle[] = ['quads', 'hamstrings', 'glutes', 'calves']
const BACK: Muscle[] = ['back', 'triceps', 'hamstrings', 'glutes', 'calves']

/** Lado do corpo de uma série direta (frente = peito, bíceps, quadríceps, abdômen). Ombro: padrão "puxar" (crucifixo inverso, face pull) = trás; o resto = frente. */
function side(muscle: Muscle, pattern: MovementPattern): 'front' | 'back' {
  if (muscle === 'shoulders') return pattern === 'pull' ? 'back' : 'front'
  return BACK.includes(muscle) ? 'back' : 'front'
}

/**
 * Volume por músculo no período, em média de séries por semana.
 * Semana = últimos 7 dias (janela móvel: na segunda-feira o treino de sábado ainda aparece).
 * Mês = as 4 últimas semanas completas (segunda a domingo), Ano = 52, Tudo = desde a semana do primeiro treino:
 * a semana em andamento fica de fora para não puxar a média para baixo (ela aparece em Semana). Semanas sem nenhum treino
 * (afastamento, viagem) ficam fora da média, como no painel de sempre.
 */
export function muscleVolume(sessions: Session[], library: LibraryExercise[], period: VolumePeriod, now: number): MuscleVolume {
  const rolling = period === 'week'
  // fim da janela: amanhã 00:00 (Semana) ou a segunda-feira 00:00 desta semana (semanas completas)
  const to = rolling ? addDays(dayStart(now), 1) : weekStart(now)
  const done = finishedSessions(sessions).filter((s) => s.startedAt < to)
  // índice da semana (0 = a mais recente), pelo número de dias (o horário de verão não atrapalha)
  const weekIdx = (ts: number) => Math.floor((Math.round((to - dayStart(ts)) / DAY) - 1) / 7)
  const first = done.at(-1)
  const weeks = period === 'all' ? (first ? weekIdx(first.startedAt) + 1 : 0) : PERIOD_WEEKS[period]
  const from = addDays(to, -7 * weeks)
  const list = done.filter((s) => s.startedAt >= from)

  const lib = new Map(library.map((e) => [e.id, e]))
  const patterns = new Map<string, MovementPattern>()
  const patternOf = (e: LibraryExercise) => {
    let p = patterns.get(e.id)
    if (!p) patterns.set(e.id, (p = exerciseProfile(e).pattern))
    return p
  }

  const rows = Object.fromEntries(
    MUSCLES.map((m) => [m, { muscle: m, ...zeroSets(), perWeek: 0, level: 'none', heat: 0, days: 0, daysPerWeek: 0, sources: [] } as MuscleRow]),
  ) as Record<Muscle, MuscleRow>
  const days = Object.fromEntries(MUSCLES.map((m) => [m, new Set<number>()])) as Record<Muscle, Set<number>>
  const sources = Object.fromEntries(MUSCLES.map((m) => [m, new Map<string, MuscleSource>()])) as Record<Muscle, Map<string, MuscleSource>>
  const balance: Balance = { push: 0, pull: 0, upper: 0, lower: 0, front: 0, back: 0 }
  const used = new Set<number>()

  const touch = (m: Muscle, s: Session, info: LibraryExercise, direct: number, indirect: number) => {
    const r = rows[m]
    r.direct += direct
    r.indirect += indirect
    days[m].add(dayStart(s.startedAt))
    if (r.lastAt == null || s.startedAt > r.lastAt) r.lastAt = s.startedAt
    const src = sources[m].get(info.id) ?? { exerciseId: info.id, name: info.name, direct: 0, indirect: 0 }
    src.direct += direct
    src.indirect += indirect
    sources[m].set(info.id, src)
  }

  for (const s of list) {
    used.add(weekIdx(s.startedAt))
    for (const b of s.blocks)
      for (const e of b.exercises) {
        const info = lib.get(e.exerciseId)
        const n = info ? countSets(e, b) : 0
        if (!info || !n) continue
        touch(info.muscle, s, info, n, 0)
        for (const m of info.secondary) touch(m, s, info, 0, n)
        const pattern = patternOf(info)
        if (pattern === 'push') balance.push += n
        if (pattern === 'pull') balance.pull += n
        if (UPPER.includes(info.muscle)) balance.upper += n
        if (LOWER.includes(info.muscle)) balance.lower += n
        balance[side(info.muscle, pattern)] += n
      }
  }

  const weeksUsed = used.size
  const perWeek = (n: number) => (weeksUsed ? n / weeksUsed : 0)
  for (const m of MUSCLES) {
    const r = rows[m]
    r.total = r.direct + r.indirect / 2
    r.perWeek = perWeek(r.total)
    r.level = volumeLevel(r.perWeek)
    r.heat = heatLevel(r.perWeek)
    r.days = days[m].size
    r.daysPerWeek = perWeek(r.days)
    r.sources = [...sources[m].values()].sort((a, b) => b.direct + b.indirect / 2 - (a.direct + a.indirect / 2))
  }
  for (const k of Object.keys(balance) as (keyof Balance)[]) balance[k] = perWeek(balance[k])

  return { period, from, to, weeks, weeksUsed, weeksSkipped: weeks - weeksUsed, rows, balance }
}

/** Músculos com séries, do mais para o menos treinado (empate: ordem de sempre). */
export function rankedMuscles(v: MuscleVolume): MuscleRow[] {
  return MUSCLES.map((m) => v.rows[m]).filter((r) => r.total > 0).sort((a, b) => roundHalf(b.perWeek) - roundHalf(a.perWeek))
}

/** "1,4 : 1" (o maior sobre o menor). Vazio se um dos lados for zero. */
export function balanceRatio(a: number, b: number): string {
  if (a <= 0 || b <= 0) return ''
  const r = Math.max(a, b) / Math.min(a, b)
  return `${num(Math.round(r * 10) / 10)} : 1`
}

/** Resumo em texto do mapa (VoiceOver): cada músculo com número e nível. */
export function volumeSummary(v: MuscleVolume): string {
  const ranked = rankedMuscles(v)
  if (!ranked.length) return 'Sem séries no período.'
  const list = ranked.map((r) => `${MUSCLE_LABEL[r.muscle]} ${num(roundHalf(r.perWeek))} séries por semana, ${VOLUME_LEVEL_LABEL[r.level]}`).join('; ')
  const none = MUSCLES.filter((m) => v.rows[m].total === 0).map((m) => MUSCLE_LABEL[m])
  return `${list}.${none.length ? ` Sem séries: ${none.join(', ')}.` : ''}`
}

const ddmm = (ts: number, year = false) =>
  new Date(ts).toLocaleDateString('pt-BR', year ? { day: '2-digit', month: '2-digit', year: '2-digit' } : { day: '2-digit', month: '2-digit' })

/** De que período é o número: "Últimos 7 dias (13/12 a 19/12)" ou "Média por semana em 4 semanas (…)". */
export function volumePeriodText(v: MuscleVolume): string {
  const year = v.period === 'year' || v.period === 'all'
  const range = `${ddmm(v.from, year)} a ${ddmm(v.to - 1, year)}`
  if (v.period === 'week') return `Últimos 7 dias (${range})`
  if (!v.weeks) return 'Ainda não há semana completa (segunda a domingo) com treino'
  const head = v.weeks === 1 ? `Média por semana na última semana completa (${range})` : `Média por semana nas ${v.weeks} últimas semanas completas (${range})`
  if (!v.weeksUsed || !v.weeksSkipped) return head
  return `${head}; ${v.weeksSkipped === 1 ? '1 semana sem treino ficou' : `${v.weeksSkipped} semanas sem treino ficaram`} fora da média`
}

// ---------------------------------------------------------------- tendência de um músculo

export interface MuscleWeek {
  /** Segunda-feira 00:00 */
  from: number
  /** Séries do músculo na semana (principal = 1, secundário = 0,5) */
  sets: number
  /** Semana atual (ainda em andamento) */
  current: boolean
  /** Semana sem treino dentro de um afastamento (14+ dias sem treinar) */
  paused: boolean
}

/** Séries de um músculo nas últimas N semanas de segunda a domingo (a mais antiga primeiro). */
export function muscleWeeks(sessions: Session[], library: LibraryExercise[], muscle: Muscle, weeks = 12, now: number): MuscleWeek[] {
  const start = weekStart(now)
  const done = finishedSessions(sessions)
  const breaks = trainingBreaks(sessions, now, BREAK_DAYS)
  return Array.from({ length: weeks }, (_, i) => {
    const from = addDays(start, -7 * (weeks - 1 - i))
    const end = addDays(from, 7)
    const list = done.filter((s) => s.startedAt >= from && s.startedAt < end)
    const sets = muscleSets(list, library)[muscle].total
    const current = i === weeks - 1
    const paused = !list.length && !current && breaks.some((b) => b.from < end && b.to > from)
    return { from, sets, current, paused }
  })
}
