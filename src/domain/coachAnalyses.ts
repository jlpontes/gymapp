import type { AppState, BodyEntry, BodyGoal, Session } from '../types'
import { dateLabel, num } from '../lib/format'
import { findPrevLog, finishedSessions, metGoal } from '../lib/progress'
import { buildReport, consistency, inRange, markedSetsAndReps, monthStart, exerciseStatuses, type Report } from './analytics'
import { dailySeries, goalStateLabel, goalStatus, MAINTAIN_BAND, weeklyRate } from './body'
import { bodyCompositionFacts, bodyFactLines, fmtNum } from './composition'
import { ADVERSITY_INFO, ADVERSITY_ORDER, BODY_PART_LABEL } from './dayState'
import { breakLine, exerciseFact, factLine, injuryLines, setsText, type CoachFactsState } from './coachFacts'
import { exerciseFactLines, exerciseFacts } from './exerciseAnalysis'
import { MUSCLES, MUSCLE_LABEL } from './muscles'
import { exerciseLogs, recordShort } from './records'
import { BREAK_DAYS, comebacks, compare, entriesFor, entryOf, prEvents, type Entry } from './signals'
import { TAG_LABEL } from './tags'
import { roundHalf } from './volume'

/*
 * Textos das três análises novas do Coach (exercício, semana/mês e corpo), no formato EXATO combinado com a API
 * (gymcoach/docs/CONTRATO-TIPOS.md). Só formatam contas que o app já faz: nenhuma regra nova, nada muda dados.
 * O mesmo texto serve ao "Analisar com Claude" (copiar) e ao "Analisar com o Coach" (pedido com `tipo`).
 * A análise de treino (sem `tipo`) continua em lib/coach.ts `coachContext`, intocada (teste de ouro em lib/coach.golden.test.ts).
 */

/** Qual análise o app pede ao Coach (campo `tipo`; sem ele, treino). */
export type CoachKind = 'treino' | 'exercicio' | 'periodo' | 'corpo'

export type AnalysisState = CoachFactsState & Pick<AppState, 'workouts'>

const DAY = 86_400_000

/** Linha 1 de cada pedido. O começo é o mesmo do pedido de treino (lib/coach.ts), com a regra do RIR de hoje. */
export const ANALYSIS_REQUEST = {
  prefix:
    'Sou praticante de musculação focado em hipertrofia (Cluster Sets, Superséries Antagonistas e Myo-Reps). ' +
    'Halteres: carga de 1 halter. RIR anotado só uma vez, depois da última série. ',
  exercicio: 'Analise a evolução deste exercício: o que está travando, o que falta para subir e o que fazer no próximo treino.',
  semana: 'Analise a minha semana de treino comparando com a anterior: o que melhorou, o que travou e o que ajustar.',
  mes: 'Analise o meu mês de treino comparando com o anterior: o que melhorou, o que travou e o que ajustar.',
  corpo:
    'Sou praticante de musculação focado em hipertrofia. Analise a evolução do meu corpo (peso, medidas e gordura estimada) e se ela combina com o meu treino.',
} as const

const FORMAT_LINE = 'Formato: nome | ações permitidas ao Coach | decisão do app | observações.'
const ddmm = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const ddmmyyyy = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const monthName = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { month: 'long' })
const flat = (s: string) => s.replace(/\s+/g, ' ').trim()
const lowerFirst = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

function factsHeader(now: number): string[] {
  return ['# Fatos calculados pelo app', `Contas exatas do GymApp em ${new Date(now).toLocaleDateString('pt-BR')}. Use estes números, não recalcule.`]
}

// ---------------------------------------------------------------------------------------------
// Exercício

/** Sessões (sem aquecimento) com o exercício. */
function sessionsWith(sessions: Session[], exerciseId: string): number {
  return new Set(exerciseLogs(sessions, exerciseId).filter((it) => !it.warmup).map((it) => it.sessionId)).size
}

/** O botão da análise do exercício aparece com 2 treinos ou mais (com um só não há evolução para ler). */
export function canAnalyzeExercise(sessions: Session[], exerciseId: string): boolean {
  return sessionsWith(sessions, exerciseId) >= 2
}

