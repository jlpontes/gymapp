import type { Report } from './analytics'
import type { TrainingBreak } from './breaks'
import { BODY_PART_LABEL } from './bodyParts'
import { MUSCLE_LABEL, MUSCLES } from './muscles'
import { recordShort } from './records'
import { perWeek, type Highlight, type Period, type PeriodReport, type PeriodStats, type Streak } from './reports'
import type { PrEvent } from './signals'
import { duration, num } from '../lib/format'

/*
 * Frases dos relatórios (antes ficavam dentro do ReportCard). Uma regra só para a tela, o "Copiar texto" e a imagem.
 * Tom: queda depois de pausa ou lesão nunca é "piora"; diz o que aconteceu.
 */

const DAY = 86_400_000
export const shortDate = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
/** "−2" com o sinal de menos tipográfico; nunca "-0". */
const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '0')
const round1 = (n: number) => Math.round(n * 10) / 10

// ---------------------------------------------------------------- relatório curto (Hoje e cartões)

/** "24 dias sem treinar (06/11–30/11)". Se ainda não voltou, o fim é hoje. */
export function breakText(b: TrainingBreak): string {
  return `${b.days} dias sem treinar (${shortDate(b.from)}–${shortDate(b.to)})`
}

/** Variação de treinos em palavras: "igual à semana anterior", "+2 vs mês anterior (11)", "9 a menos que no mês anterior (13)". */
export function reportDeltaText(r: Report): string {
  const prev = r.period === 'week' ? 'semana anterior' : 'mês anterior'
  const d = r.workouts - r.prevWorkouts
  if (d === 0) return `igual ${r.period === 'week' ? 'à' : 'ao'} ${prev}`
  if (d > 0) return `+${d} vs ${prev} (${r.prevWorkouts})`
  return `${-d} a menos que ${r.period === 'week' ? 'na' : 'no'} ${prev} (${r.prevWorkouts})`
}

/** "1 recorde: Supino", "3 recordes em Supino", "4 recordes em 3 exercícios: A, B, C". */
export function prText(prs: readonly PrEvent[]): string {
  const names = [...new Set(prs.map((p) => p.name))]
  const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '')
  if (prs.length === 1) return `1 recorde: ${list}`
  if (names.length === 1) return `${prs.length} recordes em ${list}`
  return `${prs.length} recordes em ${names.length} exercícios: ${list}`
}

/** Texto do cartão curto para copiar (Markdown simples). */
export function reportCopyText(title: string, r: Report): string {
  const lines = [`# ${title} (${shortDate(r.from)} a ${shortDate(r.to - 1)})`]
  lines.push(`- Treinos: ${r.workouts} (período anterior: ${r.prevWorkouts})`)
  for (const b of r.breaks) lines.push(`- Afastamento: ${breakText(b)}`)
  lines.push(`- Séries (sem aquecimento): ${r.sets} · Reps: ${r.reps}`)
  const m = MUSCLES.filter((k) => r.muscles[k] || r.prevMuscles[k]).map((k) => `${MUSCLE_LABEL[k]} ${num(r.muscles[k])} (antes ${num(r.prevMuscles[k])})`)
  if (m.length) lines.push(`- Séries por músculo: ${m.join(', ')}`)
  if (r.prs.length) lines.push(`- Recordes: ${r.prs.map((p) => `${p.name} ${recordShort(p)}`).join('; ')}`)
  if (r.best) lines.push(`- Melhor evolução: ${r.best.name} (${r.best.detail})`)
  if (r.worst) lines.push(`- ${r.worst.afterBreak ? 'Queda depois do afastamento' : 'Pior evolução'}: ${r.worst.name} (${r.worst.detail})`)
  return lines.join('\n')
}

// ---------------------------------------------------------------- relatório completo

const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
export const monthName = (ts: number) => `${MONTHS[new Date(ts).getMonth()]} de ${new Date(ts).getFullYear()}`

/** "Semana de 14/12 a 20/12", "Dezembro de 2026", "2026", "Ficha 2". */
export function periodTitle(p: Period): string {
  switch (p.kind) {
    case 'week':
      return `Semana de ${shortDate(p.from)} a ${shortDate(p.to - 1)}`
    case 'month':
      return cap(monthName(p.from))
    case 'year':
      return String(new Date(p.from).getFullYear())
    case 'routine':
      return p.name ?? 'Ficha'
  }
}

