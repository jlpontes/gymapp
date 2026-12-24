import type { AppState, Exercise, ExerciseLog, Session } from '../types'
import { finishedSessions, findPrevLog, setReps, sideWarmup } from '../lib/progress'
import { num } from '../lib/format'
import { muscleAverage, consistency, weekStart } from './analytics'
import { DAY } from './breaks'
import { ADVERSITY_INFO, BODY_PART_LABEL, loadsBodyPart } from './dayState'
import { MUSCLES, MUSCLE_LABEL } from './muscles'
import { injuryEvents, offLabel, returnStatus } from './retorno'
import { BREAK_DAYS, entriesFor, progressState } from './signals'
import { exerciseLogs } from './records'
import { exercisePR, suggestContext, suggestLoad } from './suggest'
import { TAG_LABEL } from './tags'
import { roundHalf } from './volume'

/**
 * "Fatos calculados pelo app" para o Coach (IA): as contas exatas que o GymApp já faz, em texto.
 * A IA explica e aconselha em cima disto; não recalcula. Em cada exercício vai a decisão do motor de
 * carga (src/domain/suggest.ts) e as ações que o Coach pode escolher: a API do Coach recusa as outras.
 * Só leitura: nada aqui muda dados.
 */

export type CoachFactAction = 'subir' | 'manter' | 'reduzir'

export type CoachFactsState = Pick<AppState, 'sessions' | 'library' | 'events' | 'meta' | 'body' | 'settings'>

export interface ExerciseFact {
  name: string
  /** O que o motor de carga do app faria no próximo treino deste exercício */
  app: CoachFactAction | 'sem carga'
  /** Ações que o Coach pode escolher (a primeira é a do app) */
  allowed: CoachFactAction[]
  detail: string
  notes: string[]
}

const ddmm = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const quote = (s: string) => `"${s.replace(/\s+/g, ' ').trim().slice(0, 200)}"`

function topLoad(log: ExerciseLog): number | null {
  const loads = log.sets.filter((s) => s.done && s.load != null).map((s) => s.load as number)
  return loads.length ? Math.max(...loads) : null
}

