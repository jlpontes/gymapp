import type { AppState, BodyEntry, LibraryExercise, RoutineVersion, Session, TimelineEvent } from '../types'
import { finishedSessions } from '../lib/progress'
import { num } from '../lib/format'
import { BODY_RANGES, dailySeries, MEASURES, weightTrend, type MeasureKey } from './body'
import { BODY_PART_LABEL } from './bodyParts'
import { trainingBreaks } from './breaks'
import { addDays, dayStart } from './dates'
import { exerciseProfile } from './library'
import { exerciseRecords, recordShort } from './records'
import { dayCount, routinePeriods } from './reports'
import { shortDate } from './reportText'
import { BREAK_DAYS, comebacks, entriesFor, prEvents } from './signals'

/*
 * Jornada: a linha do tempo do desenvolvimento físico, montada na hora a partir do histórico (nada é gravado).
 * Recordes, fichas, pausas, lesões, fotos, medidas e marcos automáticos ("100º treino", "primeira vez com 30 kg").
 * Marcos e lesões manuais continuam sendo os `events` (editáveis na tela). Regras: docs/DECISOES.md (padrão de 22/12/2026).
 */

export type Pose = 'front' | 'side' | 'back'
export const POSE_NAME: Record<Pose, string> = { front: 'frente', side: 'lado', back: 'costas' }

/** Um dia com fotos de progresso e as poses daquele dia (as fotos em si ficam no banco de fotos). */
export interface PhotoDay {
  day: number
  poses: Pose[]
}

export interface JourneyInput {
  sessions: Session[]
  library: LibraryExercise[]
  events: readonly TimelineEvent[]
  routines: RoutineVersion[]
  meta: AppState['meta']
  body: BodyEntry[]
  photoDays: PhotoDay[]
}

export type JourneyKind = 'first' | 'photo' | 'measure' | 'pr' | 'milestone' | 'routine' | 'break' | 'injury' | 'cleared' | 'event'
export type MilestoneKind = 'count' | 'anniversary' | 'load' | 'comeback'

export interface JourneyItem {
  /** Estável: a mesma entrada dá os mesmos ids (a lista não pisca) */
  id: string
  kind: JourneyKind
  ts: number
  text: string
  detail?: string
  milestone?: MilestoneKind
  exerciseId?: string
  /** Marco ou lesão manual (abre a edição) */
  eventId?: string
  /** Dia das fotos (abre a comparação) */
  photoDay?: number
  /** Recordes e marcos de carga: quanto importa (para mostrar só os que importam) */
  score?: number
}

const DAY = 86_400_000

// ---------------------------------------------------------------- marcos automáticos

/** Contagens de treinos que viram marco: 10, 25, 50, 100 e depois a cada 50 (o 1º é "Primeiro treino"). */
export function isCountMilestone(n: number): boolean {
  return n === 10 || n === 25 || n === 50 || (n >= 100 && n % 50 === 0)
}

/** Degrau de carga por equipamento (convenção do app: halter = carga de 1 halter). Peso do corpo: sem marco. */
export function loadStep(equipment: LibraryExercise['equipment']): number | null {
  switch (equipment) {
    case 'dumbbell':
      return 5
    case 'legpress':
      return 50
    case 'bodyweight':
      return null
    default:
      return 10
  }
}

const ordinal = (n: number) => `${n}º`

/**
 * Marcos calculados do histórico: nº de treinos, aniversários, primeira vez com um número redondo de carga
 * e "voltou ao nível de antes" depois de uma pausa ou lesão.
 */