const SIGN = { load_up: '▲', reps_up: '▲', same: '=', down: '▼', first: '' } as const

/** Até 12 linhas do histórico, mais recente primeiro: data · séries · RIR · meta · 1RM · sinal · extras. */
function historyLines(state: AnalysisState, exerciseId: string, limit = 12): string[] {
  const items = exerciseLogs(state.sessions, exerciseId).filter((it) => !it.warmup)
  const entries = entriesFor(state.sessions, exerciseId)
  const index = new Map<string, number>()
  entries.forEach((e, i) => { if (!index.has(e.sessionId)) index.set(e.sessionId, i) })
  const backs = new Map(comebacks(entries, state.events).map((b) => [b.index, b.gapDays]))
  return items
    .slice(-limit)
    .reverse()
    .map(({ ts, sessionId, log }) => {
      const parts = [dateLabel(ts), setsText(log) || 'não feito']
      if (log.rir != null) parts.push(`RIR ${log.rir === 3 ? '3+' : log.rir}`)
      if (metGoal(log)) parts.push('✅ meta batida')
      const i = index.get(sessionId)
      const entry: Entry | null | undefined = i != null ? entries[i] : entryOf({ startedAt: ts, id: sessionId } as Session, log)
      if (entry) parts.push(`1RM est. ${num(entry.bestE1rm)} kg`)
      if (i != null) {
        const sign = SIGN[compare(entries[i], entries[i - 1]).signal]
        if (sign) parts.push(sign)
        const gap = backs.get(i)
        if (gap != null && gap >= BREAK_DAYS) parts.push(`volta de pausa (${gap} dias parado)`)
      }
      const tags = (log.tags ?? []).map((t) => TAG_LABEL[t] ?? t)
      if (tags.length) parts.push(`etiquetas: ${tags.join(', ')}`)
      if (log.def.note?.trim()) parts.push(`nota: ${flat(log.def.note)}`)
      return `- ${parts.join(' · ')}`
    })
}

/** Texto da análise de um exercício (tipo "exercicio"). null sem registro do exercício. */
export function exerciseCoachContext(state: AnalysisState, exerciseId: string, now: number): string | null {
  const f = exerciseFacts(state, exerciseId, now)
  const log = findPrevLog(state.sessions, exerciseId)
  if (!f || !log) return null
  return [
    ANALYSIS_REQUEST.prefix + ANALYSIS_REQUEST.exercicio,
    '',
    ...factsHeader(now),
    ...exerciseFactLines(f),
    breakLine(state, now),
    ...injuryLines(state, now),
    '',
    '## Próximo treino deste exercício (motor de carga do app)',
    FORMAT_LINE,
    factLine(exerciseFact(state, log, now)),
    '',
    '# Histórico do exercício (mais recente primeiro)',
    ...historyLines(state, exerciseId),
  ].join('\n')
}

// ---------------------------------------------------------------------------------------------
// Semana ou mês

export type PeriodRef = Pick<Report, 'period' | 'from' | 'to'>

/** O período de comparação: a semana anterior, ou o mês de calendário anterior. */
export function previousPeriod(p: PeriodRef): { from: number; to: number } {
  return p.period === 'week' ? { from: p.from - 7 * DAY, to: p.from } : { from: monthStart(p.from - DAY), to: p.from }
}

/**
 * Check-ins dos treinos: "3 respondidos; Dormi mal 3 · Cansaço 1 · Dor ou lesão 1 (ombro); Body Battery médio 38".
 * Do item mais frequente ao menos (empate: ordem do check-in). null se nenhum treino tem check-in.
 */