/** Dias parado antes do treino `s` (intervalo até o treino finalizado anterior). null = primeiro treino. */
function daysOffBefore(sessions: Session[], s: Session): number | null {
  const before = finishedSessions(sessions).find((x) => x.startedAt < s.startedAt)
  return before ? Math.floor((s.startedAt - before.startedAt) / DAY) : null
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Treino da análise: o escolhido, ou o mais recente. */
function sessionInFocus(sessions: Session[], focus?: Session): Session | undefined {
  return focus ?? finishedSessions(sessions)[0]
}

/** O treino em que o registro mais recente deste exercício foi feito (para o check-in daquele dia). */
function sessionOfLog(sessions: Session[], log: ExerciseLog): Session | undefined {
  return sessions.find((s) => s.blocks.some((b) => b.exercises.includes(log)))
}

// "dor", "dores", "lesão", "pontada", "machuquei"…, mas não "sem dor" / "nenhuma dor" / "não senti dor"
const PAIN_WORDS = /\b(dor|dores|doendo|doeu|les[aã]o|lesionad\w*|pontada|machuc\w*|machuqu\w*|formigament\w*|inflama\w*)\b/i
const NO_PAIN = /\b(sem|nenhuma|zero)\s+(dor|dores|les[aã]o)\b|\bn[aã]o\s+(senti|sinto|tive|tenho|teve)\s+(nenhuma\s+)?(dor|dores)\b/i

/** O texto livre fala de dor ou lesão (e não é para negar)? Na dúvida, bloqueia o "subir": é o lado seguro. */
export function mentionsPain(text: string | undefined): boolean {
  if (!text) return false
  return text.split(/[.;!?\n]+/).some((frase) => PAIN_WORDS.test(frase) && !NO_PAIN.test(frase))
}

/** Dor ligada a este exercício: etiqueta "Dor", nota, dor do check-in nessa parte do corpo, ou lesão sem liberação. */
function painFor(state: CoachFactsState, def: Exercise, prev: ExerciseLog | null, now: number): string | null {
  if (prev?.tags?.includes('dor')) return 'etiqueta "Dor" no último treino'
  if (mentionsPain(prev?.def.note)) return 'a nota do exercício fala de dor'
  const s = prev ? sessionOfLog(state.sessions, prev) : undefined
  const part = s?.checkin?.painPart
  if (part && loadsBodyPart(def, part)) return `dor no check-in (${BODY_PART_LABEL[part].toLowerCase()})`
  for (const ev of injuryEvents(state.events)) {
    const open = ev.date <= now && (ev.clearedAt == null || ev.clearedAt > now)
    if (open && ev.bodyPart && loadsBodyPart(def, ev.bodyPart)) return `lesão sem liberação (${ev.title})`
  }
  return null
}

export function exerciseFact(state: CoachFactsState, log: ExerciseLog, now: number): ExerciseFact {
  const def = log.def
  const notes: string[] = []
  const ctx = suggestContext(state, now)
  const prev = findPrevLog(state.sessions, def.id)

  const entries = entriesFor(state.sessions, def.id)
  const ps = progressState(entries, state.events)
  const pr = exercisePR(state.sessions, def.id)
  if (pr) notes.push(`recorde ${num(pr.load)} kg × ${pr.reps} (recorde nunca muda)`)
  if (ps.stagnant) notes.push(`estagnado: ${plural(ps.sincePR, 'sessão', 'sessões')} sem superar a melhor marca${ps.comeback ? ' desde a volta' : ''}`)
  else if (entries.length > 1)
    notes.push(ps.sincePR === 0 ? 'superou a melhor marca no último treino' : `${plural(ps.sincePR, 'sessão', 'sessões')} sem superar a melhor marca`)
  if (ps.returning) notes.push(`voltando de pausa: melhor marca desde a volta = ${ps.returning.pct}% do recorde`)
  const tags = (prev?.tags ?? []).map((t) => TAG_LABEL[t] ?? t)
  if (tags.length) notes.push(`etiquetas: ${tags.join(', ')}`)

  if (def.type === 'isometric' || def.equipment === 'bodyweight') {
    const how = def.type === 'isometric' ? 'progride por tempo' : 'progride por repetições'
    return { name: def.name, app: 'sem carga', allowed: ['manter'], detail: `sem carga: ${how}`, notes }
  }

  const s = suggestLoad(def, ctx)
  const last = prev ? topLoad(prev) : null
  let app: CoachFactAction = 'manter'
  let detail = last != null ? `manter ${num(last)} kg (meta não batida da última vez)` : 'manter (sem carga registrada)'
  if (s && last != null) {
    app = s.load > last ? 'subir' : s.load < last ? 'reduzir' : 'manter'
    const verb = app === 'subir' ? 'subir para' : app === 'reduzir' ? 'reduzir para' : 'manter'
    detail = `${verb} ${num(s.load)} kg (${s.reason.replace(/\.$/, '')})`
    if (s.warning) notes.push(`aviso do app: ${s.warning}`)
  }
  let allowed: CoachFactAction[] = app === 'subir' ? ['subir', 'manter'] : app === 'reduzir' ? ['reduzir', 'manter'] : ['manter', 'reduzir']
  const latest = exerciseLogs(state.sessions, def.id).at(-1)?.log ?? null
  const pain = painFor(state, def, prev, now) ?? (latest && latest !== prev ? painFor(state, def, latest, now) : null)
  if (pain) {
    notes.push(`dor: ${pain}`)
    allowed = ['manter', 'reduzir']
  }
  // Regra do dono: no primeiro treino depois de uma pausa (14+ dias), não subir; confirmar mais uma sessão.
  const s0 = prev ? sessionOfLog(state.sessions, prev) : undefined
  const off = s0 ? daysOffBefore(state.sessions, s0) : null
  if (off != null && off >= BREAK_DAYS && allowed.includes('subir')) {
    notes.push(`primeiro treino depois de ${off} dias parado: confirmar mais uma sessão antes de subir`)
    allowed = ['manter', 'reduzir']
  }
  return { name: def.name, app, allowed, detail, notes }
}

/**
 * Pausa, volta de pausa ou modo retorno: a mesma linha em todas as análises (treino, exercício, período, corpo).
 * O Coach escolhe a parte da base de conhecimento por estas palavras (gymcoach/src/montar.ts).
 */
export function breakLine(state: CoachFactsState, now: number): string {
  const ret = returnStatus(suggestContext(state, now))
  if (ret?.phase === 'break') return `- Pausa: parado há ${offLabel(ret.offDays)}. O próximo treino é volta de pausa (desconto típico de ${Math.round(ret.discount * 100)}%).`
  if (ret?.phase === 'ramp') return `- Volta de pausa: voltou depois de ${offLabel(ret.offDays)} parado; rampa de volta até ${ret.endsAt ? ddmm(ret.endsAt) : 'algumas semanas'}.`
  if (ret?.phase === 'plan') return `- Modo retorno manual ligado${ret.endsAt ? ` até ${ddmm(ret.endsAt)}` : ''}.`
  return '- Sem pausa recente (14 dias ou mais).'
}

/** Lesões ativas ou liberadas há menos de 6 semanas, uma linha cada (iguais em todas as análises). */
export function injuryLines(state: CoachFactsState, now: number): string[] {
  const injuries = injuryEvents(state.events).filter((ev) => ev.date <= now && (ev.clearedAt == null || ev.clearedAt > now - 42 * DAY))
  return injuries.map((ev) => {
    const part = ev.bodyPart ? ` (${BODY_PART_LABEL[ev.bodyPart].toLowerCase()})` : ''
    const status = ev.clearedAt == null || ev.clearedAt > now ? 'sem liberação' : `liberada em ${ddmm(ev.clearedAt)}`
    return `- Lesão: ${ev.title}${part}, desde ${ddmm(ev.date)}, ${status}${ev.immobilized ? ', houve imobilização' : ''}.`
  })
}

/** A linha `- Nome | permitido: ... | app: ... | observações` (lida pelo Coach em gymcoach/src/fatos.ts). */
export function factLine(f: ExerciseFact): string {
  return `- ${f.name} | permitido: ${f.allowed.join(', ')} | app: ${f.detail}${f.notes.length ? ` | ${f.notes.join('; ')}` : ''}`
}

/** Séries feitas de um registro, como no texto do treino: "20kg×8, 20kg×6 (3/3 blocos)", "ativ 10kg×15, 10kg×4", "40s". */
export function setsText(e: ExerciseLog): string {
  return e.sets
    .filter((x) => x.done)
    .map((x, idx) => {
      if (e.def.type === 'isometric') return `${e.def.duration}s`
      const label = e.def.type === 'myo' ? (idx === 0 ? 'ativ ' : '') : ''
      const blocks = e.def.type === 'cluster' ? ` (${(x.blocks ?? []).filter(Boolean).length}/${e.def.miniBlocks.length} blocos)` : ''
      return `${label}${num(x.load ?? 0)}kg×${setReps(x, e.def)}${blocks}`
    })
    .join(', ')
}

/** Linhas gerais: datas, pausa, frequência, volume por músculo, check-in, lesões, peso. */
function generalLines(state: CoachFactsState, s: Session | undefined, now: number): string[] {
  const out: string[] = []
  const done = finishedSessions(state.sessions)
  const last = done[0]
  if (last) {
    const since = Math.floor((now - last.startedAt) / DAY)
    const before = done[1]
    const gap = before ? Math.floor((last.startedAt - before.startedAt) / DAY) : null
    out.push(`- Último treino: ${since === 0 ? 'hoje' : `há ${since} dias`} (${ddmm(last.startedAt)})${gap != null ? `; intervalo até o treino anterior: ${gap} dias` : ''}.`)
  }

  out.push(breakLine(state, now))

  const c = consistency(state.sessions, state.settings.weeklyGoal, 28, now)
  out.push(`- Frequência (últimos ${c.days} dias): ${c.done} de ${c.planned} treinos planejados (${c.pct}%; meta ${state.settings.weeklyGoal} por semana)${c.pausedDays ? `, com ${c.pausedDays} dias de pausa` : ''}.`)

  // contagem pela regra única de séries (countSets em src/domain/volume.ts), via setsPerMuscle
  const avg = muscleAverage(state.sessions, state.library, weekStart(now), 4)
  const muscles = MUSCLES.filter((m) => avg.avg[m] > 0).map((m) => `${MUSCLE_LABEL[m]} ${num(roundHalf(avg.avg[m]))}`)
  if (muscles.length) out.push(`- Séries válidas por semana, por músculo (média de ${avg.weeks} semana${avg.weeks === 1 ? '' : 's'} com treino; principal = 1, secundário = 0,5): ${muscles.join(' · ')}.`)

  const ci = s?.checkin
  if (ci) {
    if (ci.ok && !ci.items.length) out.push('- Check-in do treino em foco: "Estou bem".')
    else {
      const parts = ci.items.map((i) => ADVERSITY_INFO[i].label)
      if (ci.bodyBattery != null) parts.push(`Body Battery ${ci.bodyBattery}`)
      if (ci.painPart) parts.push(`dor em: ${BODY_PART_LABEL[ci.painPart].toLowerCase()}`)
      if (ci.note) parts.push(`nota: ${quote(ci.note)}`)
      out.push(`- Check-in do treino em foco: ${parts.join(' · ') || 'respondido sem itens'}.`)
    }
  }
  if (s?.note) out.push(`- Nota do treino em foco: ${quote(s.note)}.`)

  out.push(...injuryLines(state, now))

  const weights = state.body.filter((b) => b.weight != null && b.date <= now).sort((a, b) => b.date - a.date)
  if (weights.length) {
    const w = weights[0]
    const old = weights.find((b) => b.date <= w.date - 28 * DAY)
    const delta = old ? ` (${w.weight! - old.weight! >= 0 ? '+' : '−'}${num(Math.abs(Math.round((w.weight! - old.weight!) * 10) / 10))} kg em relação a ${ddmm(old.date)})` : ''
    const waist = state.body.filter((b) => b.waist != null && b.date <= now).sort((a, b) => b.date - a.date)[0]
    out.push(`- Peso corporal: ${num(w.weight!)} kg em ${ddmm(w.date)}${delta}${waist ? `; cintura ${num(waist.waist!)} cm` : ''}.`)
  }
  return out
}

/** Seção de texto "# Fatos calculados pelo app", para o coachContext. */
export function coachFacts(state: CoachFactsState, focus: Session | undefined, now: number): string {
  const s = sessionInFocus(state.sessions, focus)
  const lines = [
    '# Fatos calculados pelo app',
    `Contas exatas do GymApp em ${new Date(now).toLocaleDateString('pt-BR')}. Use estes números, não recalcule.`,
    ...generalLines(state, s, now),
  ]
  const logs = (s?.blocks ?? []).flatMap((b) => b.exercises.filter((e) => !sideWarmup(s!, b, e.exerciseId))).filter((e) => e.sets.some((x) => x.done))
  if (logs.length) {
    lines.push('', '## Próximo treino de cada exercício (motor de carga do app)')
    lines.push('Formato: nome | ações permitidas ao Coach | decisão do app | observações.')
    for (const log of logs) {
      lines.push(factLine(exerciseFact(state, log, now)))
    }
  }
  return lines.join('\n')
}