export function milestones(input: Pick<JourneyInput, 'sessions' | 'library' | 'events'>, now: number): (JourneyItem & { sessionKey?: string })[] {
  const out: (JourneyItem & { sessionKey?: string })[] = []
  const done = [...finishedSessions(input.sessions)].reverse()
  done.forEach((s, i) => {
    const n = i + 1
    if (isCountMilestone(n)) out.push({ id: `m-count-${n}`, kind: 'milestone', milestone: 'count', ts: s.startedAt, text: `${ordinal(n)} treino` })
  })
  const first = done[0]?.startedAt
  if (first != null) {
    const d = new Date(first)
    for (let months = 6; ; months += months === 6 ? 6 : 12) {
      const ts = new Date(d.getFullYear(), d.getMonth() + months, d.getDate(), d.getHours()).getTime()
      if (ts > now) break
      const years = months / 12
      out.push({ id: `m-anniv-${months}`, kind: 'milestone', milestone: 'anniversary', ts, text: months === 6 ? '6 meses de GymApp' : `${years} ${years === 1 ? 'ano' : 'anos'} de GymApp` })
    }
  }
  for (const ex of input.library) {
    const step = loadStep(ex.equipment)
    const rec = exerciseRecords(input.sessions, ex.id)
    if (step && rec && !rec.isometric) {
      for (const e of rec.events) {
        if (e.kind !== 'carga' || e.value < step) continue
        const mark = Math.floor(e.value / step) * step
        if (mark <= e.prev) continue
        out.push({
          id: `m-load-${ex.id}-${mark}`, kind: 'milestone', milestone: 'load', ts: e.ts, exerciseId: ex.id, sessionKey: `${e.ts}|${ex.id}`,
          text: `Primeira vez com ${num(mark)} kg: ${ex.name}`, detail: ex.equipment === 'dumbbell' ? 'carga de 1 halter' : undefined,
          score: 100 + mark / step,
        })
      }
    }
    const entries = entriesFor(input.sessions, ex.id)
    const backs = comebacks(entries, input.events)
    for (const c of backs) {
      const before = Math.max(...entries.slice(0, c.index).map((x) => x.bestE1rm))
      const next = backs.find((x) => x.index > c.index)?.index ?? entries.length
      const j = entries.findIndex((x, k) => k >= c.index && k < next && x.bestE1rm >= before)
      if (j === -1) continue
      out.push({
        id: `m-back-${ex.id}-${c.ts}`, kind: 'milestone', milestone: 'comeback', ts: entries[j].ts, exerciseId: ex.id,
        text: `Voltou ao nível de antes: ${ex.name}`, detail: `1RM est. ${num(entries[j].bestE1rm)} kg (antes ${num(before)} kg)`, score: 90,
      })
    }
  }
  return out
}

// ---------------------------------------------------------------- linha do tempo

const injuryDetail = (ev: TimelineEvent) =>
  [ev.bodyPart && BODY_PART_LABEL[ev.bodyPart], ev.immobilized && 'imobilizada', ev.clearedAt && `liberada em ${shortDate(ev.clearedAt)}`].filter(Boolean).join(' · ')

