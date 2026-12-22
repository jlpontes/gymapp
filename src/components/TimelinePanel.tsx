import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { useNow } from '../lib/useNow'
import { Button, Field, Segmented, Sheet, Switch } from './ui'
import { CHOSEN, UNCHOSEN } from './tones'
import { usePhotos } from '../db/photos'
import { num } from '../lib/format'
import { BODY_PARTS, BODY_PART_LABEL, bodyPartInput, usesBodyPart } from '../domain/bodyParts'
import { dayStart } from '../domain/dates'
import {
  buildJourney, groupJourney, journeyHeadline, JOURNEY_FILTERS, type JourneyFilter, type JourneyGroup, type JourneyInput, type JourneyItem,
  type PhotoDay, type Pose,
} from '../domain/journey'
import { ReturnPlanSheet } from './ReturnBanner'
import { PhotoCompareSheet, PhotoThumbs } from './JourneyPhotos'
import type { BodyPart, TimelineEvent } from '../types'

/** Ponto colorido de cada tipo (a cor nunca é o único sinal: o texto diz o que é). */
const DOT: Record<JourneyItem['kind'], string> = {
  first: 'bg-fg',
  pr: 'bg-fg',
  milestone: 'bg-accent',
  routine: 'bg-soft',
  break: 'bg-line-strong',
  injury: 'bg-injury',
  cleared: 'bg-injury',
  event: 'bg-info',
  photo: 'bg-photo',
  measure: 'bg-measure',
}

/** Quantos grupos (meses ou fichas) aparecem por vez. */
const PAGE = 12

const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : '=')

/** Resumo do grupo: "13 treinos · peso médio 83,0 kg (−0,6) · cintura 85 cm (−1) · 27 recordes". */
function groupLine(g: JourneyGroup): string {
  const parts = [`${g.workouts} treino${g.workouts === 1 ? '' : 's'}`]
  if (g.weight != null) parts.push(`peso médio ${num(g.weight)} kg${g.weightDelta != null ? ` (${signed(g.weightDelta)})` : ''}`)
  if (g.waist != null) parts.push(`cintura ${num(g.waist)} cm${g.waistDelta != null ? ` (${signed(g.waistDelta)})` : ''}`)
  if (g.records) parts.push(`${g.records} recorde${g.records === 1 ? '' : 's'}`)
  return parts.join(' · ')
}