export function checkinSummary(sessions: Pick<Session, 'checkin'>[]): string | null {
  const list = sessions.map((s) => s.checkin).filter((c) => c != null)
  if (!list.length) return null
  const counts = new Map<string, number>()
  const parts = new Set<string>()
  const bb: number[] = []
  for (const c of list) {
    for (const i of c.items) counts.set(i, (counts.get(i) ?? 0) + 1)
    if (c.painPart) parts.add(BODY_PART_LABEL[c.painPart].toLowerCase())
    if (c.bodyBattery != null && Number.isFinite(c.bodyBattery)) bb.push(c.bodyBattery)
  }
  const order = [...ADVERSITY_ORDER, 'other'] as string[]
  const items = [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([k, n]) => `${ADVERSITY_INFO[k as keyof typeof ADVERSITY_INFO].label} ${n}${k === 'pain' && parts.size ? ` (${[...parts].join(', ')})` : ''}`)
  const out = [`${list.length} respondidos`, items.length ? items.join(' · ') : 'todos "Estou bem"']
  if (bb.length) out.push(`Body Battery médio ${Math.round(bb.reduce((a, b) => a + b, 0) / bb.length)}`)
  return out.join('; ')
}

/** Média das pesagens nos 7 dias antes de `end` (exclusivo), ou undefined. */
function weightAvgBefore(body: BodyEntry[], end: number): number | undefined {
  const pts = dailySeries(body, 'weight').filter((p) => p.ts < end && p.ts >= end - 7 * DAY)
  return pts.length ? pts.reduce((a, p) => a + p.v, 0) / pts.length : undefined
}

function periodLine(p: PeriodRef, prev: { from: number; to: number }): string {
  if (p.period === 'week') return `- Período: semana de ${ddmm(p.from)} a ${ddmmyyyy(p.to - 1)}; comparada com a semana de ${ddmm(prev.from)} a ${ddmm(prev.to - 1)}.`
  const y = (ts: number) => new Date(ts).getFullYear()
  return (
    `- Período: mês de ${monthName(p.from)} de ${y(p.from)} (${ddmm(p.from)} a ${ddmm(p.to - 1)}); ` +
    `comparado com ${monthName(prev.from)} de ${y(prev.from)} (${ddmm(prev.from)} a ${ddmm(prev.to - 1)}).`
  )
}

/** Exercícios feitos nos treinos (com série feita), na ordem das fichas; os que saíram das fichas vão no fim. */
function exercisesIn(state: AnalysisState, sessions: Session[]) {
  const latest = new Map<string, Session['blocks'][number]['exercises'][number]>()
  for (const s of [...sessions].sort((a, b) => a.startedAt - b.startedAt))
    for (const b of s.blocks) for (const e of b.exercises) if (e.sets.some((x) => x.done)) latest.set(e.exerciseId, e)
  const order = state.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises.map((e) => e.id)))
  const pos = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)
  return [...latest.entries()].sort((a, b) => pos(a[0]) - pos(b[0])).map(([, log]) => log)
}