/** Linha de baixo do título: "até hoje (22/12)" ou as datas. */
export function periodSubtitle(r: PeriodReport): string {
  const { cur } = r.compare
  const end = shortDate(cur.to - 1)
  if (r.period.kind === 'routine') {
    const weeks = Math.max(1, Math.round(r.compare.curDays / 7))
    return `${shortDate(cur.from)} a ${r.inProgress ? `hoje (${end})` : end} · ${plural(weeks, 'semana', 'semanas')}${r.inProgress ? ' · atual' : ''}`
  }
  if (r.inProgress) return `${shortDate(cur.from)} até hoje (${end})`
  return `${shortDate(cur.from)} a ${end}`
}

/** "desde 14/07, quando você começou" quando o histórico começa dentro do período. */
export function startedNote(r: PeriodReport): string | null {
  const f = r.firstSession
  return f != null && f > r.compare.cur.from && f < r.compare.cur.to ? `Desde ${shortDate(f)}, quando você começou a registrar no GymApp.` : null
}

/** Frase-resumo, sempre presente. */
export function summaryLine(r: PeriodReport): string {
  const n = r.stats.workouts
  const goal = r.streak.thisWeek.goal
  if (n === 0) {
    if (r.breaks.length) return `Sem treinos: pausa de ${r.breaks.at(-1)!.days} dias`
    if (r.injuries.length) return 'Sem treinos: lesão registrada'
    return r.inProgress ? 'Nenhum treino ainda neste período' : 'Nenhum treino neste período'
  }
  if (r.period.kind === 'week') {
    if (n >= goal) return `${n} de ${goal} treinos · meta cumprida`
    const miss = goal - n
    return r.inProgress ? `${n} de ${goal} treinos · ${miss === 1 ? 'falta 1' : `faltam ${miss}`}` : `${n} de ${goal} treinos · faltou ${miss} para a meta`
  }
  const parts = [plural(n, 'treino', 'treinos')]
  if (r.weeksCounted > 0) parts.push(`${r.weeksMet} de ${plural(r.weeksCounted, 'semana', 'semanas')} na meta`)
  if (r.prs.length) parts.push(plural(r.prs.length, 'recorde', 'recordes'))
  return parts.join(' · ')
}

/** Sequência em palavras. */
export function streakText(s: Streak): string {
  const best = s.best > s.current ? ` · melhor: ${plural(s.best, 'semana', 'semanas')}` : ''
  if (s.current > 0) return `${plural(s.current, 'semana seguida', 'semanas seguidas')} na meta${best}`
  if (!s.weeks.length) return 'Sua sequência de semanas na meta começa no primeiro treino'
  return `Nova sequência começa esta semana${best}`
}

export function highlightText(h: Highlight): string {
  switch (h.kind) {
    case 'records':
      return `${h.name}: ${h.count} recordes no período (o último: ${recordShort(h.last)})`
    case 'streak':
      return `Sua maior sequência até hoje: ${plural(h.weeks, 'semana seguida', 'semanas seguidas')} na meta`
    case 'mostWorkouts':
      return `Mês com mais treinos desde que você começou: ${h.workouts}`
    case 'comeback':
      return `Voltou de ${h.days} dias de pausa e bateu a meta ${h.weeks === 1 ? 'na semana seguinte' : `nas ${h.weeks} semanas seguintes`}`
    case 'record':
      return `Recorde no ${h.name}: ${recordShort(h.last)}`
  }
}

/** Pausas e lesões do período, ditas com clareza (na tela e no texto; a imagem só leva os dias de pausa). */
export function contextNotes(r: PeriodReport): string[] {
  const out: string[] = []
  for (const b of r.breaks) {
    // a pausa em andamento termina "agora" (hoje)
    const ongoing = r.inProgress && b.to >= r.compare.cur.to - DAY
    out.push(`${ongoing ? 'Pausa em andamento' : 'Pausa'}: ${breakText(b)}. Menos treinos aqui é esperado, não é piora.`)
  }
  for (const e of r.injuries)
    out.push(`Lesão registrada${e.bodyPart ? ` (${BODY_PART_LABEL[e.bodyPart].toLowerCase()})` : ''}: ${shortDate(e.date)}${e.clearedAt ? ` a ${shortDate(e.clearedAt)}` : ''}. As semanas dela não quebram a sequência.`)
  if (!r.breaks.length && r.prevBreaks.length && r.prev)
    out.push(`O período anterior teve pausa (${breakText(r.prevBreaks.at(-1)!)}): a comparação fica a seu favor.`)
  return out
}