/** Mesma faixa válida das contas do corpo (body.ts): valor estranho não entra. */
const validMeasure = (key: MeasureKey, v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= BODY_RANGES[key][0] && v <= BODY_RANGES[key][1]

/** Peso perto de uma data: média dos dias com pesagem até 3 dias antes ou depois (janela de 7 dias). */
export function weightNear(body: BodyEntry[], ts: number): number | null {
  const day = dayStart(ts)
  const pts = dailySeries(body, 'weight').filter((p) => Math.abs(p.ts - day) <= 3 * DAY + 3600_000)
  return pts.length ? Math.round((pts.reduce((a, p) => a + p.v, 0) / pts.length) * 10) / 10 : null
}

/** Medida mais próxima de uma data, até 7 dias antes ou depois. */
export function measureNear(body: BodyEntry[], key: MeasureKey | 'bodyFat', ts: number): number | null {
  const day = dayStart(ts)
  let best: { d: number; v: number } | null = null
  for (const p of dailySeries(body, key)) {
    const d = Math.abs(p.ts - day)
    if (d <= 7 * DAY + 3600_000 && (!best || d < best.d)) best = { d, v: p.v }
  }
  return best ? Math.round(best.v * 10) / 10 : null
}

/** Score de um recorde: carga > reps > 1RM, multiarticular vale mais, e o ganho sobre o anterior. */
function prScore(kind: 'carga' | 'reps' | '1RM', compound: boolean, value: number, prev: number): number {
  const base = { carga: 30, reps: 20, '1RM': 10 }[kind]
  const gain = prev > 0 ? Math.min(0.5, value / prev - 1) : 0
  return base + (compound ? 15 : 0) + gain * 40
}

/** Todos os itens da Jornada, do mais novo para o mais antigo. */
export function buildJourney(input: JourneyInput, now: number): JourneyItem[] {
  const items: JourneyItem[] = []
  const done = finishedSessions(input.sessions)
  const first = done.at(-1)
  if (first) items.push({ id: 'first', kind: 'first', ts: first.startedAt, text: 'Primeiro treino registrado no GymApp' })

  // marcos de carga substituem o recorde do mesmo exercício no mesmo treino (uma linha só)
  const ms = milestones(input, now)
  const replaced = new Set(ms.map((m) => m.sessionKey).filter(Boolean))
  items.push(...ms)
  for (const ex of input.library) {
    const compound = exerciseProfile(ex).compound
    for (const p of prEvents(input.sessions, ex.id, ex.name)) {
      if (replaced.has(`${p.ts}|${ex.id}`)) continue
      items.push({ id: `pr-${ex.id}-${p.ts}`, kind: 'pr', ts: p.ts, exerciseId: ex.id, text: `${ex.name}: ${recordShort(p)}`, score: prScore(p.kind, compound, p.value, p.prev) })
    }
  }

  const sessionsIn = (from: number, to: number) => done.filter((s) => s.startedAt >= from && s.startedAt < to)
  const prsIn = (from: number, to: number) => items.filter((i) => (i.kind === 'pr' || i.milestone === 'load') && i.ts >= from && i.ts < to).length
  const sorted = [...input.routines].filter((r) => typeof r.startedAt === 'number').sort((a, b) => a.startedAt - b.startedAt)
  for (const r of sorted) {
    items.push({ id: `r-start-${r.id}`, kind: 'routine', ts: r.startedAt, text: `Começou “${r.name}”` })
    if (typeof r.endedAt === 'number') {
      const n = sessionsIn(r.startedAt, r.endedAt).length
      const p = prsIn(r.startedAt, r.endedAt)
      items.push({
        id: `r-end-${r.id}`, kind: 'routine', ts: r.endedAt - 1, text: `Encerrou “${r.name}”`,
        detail: `${n} treino${n === 1 ? '' : 's'} · ${p} recorde${p === 1 ? '' : 's'} · ${Math.max(1, Math.round(dayCount(r.startedAt, r.endedAt) / 7))} semanas`,
      })
    }
  }
  // a ficha atual só vira item quando há versões antigas (senão repete o "Primeiro treino")
  if (input.meta.routineStartedAt && sorted.length)
    items.push({ id: 'r-start-current', kind: 'routine', ts: input.meta.routineStartedAt, text: `Começou “${input.meta.routineName ?? 'Ficha 1'}”` })

  for (const b of trainingBreaks(input.sessions, now, BREAK_DAYS)) {
    // o que aconteceu durante a pausa (o dia da volta não conta: "Volta aos treinos" é a volta, não a pausa)
    const during = input.events.filter((e) => e.date >= dayStart(b.from) && e.date < dayStart(b.to)).map((e) => e.title).filter(Boolean)
    const ongoing = b.to === now
    items.push({
      id: `break-${b.from}`, kind: 'break', ts: b.from + 1,
      text: ongoing ? `Sem treinar há ${b.days} dias (desde ${shortDate(b.from)})` : `Pausa de ${b.days} dias (${shortDate(b.from)} a ${shortDate(b.to)})`,
      ...(during.length ? { detail: `durante: ${during.join(', ')}` } : {}),
    })
  }

  for (const ev of input.events) {
    if (typeof ev.date !== 'number') continue
    if (ev.kind === 'injury') {
      items.push({ id: `ev-${ev.id}`, kind: 'injury', ts: ev.date, eventId: ev.id, text: ev.title || 'Lesão', detail: ['Lesão', injuryDetail(ev), ev.note].filter(Boolean).join(' · ') })
      if (ev.clearedAt)
        items.push({ id: `ev-${ev.id}-ok`, kind: 'cleared', ts: ev.clearedAt, eventId: ev.id, text: `Liberado para treinar${ev.bodyPart ? ` (${BODY_PART_LABEL[ev.bodyPart].toLowerCase()})` : ''}` })
    } else items.push({ id: `ev-${ev.id}`, kind: 'event', ts: ev.date, eventId: ev.id, text: ev.title, ...(ev.note ? { detail: ev.note } : {}) })
  }

  for (const p of input.photoDays) {
    const w = weightNear(input.body, p.day)
    const waist = measureNear(input.body, 'waist', p.day)
    const extra = [w != null && `peso ${num(w)} kg`, waist != null && `cintura ${num(waist)} cm`].filter(Boolean).join(' · ')
    items.push({
      id: `photo-${p.day}`, kind: 'photo', ts: p.day + 1, photoDay: p.day,
      text: `Fotos de progresso · ${p.poses.map((x) => POSE_NAME[x]).join(', ')}`, ...(extra ? { detail: extra } : {}),
    })
  }

  for (const e of input.body) {
    if (typeof e.date !== 'number') continue
    const parts = MEASURES.filter((m) => validMeasure(m.key, e[m.key])).map((m) => `${m.label.toLowerCase()} ${num(e[m.key]!)}`)
    if (!parts.length) continue
    items.push({ id: `measure-${e.id}`, kind: 'measure', ts: e.date + 2, text: `Medidas: ${parts.join(' · ')} cm` })
  }

  return items.sort((a, b) => b.ts - a.ts || a.id.localeCompare(b.id))
}

// ---------------------------------------------------------------- filtros e grupos

export type JourneyFilter = 'all' | 'body' | 'records' | 'routines' | 'breaks' | 'milestones'

export const JOURNEY_FILTERS: { value: JourneyFilter; label: string }[] = [
  { value: 'all', label: 'Tudo' },
  { value: 'body', label: 'Fotos e corpo' },
  { value: 'records', label: 'Recordes' },
  { value: 'routines', label: 'Fichas' },
  { value: 'breaks', label: 'Pausas e lesões' },
  { value: 'milestones', label: 'Marcos' },
]

export function inFilter(item: JourneyItem, f: JourneyFilter): boolean {
  switch (f) {
    case 'all':
      return true
    case 'body':
      return item.kind === 'photo' || item.kind === 'measure'
    case 'records':
      return item.kind === 'pr' || item.milestone === 'load' || item.milestone === 'comeback'
    case 'routines':
      return item.kind === 'routine' || item.kind === 'first'
    case 'breaks':
      return item.kind === 'break' || item.kind === 'injury' || item.kind === 'cleared'
    case 'milestones':
      return item.kind === 'milestone' || item.kind === 'event' || item.kind === 'first'
  }
}

/** Recordes e marcos de carga: no máximo 4 por grupo à vista (os que mais importam); o resto fica em "Ver todos". */
export const RECORDS_SHOWN = 4
const isRecordLike = (i: JourneyItem) => i.kind === 'pr' || i.milestone === 'load'

export interface JourneyGroup {
  key: string
  title: string
  subtitle?: string
  from: number
  to: number
  workouts: number
  /** Recordes do grupo (inclui marcos de carga), antes do filtro */
  records: number
  weight?: number
  weightDelta?: number
  waist?: number
  waistDelta?: number
  /** Itens à vista, do mais novo para o mais antigo */
  items: JourneyItem[]
  /** Recordes escondidos (os que importam menos) */
  moreRecords: JourneyItem[]
  /** Dia de fotos mais recente do grupo (miniaturas) */
  photoDay?: number
}

const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const monthTitle = (from: number) => cap(new Date(from).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }))
const round1 = (n: number) => Math.round(n * 10) / 10

