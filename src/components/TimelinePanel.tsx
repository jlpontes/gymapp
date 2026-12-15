import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Button, Field, Segmented, Sheet } from './ui'
import { prEvents } from '../domain/signals'
import { finishedSessions } from '../lib/progress'
import { usePhotos } from '../db/photos'
import { dateLabel, num } from '../lib/format'
import { BODY_PARTS, BODY_PART_LABEL, bodyPartInput, usesBodyPart } from '../domain/bodyParts'
import { ReturnPlanSheet } from './ReturnBanner'
import type { BodyPart, TimelineEvent } from '../types'

type Item =
  | { kind: 'pr'; ts: number; text: string; exerciseId: string }
  | { kind: 'routine'; ts: number; text: string }
  | { kind: 'event'; ts: number; text: string; note?: string; ev: TimelineEvent }
  | { kind: 'photo'; ts: number; text: string }
  | { kind: 'first'; ts: number; text: string }

const monthKey = (ts: number) => { const d = new Date(ts); return d.getFullYear() * 12 + d.getMonth() }
const monthLabel = (k: number) => {
  const s = new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return s[0].toUpperCase() + s.slice(1)
}

/** Detalhe da lesão numa linha: parte do corpo, imobilização e liberação. */
const injuryDetail = (ev: TimelineEvent) =>
  [ev.bodyPart && BODY_PART_LABEL[ev.bodyPart], ev.immobilized && 'imobilizada', ev.clearedAt && `liberada em ${dateLabel(ev.clearedAt)}`]
    .filter(Boolean)
    .join(' · ')

const DOT: Record<Item['kind'], string> = {
  pr: 'bg-accent',
  routine: 'bg-warning',
  event: 'bg-info',
  photo: 'bg-fuchsia-400',
  first: 'bg-white',
}