/** Com o que o período foi comparado. */
export function compareCaption(r: PeriodReport): string | null {
  const { prev, mode, curDays, prevDays } = r.compare
  if (!prev || !r.prev) {
    if (r.period.kind === 'routine') return 'Primeira ficha registrada: ainda não há outra para comparar.'
    return 'Sem treinos registrados antes deste período: nada para comparar.'
  }
  const range = `${shortDate(prev.from)} a ${shortDate(prev.to - 1)}`
  if (r.period.kind === 'routine')
    return `Comparado com a ficha anterior (“${r.prevRoutine?.name ?? 'anterior'}”, ${plural(Math.max(1, Math.round(prevDays / 7)), 'semana', 'semanas')}), por semana: fichas têm durações diferentes.`
  if (mode === 'toDate') return `Comparado com o mesmo trecho do período anterior: ${range} (${plural(curDays, 'dia', 'dias')} em cada).`
  if (mode === 'perWeek') return `Comparado com ${range}. Os períodos têm tamanhos diferentes (${curDays} × ${prevDays} dias): a comparação é por semana.`
  return `Comparado com ${range}.`
}

/** up: subiu; down: caiu sem pausa (atenção, laranja); paused: caiu, mas houve pausa ou lesão (neutro); same: igual. */
export type DeltaTone = 'up' | 'down' | 'paused' | 'same'

export interface CompareRow {
  label: string
  cur: string
  prev: string
  delta: string
  tone: DeltaTone
  /** Para o VoiceOver: "subiu 2", "caiu 1, durante pausa", "igual" */
  spoken: string
}

/** Tabela "agora × antes". Em períodos de tamanho diferente, os números são por semana. */
export function compareRows(r: PeriodReport): CompareRow[] {
  if (!r.prev) return []
  const weekly = r.compare.mode === 'perWeek'
  const explained = r.breaks.length > 0 || r.injuries.length > 0
  const val = (s: PeriodStats, days: number, f: (s: PeriodStats) => number) => (weekly ? perWeek(f(s), days) : f(s))
  const row = (label: string, f: (s: PeriodStats) => number, fmt: (n: number) => string, step = 1): CompareRow => {
    const a = round1(val(r.stats, r.compare.curDays, f))
    const b = round1(val(r.prev!, r.compare.prevDays, f))
    const d = round1(a - b)
    const tone: DeltaTone = Math.abs(d) < step / 2 ? 'same' : d > 0 ? 'up' : explained ? 'paused' : 'down'
    const delta = tone === 'same' ? '=' : tone === 'up' ? `▲ ${fmt(d)}` : `${tone === 'paused' ? '▽' : '▼'} ${fmt(-d)}`
    const spoken = tone === 'same' ? 'igual' : tone === 'up' ? `subiu ${fmt(d)}` : `caiu ${fmt(-d)}${tone === 'paused' ? ', com pausa ou lesão no período' : ''}`
    return { label, cur: fmt(a), prev: fmt(b), delta, tone, spoken }
  }
  const n = (x: number) => num(round1(x))
  const kgFmt = (x: number) => `${Math.round(x).toLocaleString('pt-BR')} kg`
  const minFmt = (x: number) => duration(Math.round(x) * 60_000)
  const rows = [
    row(weekly ? 'Treinos por semana' : 'Treinos', (s) => s.workouts, n, weekly ? 0.1 : 1),
    row(weekly ? 'Séries por semana' : 'Séries', (s) => s.sets, n, weekly ? 0.5 : 1),
    row(weekly ? 'Volume por semana' : 'Volume', (s) => s.volume, kgFmt, 50),
    row(weekly ? 'Tempo por semana' : 'Tempo de treino', (s) => s.minutes, minFmt, 5),
  ]
  // tempo médio por treino (não depende do tamanho do período)
  const avgMin = (s: PeriodStats) => (s.workouts ? s.minutes / s.workouts : 0)
  if (r.stats.workouts && r.prev.workouts) {
    const a = Math.round(avgMin(r.stats))
    const b = Math.round(avgMin(r.prev))
    const d = a - b
    rows.push({
      label: 'Tempo médio do treino', cur: minFmt(a), prev: minFmt(b),
      delta: Math.abs(d) < 3 ? '=' : `${d > 0 ? '+' : '−'}${Math.abs(d)} min`,
      tone: 'same', spoken: Math.abs(d) < 3 ? 'igual' : `${d > 0 ? 'mais' : 'menos'} ${Math.abs(d)} minutos`,
    })
  }
  return rows
}