/** Grupos por mês ou por ficha (mesociclo), do mais novo para o mais antigo. */
export function groupJourney(items: JourneyItem[], input: JourneyInput, by: 'month' | 'routine', filter: JourneyFilter, now: number): JourneyGroup[] {
  const done = finishedSessions(input.sessions)
  let ranges: { key: string; title: string; subtitle?: string; from: number; to: number }[]
  if (by === 'month') {
    const keys = new Set<number>()
    const monthOf = (ts: number) => new Date(new Date(ts).getFullYear(), new Date(ts).getMonth(), 1).getTime()
    for (const i of items) keys.add(monthOf(i.ts))
    for (const s of done) keys.add(monthOf(s.startedAt))
    for (const p of dailySeries(input.body, 'weight')) keys.add(monthOf(p.ts))
    ranges = [...keys].map((from) => {
      const d = new Date(from)
      return { key: `m-${from}`, title: monthTitle(from), from, to: new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime() }
    })
  } else {
    const list = routinePeriods(input, now)
    ranges = list.map((r) => ({
      key: `r-${r.id}`, title: r.name, from: r.from, to: r.to,
      subtitle: r.current
        ? `desde ${shortDate(r.from)} · atual`
        : `${shortDate(r.from)} a ${shortDate(r.to - 1)} · ${Math.max(1, Math.round(dayCount(r.from, r.to) / 7))} semanas`,
    }))
    const firstFrom = list[0]?.from ?? now
    if (items.some((i) => i.ts < firstFrom) || done.some((s) => s.startedAt < firstFrom))
      ranges.push({ key: 'r-before', title: 'Antes das fichas', from: -Infinity, to: firstFrom })
  }
  ranges.sort((a, b) => a.from - b.from)

  const weights = dailySeries(input.body, 'weight')
  const waists = dailySeries(input.body, 'waist')
  const groups: JourneyGroup[] = []
  let prevW: number | undefined
  let prevWaist: number | undefined
  ranges.forEach((r, idx) => {
    const next = ranges[idx + 1]
    // o fim efetivo é o começo do próximo grupo (sem itens contados duas vezes)
    const to = next ? Math.min(r.to, next.from) : r.to
    const inside = (ts: number) => ts >= r.from && ts < to
    const all = items.filter((i) => inside(i.ts))
    const ws = weights.filter((p) => inside(p.ts)).map((p) => p.v)
    const weight = ws.length ? round1(ws.reduce((a, b) => a + b, 0) / ws.length) : undefined
    const waist = waists.filter((p) => inside(p.ts)).at(-1)?.v
    const filtered = all.filter((i) => inFilter(i, filter))
    const records = filtered.filter(isRecordLike).sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || b.ts - a.ts)
    const shown = new Set(records.slice(0, RECORDS_SHOWN).map((i) => i.id))
    const g: JourneyGroup = {
      key: r.key, title: r.title, ...(r.subtitle ? { subtitle: r.subtitle } : {}), from: r.from, to,
      workouts: done.filter((s) => inside(s.startedAt)).length,
      records: all.filter(isRecordLike).length,
      ...(weight != null ? { weight, ...(prevW != null ? { weightDelta: round1(weight - prevW) } : {}) } : {}),
      ...(waist != null ? { waist: round1(waist), ...(prevWaist != null ? { waistDelta: round1(waist - prevWaist) } : {}) } : {}),
      items: filtered.filter((i) => !isRecordLike(i) || shown.has(i.id)),
      moreRecords: records.slice(RECORDS_SHOWN).sort((a, b) => b.ts - a.ts),
      ...(() => {
        const p = all.find((i) => i.kind === 'photo')
        return p?.photoDay != null ? { photoDay: p.photoDay } : {}
      })(),
    }
    if (weight != null) prevW = weight
    if (waist != null) prevWaist = waist
    const visible = filter === 'all' ? all.length > 0 || g.workouts > 0 || weight != null : filtered.length > 0
    if (visible) groups.push(g)
  })
  return groups.reverse()
}