/** Texto da análise da semana ou do mês (tipo "periodo"). null se o período não teve treino. */
export function periodCoachContext(state: AnalysisState, p: PeriodRef, now: number): string | null {
  const { sessions, library, events, settings } = state
  const prev = previousPeriod(p)
  const r = buildReport(sessions, library, p.from, p.to, prev.from, { now, events, period: p.period })
  if (!r.workouts) return null
  const cur = inRange(sessions, p.from, p.to)
  const before = markedSetsAndReps(inRange(sessions, prev.from, prev.to))
  const goal = settings.weeklyGoal
  const out = [ANALYSIS_REQUEST.prefix + (p.period === 'week' ? ANALYSIS_REQUEST.semana : ANALYSIS_REQUEST.mes), '', ...factsHeader(now), periodLine(p, prev)]

  // frequência do período (como `consistency`, mas na janela do relatório; não cobra dias antes do 1º treino)
  const first = finishedSessions(sessions).at(-1)?.startedAt
  const from = first != null && first > p.from ? new Date(first).setHours(0, 0, 0, 0) : p.from
  const days = Math.max(1, Math.round((p.to - from) / DAY))
  const planned = Math.max(1, Math.round((goal * days) / 7))
  const paused = Math.floor(r.breaks.reduce((a, b) => a + Math.max(0, Math.min(b.to, p.to) - Math.max(b.from, from)), 0) / DAY)
  out.push(
    `- Treinos: ${r.workouts} (anterior: ${r.prevWorkouts}). Frequência: ${r.workouts} de ${planned} planejados (${Math.min(100, Math.round((r.workouts / planned) * 100))}%; meta ${goal} por semana)${paused ? `, com ${paused} dias de pausa` : ''}.`,
  )
  out.push(`- Séries válidas: ${r.sets} (anterior: ${before.sets}). Repetições: ${r.reps} (anterior: ${before.reps}).`)

  const weeks = (a: number, b: number) => (p.period === 'week' ? 1 : Math.round((b - a) / DAY) / 7)
  const w = weeks(p.from, p.to)
  const pw = weeks(prev.from, prev.to)
  const muscles = MUSCLES.filter((m) => r.muscles[m] > 0 || r.prevMuscles[m] > 0).map(
    (m) => `${MUSCLE_LABEL[m]} ${num(roundHalf(r.muscles[m] / w))} (${num(roundHalf(r.prevMuscles[m] / pw))})`,
  )
  if (muscles.length) out.push(`- Séries por semana, por músculo (principal = 1, secundário = 0,5; anterior entre parênteses): ${muscles.join(' · ')}.`)

  const prs = [...r.prs].sort((a, b) => a.ts - b.ts)
  out.push(`- Recordes no período: ${prs.length ? `${prs.length} — ${prs.map((x) => `${x.name} ${recordShort(x)} (${ddmm(x.ts)})`).join('; ')}.` : 'nenhum.'}`)
  if (r.best) out.push(`- Melhor evolução: ${r.best.name} (${r.best.detail}).`)
  if (r.worst) out.push(`- Maior queda: ${r.worst.name} (${r.worst.detail})${r.worst.afterBreak ? '; depois de afastamento: queda esperada, não é regressão.' : '.'}`)

  // situação de cada exercício feito no período, até o fim do período
  const done = new Set(exercisesIn(state, cur).map((e) => e.exerciseId))
  const statuses = exerciseStatuses(sessions.filter((s) => s.startedAt < p.to), library, events).filter((s) => done.has(s.id))
  const stagnant = statuses.filter((s) => s.stagnant)
  if (stagnant.length) out.push(`- Estagnados (4+ sessões sem superar a melhor marca): ${stagnant.map((s) => `${s.name} (${s.sincePR})`).join(', ')}.`)
  const returning = statuses.filter((s) => s.returning && !s.stagnant)
  if (returning.length) out.push(`- Voltando de afastamento (abaixo do recorde de antes da pausa): ${returning.map((s) => s.name).join(', ')}.`)

  if (r.breaks.length) for (const b of r.breaks) out.push(`- Pausa no período: ${b.days} dias sem treinar (de ${ddmm(b.from)} a ${ddmm(b.to)}).`)
  else out.push('- Sem pausa no período.')
  const back = breakLine(state, now)
  if (back.startsWith('- Volta de pausa:')) out.push(back)
  const ci = checkinSummary(cur)
  if (ci) out.push(`- Check-ins no período: ${ci}.`)
  out.push(...injuryLines(state, now))
  const body = state.body.filter((b) => b.date <= now)
  const wNow = weightAvgBefore(body, p.to)
  if (wNow != null) {
    const wPrev = weightAvgBefore(body, prev.to)
    out.push(`- Peso corporal (média de 7 dias): ${fmtNum(wNow)} kg no fim do período${wPrev != null ? ` (anterior: ${fmtNum(wPrev)} kg)` : ''}.`)
  }

  out.push('', '## Exercícios do período (motor de carga do app)', FORMAT_LINE)
  for (const log of exercisesIn(state, cur)) out.push(factLine(exerciseFact(state, log, now)))
  return out.join('\n')
}

// ---------------------------------------------------------------------------------------------
// Corpo

/**
 * A situação do ritmo do peso exatamente como o cartão Peso mostra (`goalStatus`, faixa da meta do dono).
 * Vai junto para o Coach não julgar o ritmo com outra faixa. null sem meta ou sem ritmo ainda.
 */