/** Séries por músculo do período (por semana quando o período é maior que uma semana), do maior para o menor. */
export function muscleLines(r: PeriodReport, max = 6): string[] {
  const weekly = r.compare.curDays > 7
  return MUSCLES.filter((m) => r.stats.muscles[m] > 0)
    .sort((a, b) => r.stats.muscles[b] - r.stats.muscles[a])
    .slice(0, max)
    .map((m) => `${MUSCLE_LABEL[m]} ${num(round1(weekly ? perWeek(r.stats.muscles[m], r.compare.curDays) : r.stats.muscles[m]))}`)
}

export const musclesTitle = (r: PeriodReport) => (r.compare.curDays > 7 ? 'Séries por músculo, por semana' : 'Séries por músculo')

/** Peso e cintura do período (só se houver registro). */
export function bodyLine(r: PeriodReport): string | null {
  const { weight, prevWeight, waist, prevWaist } = r.body
  const parts: string[] = []
  if (weight != null) parts.push(`peso médio ${num(weight)} kg${prevWeight != null ? ` (${signed(round1(weight - prevWeight))} kg)` : ''}`)
  if (waist != null) parts.push(`cintura ${num(waist)} cm${prevWaist != null ? ` (${signed(round1(waist - prevWaist))} cm)` : ''}`)
  return parts.length ? cap(parts.join(' · ')) : null
}

/** Uma linha por recorde: "Supino Inclinado · carga 30 kg". */
export const prLine = (p: PrEvent) => `${p.name} · ${recordShort(p)}`

/** Texto completo para copiar (Markdown simples), sem notas, check-in nem fotos. */
export function periodReportText(r: PeriodReport): string {
  const lines = [`# ${periodTitle(r.period)} (${periodSubtitle(r)})`, `- ${summaryLine(r)}`]
  const started = startedNote(r)
  if (started) lines.push(`- ${started}`)
  if (r.inProgress) lines.push(`- Sequência (hoje): ${streakText(r.streak)}`)
  if (r.highlight) lines.push(`- Destaque: ${highlightText(r.highlight)}`)
  for (const n of contextNotes(r)) lines.push(`- ${n}`)
  const cap = compareCaption(r)
  if (cap) lines.push(`- ${cap}`)
  for (const row of compareRows(r)) lines.push(`  - ${row.label}: ${row.cur} (antes ${row.prev}; ${row.delta})`)
  if (r.prs.length) lines.push(`- Recordes: ${r.prs.map(prLine).join('; ')}`)
  if (r.best) lines.push(`- Mais subiu: ${r.best.name} (${r.best.detail})`)
  if (r.worst) lines.push(`- ${r.worst.afterBreak ? 'Caiu depois da pausa' : 'Mais caiu'}: ${r.worst.name} (${r.worst.detail})`)
  if (r.lifts?.length) lines.push(`- 1RM est. início → fim: ${r.lifts.slice(0, 5).map((l) => `${l.name} ${num(l.start)} → ${num(l.end)} kg`).join('; ')}`)
  if (r.months) lines.push(`- Treinos por mês: ${r.months.map((m) => `${MONTHS[new Date(m.from).getMonth()].slice(0, 3)} ${m.paused ? 'pausa' : m.workouts}`).join(', ')}`)
  const top = r.stats.workoutsById.slice(0, 5).map((w) => `${w.name} ${w.count}`)
  if (top.length) lines.push(`- Fichas mais feitas: ${top.join(', ')}`)
  const ex = r.stats.exercises.slice(0, 5).map((e) => `${e.name} ${plural(e.sessions, 'treino', 'treinos')}`)
  if (ex.length) lines.push(`- Exercícios mais feitos: ${ex.join(', ')}`)
  const m = muscleLines(r, 10)
  if (m.length) lines.push(`- ${musclesTitle(r)}: ${m.join(', ')}`)
  const body = bodyLine(r)
  if (body) lines.push(`- ${body}`)
  return lines.join('\n')
}
