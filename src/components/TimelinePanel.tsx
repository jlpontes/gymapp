import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Button, Field, Sheet } from './ui'
import { prEvents } from '../domain/signals'
import { finishedSessions } from '../lib/progress'
import { usePhotos } from '../db/photos'
import { dateLabel, num } from '../lib/format'
import type { TimelineEvent } from '../types'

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

const DOT: Record<Item['kind'], string> = {
  pr: 'bg-emerald-500',
  routine: 'bg-amber-400',
  event: 'bg-sky-400',
  photo: 'bg-fuchsia-400',
  first: 'bg-white',
}

/** Progresso › Linha do tempo: recordes, fichas, peso médio, fotos e marcos. */
export function TimelinePanel() {
  const { state, update } = useStore()
  const nav = useNav()
  const photos = usePhotos()
  const [editing, setEditing] = useState<TimelineEvent | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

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
      <Button className="w-full" onClick={() => setEditing({ id: crypto.randomUUID(), date: Date.now(), title: '' })}>
        + Marco (lesão, férias, viagem…)
      </Button>

      {months.length === 0 && <p className="px-1 text-sm text-neutral-500">Recordes, trocas de ficha, peso médio e fotos aparecem aqui mês a mês.</p>}

      {months.map((m) => {
        const prs = m.items.filter((i) => i.kind === 'pr')
        const others = m.items.filter((i) => i.kind !== 'pr')
        const showAll = expanded === m.k
        return (
          <section key={m.k} className="rounded-2xl bg-neutral-900 p-4 ring-1 ring-white/5">
            <h2 className="font-bold">{monthLabel(m.k)}</h2>
            <p className="mb-3 text-sm text-neutral-400">
              {m.workouts} treino{m.workouts === 1 ? '' : 's'}
              {m.weight != null && <> · peso médio {num(m.weight)} kg{m.weightDelta != null && <> ({m.weightDelta > 0 ? '+' : ''}{num(m.weightDelta)})</>}</>}
              {prs.length > 0 && <> · {prs.length} recorde{prs.length > 1 ? 's' : ''}</>}
            </p>
            <ol className="space-y-2 border-l border-white/10 pl-4">
              {[...others, ...(showAll ? prs : prs.slice(0, 4))].sort((a, b) => b.ts - a.ts).map((it, i) => (
                <li key={i} className="relative">
                  <span className={`absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full ${DOT[it.kind]}`} />
                  {(() => {
                    const body = (
                      <>
                        <span className="block text-sm">{it.kind === 'pr' ? <span aria-hidden>🏆 </span> : null}{it.text}</span>
                        <span className="block text-xs text-neutral-500">{dateLabel(it.ts)}{it.kind === 'event' && it.note ? ` · ${it.note}` : ''}</span>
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
              <button className="mt-1 min-h-11 text-sm font-semibold text-emerald-400" onClick={() => setExpanded(showAll ? null : m.k)}>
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
          onDelete={() => update((d) => { d.events = d.events.filter((e) => e.id !== editing.id) })}
        />
      )}
    </div>
  )
}

function EventSheet({ ev, exists, onClose, onSave, onDelete }: { ev: TimelineEvent; exists: boolean; onClose: () => void; onSave: (e: TimelineEvent) => void; onDelete: () => void }) {
  const [e, setE] = useState(ev)
  const d = new Date(e.date)
  const value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const input = 'h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none focus:ring-2 focus:ring-emerald-500'
  return (
    <Sheet title={exists ? 'Marco' : 'Novo marco'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="O que aconteceu">
          <input autoFocus className={input} value={e.title} placeholder="ex: dor no ombro, férias, voltei a treinar" onChange={(x) => setE({ ...e, title: x.target.value })} />
        </Field>
        <Field label="Data">
          <input type="date" className={input} value={value} onChange={(x) => { if (!x.target.value) return; const [y, mo, da] = x.target.value.split('-').map(Number); setE({ ...e, date: new Date(y, mo - 1, da, 12).getTime() }) }} />
        </Field>
        <Field label="Nota">
          <input className={input} value={e.note ?? ''} onChange={(x) => setE({ ...e, note: x.target.value || undefined })} />
        </Field>
        <Button variant="primary" className="w-full text-lg" disabled={!e.title.trim()} onClick={() => { onSave({ ...e, title: e.title.trim() }); onClose() }}>
          Salvar
        </Button>
        {exists && <button className="w-full min-h-11 text-sm text-red-400" onClick={() => { onDelete(); onClose() }}>Excluir marco</button>}
      </div>
    </Sheet>
  )
}