/** "Desde 28/09/2026: 24 treinos · 2 fichas · 31 recordes · peso 83,6 → 80,9 kg · cintura 90 → 88,8 cm". */
export function journeyHeadline(input: JourneyInput, items: JourneyItem[], now: number): string | null {
  const done = finishedSessions(input.sessions)
  const first = done.at(-1)
  if (!first) return null
  const parts = [`${done.length} treino${done.length === 1 ? '' : 's'}`]
  const fichas = routinePeriods(input, now).length
  parts.push(`${fichas} ficha${fichas === 1 ? '' : 's'}`)
  const recs = items.filter(isRecordLike).length
  parts.push(`${recs} recorde${recs === 1 ? '' : 's'}`)
  const trend = weightTrend(dailySeries(input.body, 'weight'))
  if (trend.length >= 2) parts.push(`peso ${num(round1(trend[0].v))} → ${num(round1(trend.at(-1)!.v))} kg`)
  const waist = dailySeries(input.body, 'waist')
  if (waist.length >= 2) parts.push(`cintura ${num(round1(waist[0].v))} → ${num(round1(waist.at(-1)!.v))} cm`)
  return `Desde ${new Date(first.startedAt).toLocaleDateString('pt-BR')}: ${parts.join(' · ')}`
}

// ---------------------------------------------------------------- antes e depois (fotos)