export function bodyPaceLine(body: BodyEntry[], goal: BodyGoal | undefined, now: number): string | null {
  if (!goal) return null
  const rate = weeklyRate(dailySeries(body.filter((b) => b.date <= now), 'weight'), now)
  const s = goalStatus(goal, rate)
  if (s.state === 'noData' || !rate) return null
  const pct = String(goal.ratePct).replace('.', ',')
  const meta =
    goal.kind === 'maintain'
      ? `manter o peso (±${String(MAINTAIN_BAND).replace('.', ',')}% por semana)`
      : `${goal.kind === 'gain' ? 'ganhar' : 'perder'} ${pct}% do peso por semana`
  const band = `${fmtNum(s.band[0], 2, true)} a ${fmtNum(s.band[1], 2, true)}%/semana`
  return (
    `- Situação do ritmo no app (cartão Peso): ${lowerFirst(goalStateLabel(goal.kind, s))}. Meta: ${meta}; faixa do cartão: ${band}; ` +
    `ritmo das pesagens dos últimos 28 dias: ${fmtNum(rate.pctPerWeek, 2, true)}%/semana. Use esta situação, não recalcule com outra faixa.`
  )
}

/** Treino nas mesmas 12 semanas: frequência, recordes e em quantos exercícios o 1RM estimado subiu. */
function trainingWindowLine(state: AnalysisState, now: number, days = 84): string {
  const from = now - days * DAY
  const c = consistency(state.sessions, state.settings.weeklyGoal, days, now)
  let records = 0
  let up = 0
  let down = 0
  let n = 0
  for (const ex of state.library) {
    records += prEvents(state.sessions, ex.id, ex.name).filter((e) => e.ts >= from && e.ts <= now).length
    const es = entriesFor(state.sessions, ex.id).filter((e) => e.ts >= from && e.ts <= now)
    if (es.length < 2) continue
    n++
    const d = es[es.length - 1].bestE1rm - es[0].bestE1rm
    if (d > 0) up++
    else if (d < 0) down++
  }
  const parts = [
    `${c.done} de ${c.planned} treinos planejados (${c.pct}%)${c.pausedDays ? `, com ${c.pausedDays} dias de pausa` : ''}`,
    records === 0 ? 'nenhum recorde' : records === 1 ? '1 recorde' : `${records} recordes`,
  ]
  if (n) parts.push(`1RM estimado subindo em ${up} de ${n} exercícios com 2+ sessões${down ? ` (caindo em ${down})` : ''}`)
  return `- Treino nas mesmas 12 semanas: ${parts.join('; ')}.`
}

/** O app só oferece a análise do corpo com 3+ pesagens nas últimas 4 semanas (a mesma conta de `bodyCompositionFacts`). */
export function canAnalyzeBody(state: Pick<AppState, 'body' | 'settings'>, now: number): boolean {
  return bodyCompositionFacts(state.body, state.settings, now).canAnalyze
}

/** Texto da análise do corpo (tipo "corpo"). null com menos de 3 pesagens nas últimas 4 semanas. Nunca altura em cm nem fotos. */
export function bodyCoachContext(state: AnalysisState, now: number): string | null {
  const f = bodyCompositionFacts(state.body, state.settings, now)
  if (!f.canAnalyze) return null
  const body = bodyFactLines(f)
  const pace = bodyPaceLine(state.body, state.settings.bodyGoal, now)
  if (pace) {
    const at = body.findIndex((l) => l.startsWith('- Pesagens:'))
    body.splice(at === -1 ? body.length : at, 0, pace)
  }
  const out = [ANALYSIS_REQUEST.corpo, '', ...factsHeader(now), ...body, trainingWindowLine(state, now)]
  const ci = checkinSummary(inRange(state.sessions, now - 28 * DAY, now + 1))
  if (ci) out.push(`- Check-ins nas últimas 4 semanas: ${ci}.`)
  out.push(breakLine(state, now), ...injuryLines(state, now))
  return out.join('\n')
}
