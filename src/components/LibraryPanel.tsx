import { useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Button, Field, Sheet } from './ui'
import { MUSCLE_LABEL, MUSCLES, libraryEntry } from '../domain/muscles'
import { upsertLibrary, usedIn } from '../domain/library'
import { EQUIPMENT_LABEL } from '../lib/format'
import { newId } from '../data/seed'
import type { Equipment, LibraryExercise, Muscle } from '../types'

const EQUIPMENTS = Object.keys(EQUIPMENT_LABEL) as Equipment[]
const input = 'h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none focus:ring-2 focus:ring-emerald-500'
const chip = (on: boolean, tone: 'green' | 'amber' = 'green') =>
  `h-11 rounded-full px-3 text-sm font-semibold ${on ? (tone === 'green' ? 'bg-emerald-500 text-black' : 'bg-amber-400 text-black') : 'bg-neutral-800 text-neutral-300'}`

/** Músculo principal e secundários (chips). */
export function MuscleFields({
  muscle,
  secondary,
  onChange,
}: {
  muscle: Muscle
  secondary: Muscle[]
  onChange: (muscle: Muscle, secondary: Muscle[]) => void
}) {
  return (
    <>
      <Field label="Músculo principal">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLES.map((m) => (
            <button key={m} type="button" className={chip(muscle === m)} onClick={() => onChange(m, secondary.filter((x) => x !== m))}>
              {MUSCLE_LABEL[m]}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Secundários" hint="Contam meia série no painel de volume.">
        <div className="flex flex-wrap gap-1.5">
          {MUSCLES.filter((m) => m !== muscle).map((m) => {
            const on = secondary.includes(m)
            return (
              <button key={m} type="button" className={chip(on, 'amber')} onClick={() => onChange(muscle, on ? secondary.filter((x) => x !== m) : [...secondary, m])}>
                {MUSCLE_LABEL[m]}
              </button>
            )
          })}
        </div>
      </Field>
    </>
  )
}

export function LibraryEditor({ entry, onClose }: { entry: LibraryExercise; onClose: () => void }) {
  const { state, update } = useStore()
  const nav = useNav()
  const [e, setE] = useState(entry)
  const isNew = !state.library.some((x) => x.id === entry.id)
  const used = usedIn(state.workouts, entry.id)
  const set = (p: Partial<LibraryExercise>) => setE((x) => ({ ...x, ...p }))

  return (
    <Sheet title={isNew ? 'Novo exercício' : 'Exercício'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Nome" hint={!isNew ? 'Renomear atualiza as fichas. O histórico continua ligado a este exercício.' : undefined}>
          <input className={input} value={e.name} onChange={(ev) => set({ name: ev.target.value })} />
        </Field>
        <Field label="Equipamento">
          <select className={input} value={e.equipment} onChange={(ev) => {
            const eq = ev.target.value as Equipment
            set({ equipment: eq, perSide: eq === 'dumbbell' })
          }}>
            {EQUIPMENTS.map((q) => <option key={q} value={q}>{EQUIPMENT_LABEL[q]}</option>)}
          </select>
        </Field>
        <label className="flex items-center justify-between gap-3 rounded-xl bg-neutral-900 p-3">
          <span>
            <span className="block font-semibold">Carga de um lado só</span>
            <span className="block text-xs text-neutral-500">Ex: 1 halter. O volume conta em dobro.</span>
          </span>
          <input type="checkbox" className="h-6 w-6 accent-emerald-500" checked={e.perSide} onChange={(ev) => set({ perSide: ev.target.checked })} />
        </label>
        <MuscleFields muscle={e.muscle} secondary={e.secondary} onChange={(muscle, secondary) => set({ muscle, secondary })} />
        {used.length > 0 && <p className="text-sm text-neutral-500">Usado em: {used.join(', ')}</p>}
        <Button
          variant="primary"
          className="w-full text-lg"
          disabled={!e.name.trim()}
          onClick={() => { update((d) => upsertLibrary(d, { ...e, name: e.name.trim() })); onClose() }}
        >
          Salvar
        </Button>
        {!isNew && (
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => { onClose(); nav.openExercise(entry.id) }}>Ver progresso</Button>
            <Button
              className="flex-1"
              onClick={() => { update((d) => upsertLibrary(d, { ...e, archived: !e.archived })); onClose() }}
            >
              {e.archived ? 'Desarquivar' : 'Arquivar'}
            </Button>
          </div>
        )}
        {!isNew && <p className="text-xs text-neutral-500">Arquivar esconde o exercício das listas sem apagar o histórico.</p>}
      </div>
    </Sheet>
  )
}

/** Rotina › Biblioteca: todos os exercícios, agrupados por músculo. */
export function LibraryPanel() {
  const { state } = useStore()
  const [editing, setEditing] = useState<LibraryExercise | null>(null)
  const [showArchived, setShowArchived] = useState(false)
  const active = state.library.filter((e) => !e.archived)
  const archived = state.library.filter((e) => e.archived)
  const groups = MUSCLES.map((m) => ({ m, items: active.filter((e) => e.muscle === m).sort((a, b) => a.name.localeCompare(b.name)) })).filter((g) => g.items.length)

  const row = (e: LibraryExercise) => (
    <button key={e.id} onClick={() => setEditing(e)} className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2.5 text-left active:bg-white/5">
      <span className="min-w-0">
        <span className="block truncate font-semibold">{e.name}</span>
        {e.secondary.length > 0 && <span className="block text-xs text-neutral-500">+ {e.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}</span>}
      </span>
      <span className="shrink-0 text-xs text-neutral-500">{EQUIPMENT_LABEL[e.equipment]}{e.perSide ? ' · por lado' : ''}</span>
    </button>
  )

  return (
    <div className="space-y-4">
      <Button variant="primary" className="w-full" onClick={() => setEditing({ ...libraryEntry(newId(), '', 'dumbbell'), name: '' })}>
        + Novo exercício
      </Button>
      {groups.map(({ m, items }) => (
        <section key={m}>
          <h2 className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wider text-neutral-500">{MUSCLE_LABEL[m]}</h2>
          <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-neutral-900 ring-1 ring-white/5">{items.map(row)}</div>
        </section>
      ))}
      {archived.length > 0 && (
        <section>
          <button onClick={() => setShowArchived((v) => !v)} className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wider text-neutral-500">
            Arquivados ({archived.length}) {showArchived ? '▴' : '▾'}
          </button>
          {showArchived && <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-neutral-900 opacity-70 ring-1 ring-white/5">{archived.map(row)}</div>}
        </section>
      )}
      {editing && <LibraryEditor entry={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