/** Progresso › Jornada: a história por mês ou por ficha, com filtros, marcos automáticos, pausas, lesões e fotos. */
export function TimelinePanel() {
  const { state, update, checkpoint } = useStore()
  const nav = useNav()
  const now = useNow()
  const photos = usePhotos()
  const [editing, setEditing] = useState<TimelineEvent | null>(null)
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const [planOpen, setPlanOpen] = useState(false)
  const [by, setBy] = useState<'month' | 'routine'>('month')
  const [filter, setFilter] = useState<JourneyFilter>('all')
  const [limit, setLimit] = useState(PAGE)
  const [compare, setCompare] = useState<{ day: number; pose: Pose } | null>(null)

  // dias com foto e as poses de cada um (as fotos em si continuam no banco de fotos)
  const photoDays = useMemo<PhotoDay[]>(() => {
    const m = new Map<number, Set<Pose>>()
    for (const p of photos ?? []) m.set(dayStart(p.date), (m.get(dayStart(p.date)) ?? new Set()).add(p.pose))
    const order: Pose[] = ['front', 'side', 'back']
    return [...m.entries()].map(([day, poses]) => ({ day, poses: order.filter((x) => poses.has(x)) })).sort((a, b) => a.day - b.day)
  }, [photos])
  const input = useMemo<JourneyInput>(
    () => ({ sessions: state.sessions, library: state.library, events: state.events, routines: state.routines, meta: state.meta, body: state.body, photoDays }),
    [state.sessions, state.library, state.events, state.routines, state.meta, state.body, photoDays],
  )
  const items = useMemo(() => buildJourney(input, now), [input, now])
  const groups = useMemo(() => groupJourney(items, input, by, filter, now), [items, input, by, filter, now])
  const headline = useMemo(() => journeyHeadline(input, items, now), [input, items, now])
  const eventsById = useMemo(() => new Map(state.events.map((e) => [e.id, e])), [state.events])

  const toggle = (key: string) =>
    setExpanded((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })

  const open = (it: JourneyItem) => {
    if (it.exerciseId) return () => nav.openExercise(it.exerciseId!)
    const ev = it.eventId ? eventsById.get(it.eventId) : undefined
    if (ev) return () => setEditing(ev)
    if (it.photoDay != null && photos?.length) {
      const pose = photoDays.find((d) => d.day === it.photoDay)?.poses[0]
      if (pose) return () => setCompare({ day: it.photoDay!, pose })
    }
    return null
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => setEditing({ id: crypto.randomUUID(), date: Date.now(), title: '' })}>+ Marco</Button>
        <Button onClick={() => setEditing({ id: crypto.randomUUID(), date: Date.now(), title: '', kind: 'injury' })}>+ Lesão</Button>
      </div>
      <button onClick={() => setPlanOpen(true)} className="min-h-11 w-full rounded-control px-1 text-left text-footnote text-muted">
        Voltando de pausa ou lesão? <span className="font-semibold text-info-fg">{state.meta.returnPlan ? `Modo retorno: ${state.meta.returnPlan.weeks} semanas` : 'Modo retorno'}</span>
      </button>
      {planOpen && <ReturnPlanSheet onClose={() => setPlanOpen(false)} />}

      {headline && (
        <section className="rounded-card bg-surface p-4 ring-1 ring-line">
          <h2 className="text-caption font-bold uppercase tracking-wider text-subtle">Sua história até aqui</h2>
          <p className="mt-1 text-footnote text-soft">{headline}</p>
        </section>
      )}

      {items.length > 0 && (
        <div className="space-y-2">
          <Segmented options={[{ value: 'month', label: 'Por mês' }, { value: 'routine', label: 'Por ficha' }]} value={by} onChange={(v) => { setBy(v); setLimit(PAGE) }} />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Mostrar na Jornada">
            {JOURNEY_FILTERS.map((f) => (
              <button
                key={f.value}
                aria-pressed={filter === f.value}
                onClick={() => { setFilter(f.value); setLimit(PAGE) }}
                className={`min-h-11 rounded-control px-3 text-footnote ${filter === f.value ? CHOSEN : `${UNCHOSEN} font-semibold`}`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {items.length === 0 && <p className="px-1 text-footnote text-subtle">Recordes, trocas de ficha, pausas, marcos, peso, medidas e fotos aparecem aqui mês a mês.</p>}
      {items.length > 0 && groups.length === 0 && <p className="px-1 text-footnote text-subtle">Nada deste tipo ainda.</p>}

      {groups.slice(0, limit).map((g) => {
        const showAll = expanded.has(g.key)
        const list = showAll ? [...g.items, ...g.moreRecords].sort((a, b) => b.ts - a.ts) : g.items
        return (
          <section key={g.key} className="rounded-card bg-surface p-4 ring-1 ring-line">
            <h2 className="font-bold">{g.title}</h2>
            {g.subtitle && <p className="text-caption text-subtle">{g.subtitle}</p>}
            <p className="mb-3 text-footnote text-muted">{groupLine(g)}</p>
            {photos && g.photoDay != null && (filter === 'all' || filter === 'body') && (
              <PhotoThumbs photos={photos} day={g.photoDay} onOpen={(pose) => setCompare({ day: g.photoDay!, pose })} />
            )}
            {list.length > 0 && (
              <ol className="space-y-2 border-l border-line-strong pl-4">
                {list.map((it) => {
                  const action = open(it)
                  const star = it.kind === 'pr' || it.milestone === 'load'
                  const body = (
                    <>
                      <span className="block text-footnote">
                        {star && <span aria-hidden>★ </span>}
                        {it.kind === 'break' && <span aria-hidden>⏸ </span>}
                        {it.text}
                      </span>
                      {it.detail && <span className={`block text-caption ${it.kind === 'injury' ? 'text-injury' : 'text-muted'}`}>{it.detail}</span>}
                      <span className="block text-caption text-subtle">{new Date(it.ts).toLocaleDateString('pt-BR')}</span>
                    </>
                  )
                  return (
                    <li key={it.id} className="relative">
                      <span aria-hidden className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${DOT[it.kind]}`} />
                      {action ? (
                        <button className="min-h-11 w-full text-left active:bg-fg/5" onClick={action}>{body}</button>
                      ) : (
                        <div className="py-1">{body}</div>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
            {g.moreRecords.length > 0 && (
              <button className="mt-1 min-h-11 text-footnote font-semibold text-accent-fg" onClick={() => toggle(g.key)}>
                {showAll ? 'Mostrar só os principais' : `Ver todos os ${g.moreRecords.length + list.filter((i) => i.kind === 'pr' || i.milestone === 'load').length} recordes`}
              </button>
            )}
          </section>
        )
      })}

      {groups.length > limit && (
        <Button className="w-full" onClick={() => setLimit(limit + PAGE)}>
          {by === 'month' ? 'Mostrar meses anteriores' : 'Mostrar fichas anteriores'}
        </Button>
      )}

      {compare && photos && (
        <PhotoCompareSheet photos={photos} days={photoDays} after={compare.day} pose={compare.pose} input={input} items={items} onClose={() => setCompare(null)} />
      )}

      {editing && (
        <EventSheet
          ev={editing}
          exists={state.events.some((e) => e.id === editing.id)}
          onClose={() => setEditing(null)}
          onSave={(ev) => update((d) => { const i = d.events.findIndex((e) => e.id === ev.id); if (i === -1) d.events.push(ev); else d.events[i] = ev })}
          onDelete={async () => { await checkpoint(`Antes de excluir “${editing.title}”`); update((d) => { d.events = d.events.filter((e) => e.id !== editing.id) }) }}
        />
      )}
    </div>
  )
}

const dateValue = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const parseDate = (v: string) => {
  const [y, mo, da] = v.split('-').map(Number)
  return new Date(y, mo - 1, da, 12).getTime()
}

function EventSheet({ ev, exists, onClose, onSave, onDelete }: { ev: TimelineEvent; exists: boolean; onClose: () => void; onSave: (e: TimelineEvent) => void; onDelete: () => void }) {
  const { state } = useStore()
  const [e, setE] = useState(ev)
  const injury = e.kind === 'injury'
  const input = 'h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent'
  // Exercícios das fichas que usam a parte lesionada (o motor reduz a carga e avisa nesses)
  const affected = useMemo(() => {
    if (!injury || !e.bodyPart) return []
    const part = e.bodyPart
    const names = new Map<string, string>()
    for (const w of state.workouts)
      for (const b of w.blocks)
        for (const x of b.exercises)
          if (x.type !== 'isometric' && x.equipment !== 'bodyweight' && usesBodyPart(bodyPartInput(x, state.library), part)) names.set(x.id, x.name)
    return [...names.values()]
  }, [injury, e.bodyPart, state.workouts, state.library])
  const setKind = (k: 'event' | 'injury') =>
    setE(k === 'injury' ? { ...e, kind: 'injury' } : { id: e.id, date: e.date, title: e.title, ...(e.note ? { note: e.note } : {}) })
  const canSave = injury ? !!e.bodyPart : !!e.title.trim()
  const save = () => {
    const title = e.title.trim() || (injury && e.bodyPart ? `Lesão: ${BODY_PART_LABEL[e.bodyPart].toLowerCase()}` : '')
    onSave({ ...e, title })
    onClose()
  }
  return (
    <Sheet title={exists ? (injury ? 'Lesão' : 'Marco') : injury ? 'Nova lesão' : 'Novo marco'} onClose={onClose}>
      <div className="space-y-4">
        <Segmented options={[{ value: 'event', label: 'Marco' }, { value: 'injury', label: 'Lesão' }]} value={injury ? 'injury' : 'event'} onChange={setKind} />
        <Field label="O que aconteceu">
          <input
            autoFocus={!injury}
            className={input}
            value={e.title}
            placeholder={injury ? 'ex: quebrei o dedo' : 'ex: férias, viagem, voltei a treinar'}
            onChange={(x) => setE({ ...e, title: x.target.value })}
          />
        </Field>
        <Field label={injury ? 'Data da lesão' : 'Data'}>
          <input type="date" className={input} value={dateValue(e.date)} onChange={(x) => { if (x.target.value) setE({ ...e, date: parseDate(x.target.value) }) }} />
        </Field>
        {injury && (
          <>
            <div>
              <p className="mb-1 text-footnote font-medium text-muted">Parte do corpo</p>
              <div className="grid grid-cols-3 gap-1.5">
                {BODY_PARTS.map((p: BodyPart) => (
                  <button
                    key={p}
                    aria-pressed={e.bodyPart === p}
                    onClick={() => setE({ ...e, bodyPart: p })}
                    className={`min-h-11 rounded-control px-1 text-footnote font-semibold ${e.bodyPart === p ? CHOSEN : UNCHOSEN}`}
                  >
                    {BODY_PART_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>
            <Switch on={!!e.immobilized} onChange={(v) => setE({ ...e, immobilized: v || undefined })} className="rounded-control bg-surface-2 px-3 text-base">
              Imobilizado (gesso, tala)
            </Switch>
            <Field label="Liberado para treinar em" hint="Pode deixar em branco e preencher depois.">
              <input
                type="date"
                className={input}
                value={e.clearedAt ? dateValue(e.clearedAt) : ''}
                onChange={(x) => setE({ ...e, clearedAt: x.target.value ? parseDate(x.target.value) : undefined })}
              />
            </Field>
            {e.bodyPart && (
              <p className="text-footnote text-muted">
                {affected.length
                  ? <>Na volta, estes exercícios começam com carga menor e um aviso: {affected.join(', ')}.</>
                  : 'Nenhum exercício das suas fichas usa essa parte.'}
                {' '}Seus recordes não mudam.
              </p>
            )}
          </>
        )}
        <Field label="Nota">
          <input className={input} value={e.note ?? ''} onChange={(x) => setE({ ...e, note: x.target.value || undefined })} />
        </Field>
        <Button variant="primary" className="w-full text-lg" disabled={!canSave} onClick={save}>
          Salvar
        </Button>
        {exists && <button className="w-full min-h-11 text-footnote text-danger-fg" onClick={() => { onDelete(); onClose() }}>Excluir {injury ? 'lesão' : 'marco'}</button>}
      </div>
    </Sheet>
  )
}