/** Progresso › Linha do tempo: recordes, fichas, peso médio, fotos e marcos. */
export function TimelinePanel() {
  const { state, update, checkpoint } = useStore()
  const nav = useNav()
  const photos = usePhotos()
  const [editing, setEditing] = useState<TimelineEvent | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [planOpen, setPlanOpen] = useState(false)

  const months = useMemo(() => {
    const items: Item[] = []
    const done = finishedSessions(state.sessions)
    const first = done.at(-1)
    if (first) items.push({ kind: 'first', ts: first.startedAt, text: 'Primeiro treino registrado no GymApp' })
    for (const ex of state.library)
      for (const p of prEvents(state.sessions, ex.id, ex.name))
        items.push({ kind: 'pr', ts: p.ts, exerciseId: ex.id, text: `${p.name}: ${p.kind === 'carga' ? `${num(p.value)} kg` : `1RM est. ${num(p.value)} kg`}` })
    for (const r of state.routines) items.push({ kind: 'routine', ts: r.startedAt, text: `Começou “${r.name}”` })
    if (state.meta.routineStartedAt && state.routines.length)
      items.push({ kind: 'routine', ts: state.meta.routineStartedAt, text: `Começou “${state.meta.routineName ?? 'Ficha'}”` })
    for (const ev of state.events) items.push({ kind: 'event', ts: ev.date, text: ev.title, note: ev.note, ev })
    const photoDays = new Set((photos ?? []).map((p) => new Date(p.date).toDateString()))
    for (const d of photoDays) items.push({ kind: 'photo', ts: new Date(d).getTime(), text: 'Fotos de progresso' })

    const byMonth = new Map<number, Item[]>()
    for (const it of items) byMonth.set(monthKey(it.ts), [...(byMonth.get(monthKey(it.ts)) ?? []), it])
    const workoutsByMonth = new Map<number, number>()
    for (const s of done) workoutsByMonth.set(monthKey(s.startedAt), (workoutsByMonth.get(monthKey(s.startedAt)) ?? 0) + 1)
    const weightByMonth = new Map<number, number[]>()
    for (const b of state.body) if (b.weight != null) weightByMonth.set(monthKey(b.date), [...(weightByMonth.get(monthKey(b.date)) ?? []), b.weight])

    const keys = [...new Set([...byMonth.keys(), ...workoutsByMonth.keys(), ...weightByMonth.keys()])].sort((a, b) => b - a)
    return keys.map((k) => {
      const w = weightByMonth.get(k)
      const prevW = weightByMonth.get(k - 1)
      const avg = w ? w.reduce((a, x) => a + x, 0) / w.length : undefined
      const prevAvg = prevW ? prevW.reduce((a, x) => a + x, 0) / prevW.length : undefined
      return {
        k,
        workouts: workoutsByMonth.get(k) ?? 0,
        weight: avg != null ? Math.round(avg * 10) / 10 : undefined,
        weightDelta: avg != null && prevAvg != null ? Math.round((avg - prevAvg) * 10) / 10 : undefined,
        items: (byMonth.get(k) ?? []).sort((a, b) => b.ts - a.ts),
      }
    })
  }, [state.sessions, state.library, state.routines, state.meta, state.events, state.body, photos])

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

      {months.length === 0 && <p className="px-1 text-footnote text-subtle">Recordes, trocas de ficha, peso médio e fotos aparecem aqui mês a mês.</p>}

      {months.map((m) => {
        const prs = m.items.filter((i) => i.kind === 'pr')
        const others = m.items.filter((i) => i.kind !== 'pr')
        const showAll = expanded === m.k
        return (
          <section key={m.k} className="rounded-card bg-surface p-4 ring-1 ring-line">
            <h2 className="font-bold">{monthLabel(m.k)}</h2>
            <p className="mb-3 text-footnote text-muted">
              {m.workouts} treino{m.workouts === 1 ? '' : 's'}
              {m.weight != null && <> · peso médio {num(m.weight)} kg{m.weightDelta != null && <> ({m.weightDelta > 0 ? '+' : ''}{num(m.weightDelta)})</>}</>}
              {prs.length > 0 && <> · {prs.length} recorde{prs.length > 1 ? 's' : ''}</>}
            </p>
            <ol className="space-y-2 border-l border-white/10 pl-4">
              {[...others, ...(showAll ? prs : prs.slice(0, 4))].sort((a, b) => b.ts - a.ts).map((it, i) => (
                <li key={i} className="relative">
                  <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${it.kind === 'event' && it.ev.kind === 'injury' ? 'bg-rose-400' : DOT[it.kind]}`} />
                  {(() => {
                    const body = (
                      <>
                        <span className="block text-footnote">
                          {it.kind === 'pr' ? <span aria-hidden>🏆 </span> : null}
                          {it.kind === 'event' && it.ev.kind === 'injury' ? <span aria-hidden>🩹 </span> : null}
                          {it.text}
                        </span>
                        {it.kind === 'event' && it.ev.kind === 'injury' && <span className="block text-caption text-rose-300">Lesão · {injuryDetail(it.ev)}</span>}
                        <span className="block text-caption text-subtle">{dateLabel(it.ts)}{it.kind === 'event' && it.note ? ` · ${it.note}` : ''}</span>
                      </>
                    )
                    // Só recordes e marcos abrem algo; o resto é texto (o VoiceOver não anuncia como botão)
                    if (it.kind !== 'pr' && it.kind !== 'event') return <div className="py-1">{body}</div>
                    return (
                      <button
                        className="min-h-11 w-full text-left"
                        onClick={() => {
                          if (it.kind === 'pr') nav.openExercise(it.exerciseId)
                          if (it.kind === 'event') setEditing(it.ev)
                        }}
                      >
                        {body}
                      </button>
                    )
                  })()}
                </li>
              ))}
            </ol>
            {prs.length > 4 && (
              <button className="mt-1 min-h-11 text-footnote font-semibold text-accent-fg" onClick={() => setExpanded(showAll ? null : m.k)}>
                {showAll ? 'Mostrar menos' : `Ver os ${prs.length} recordes`}
              </button>
            )}
          </section>
        )
      })}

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
                    className={`min-h-11 rounded-control px-1 text-footnote font-semibold ${e.bodyPart === p ? 'bg-rose-400 text-black' : 'bg-surface-2 text-soft'}`}
                  >
                    {BODY_PART_LABEL[p]}
                  </button>
                ))}
              </div>
            </div>
            <button
              role="switch"
              aria-checked={!!e.immobilized}
              onClick={() => setE({ ...e, immobilized: !e.immobilized || undefined })}
              className="flex min-h-12 w-full items-center justify-between rounded-control bg-surface-2 px-3 text-left text-base"
            >
              <span>Imobilizado (gesso, tala)</span>
              <span aria-hidden className={`flex h-7 w-12 items-center rounded-full p-0.5 ${e.immobilized ? 'justify-end bg-rose-400' : 'justify-start bg-neutral-600'}`}>
                <span className="h-6 w-6 rounded-full bg-white" />
              </span>
            </button>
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