export type BeforeMode = 'prev' | '3m' | 'first'

/** Dia do "antes" para uma foto: a anterior da mesma pose, a mais perto de 3 meses antes, ou a primeira. */
export function photoBefore(days: PhotoDay[], after: number, pose: Pose, mode: BeforeMode): number | null {
  const list = days.filter((d) => d.day < after && d.poses.includes(pose)).map((d) => d.day).sort((a, b) => a - b)
  if (!list.length) return null
  if (mode === 'first') return list[0]
  if (mode === 'prev') return list.at(-1)!
  const target = addDays(after, -91)
  return list.reduce((best, d) => (Math.abs(d - target) < Math.abs(best - target) ? d : best), list[0])
}

export interface CompareRow {
  label: string
  before: string
  after: string
  change: string
}

const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '=')

/** Tabela "antes → depois" das fotos: peso (média de 7 dias), medidas (até 7 dias de distância), treinos e recordes entre as datas. */
export function photoCompareRows(input: JourneyInput, items: JourneyItem[], before: number, after: number): CompareRow[] {
  const rows: CompareRow[] = [{ label: 'Data', before: shortDate(before), after: shortDate(after), change: `${dayCount(before, after)} dias` }]
  const add = (label: string, a: number | null, b: number | null, unit: string) => {
    if (a == null && b == null) return
    rows.push({ label, before: a == null ? '—' : `${num(a)} ${unit}`, after: b == null ? '—' : `${num(b)} ${unit}`, change: a != null && b != null ? `${signed(round1(b - a))} ${unit}` : '—' })
  }
  add('Peso (média de 7 dias)', weightNear(input.body, before), weightNear(input.body, after), 'kg')
  for (const m of MEASURES) add(m.label, measureNear(input.body, m.key, before), measureNear(input.body, m.key, after), 'cm')
  const between = finishedSessions(input.sessions).filter((s) => s.startedAt > before && s.startedAt < addDays(after, 1)).length
  rows.push({ label: 'Treinos entre as duas', before: '', after: '', change: String(between) })
  const prs = items.filter((i) => isRecordLike(i) && i.ts > before && i.ts < addDays(after, 1)).length
  rows.push({ label: 'Recordes entre as duas', before: '', after: '', change: String(prs) })
  return rows
}
