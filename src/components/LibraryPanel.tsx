import { useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Button, Field, Sheet } from './ui'
import { MUSCLE_LABEL, MUSCLES, guessMuscles, libraryEntry } from '../domain/muscles'
import { PATTERN_ANCHOR, PATTERN_LABEL, PATTERNS, exerciseProfile, upsertLibrary, usedIn } from '../domain/library'
import { EQUIPMENT_LABEL, num, parseNum } from '../lib/format'
import { newId } from '../data/seed'
import type { Equipment, LibraryExercise, Muscle } from '../types'

const EQUIPMENTS = Object.keys(EQUIPMENT_LABEL) as Equipment[]
const input = 'h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent'
const chip = (on: boolean, tone: 'green' | 'amber' = 'green') =>
  `h-11 rounded-full px-3 text-footnote font-semibold ${on ? (tone === 'green' ? 'bg-accent text-black' : 'bg-warning text-black') : 'bg-surface-2 text-soft'}`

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

const pct = (r: number) => num(Math.round(r * 1000) / 10)

/**
 * Perfil para a carga inicial de um exercício novo (docs/CARGA-INICIAL.md): movimento, tipo e proporção.
 * Fechado mostra o resumo numa linha; o que você não mexer fica "automático" (palpite pelo nome).
 */
export function StartLoadFields({ entry, onChange }: { entry: LibraryExercise; onChange: (p: Partial<LibraryExercise>) => void }) {
  const [open, setOpen] = useState(false)
  // Texto digitado na proporção (null = mostrar o valor atual)
  const [ratioText, setRatioText] = useState<string | null>(null)
  if (entry.equipment === 'bodyweight') return null
  const p = exerciseProfile(entry)
  const auto = p.auto.pattern && p.auto.ratio && p.auto.compound
  const summary = `${PATTERN_LABEL[p.pattern]} · ${p.compound ? 'multiarticular' : 'isolado'} · ${p.ratio != null ? `${pct(p.ratio)}%` : 'sem proporção'}${auto ? ' · automático' : ''}`
  const label = 'mb-1 block text-footnote font-medium text-muted'

  return (
    <div className="rounded-control bg-surface">
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left">
        <span className="min-w-0">
          <span className="block font-semibold">Carga inicial</span>
          <span className="block text-caption text-muted">{summary}</span>
        </span>
        <span aria-hidden="true" className="text-subtle">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div className="space-y-3 px-3 pb-3">
          <p className="text-caption text-muted">
            Na primeira vez que você fizer este exercício, o app sugere a carga a partir de outros do mesmo movimento.
          </p>
          <div role="group" aria-labelledby={`mov-${entry.id}`}>
            <span id={`mov-${entry.id}`} className={label}>Movimento</span>
            <div className="flex flex-wrap gap-1.5">
              {PATTERNS.map((m) => (
                <button key={m} type="button" aria-pressed={p.pattern === m} className={chip(p.pattern === m)} onClick={() => onChange({ pattern: m })}>
                  {PATTERN_LABEL[m]}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-labelledby={`tipo-${entry.id}`}>
            <span id={`tipo-${entry.id}`} className={label}>Tipo</span>
            <div className="flex gap-1.5">
              {([true, false] as const).map((c) => (
                <button key={String(c)} type="button" aria-pressed={p.compound === c} className={chip(p.compound === c)} onClick={() => onChange({ compound: c })}>
                  {c ? 'Multiarticular' : 'Isolado'}
                </button>
              ))}
            </div>
          </div>
          <Field
            label="Proporção (%)"
            hint={`${PATTERN_ANCHOR[p.pattern]} = 100%.${entry.equipment === 'dumbbell' ? ' Halter: carga de um halter.' : ''}`}
          >
            <input
              className={input}
              inputMode="decimal"
              placeholder="não sei"
              value={ratioText ?? (p.ratio != null ? pct(p.ratio) : '')}
              onChange={(ev) => {
                const v = parseNum(ev.target.value)
                setRatioText(ev.target.value)
                onChange({ ratio: v != null && v > 0 ? v / 100 : undefined })
              }}
              onBlur={() => setRatioText(null)}
            />
          </Field>
          {!auto && (
            <Button
              className="w-full"
              onClick={() => { setRatioText(null); onChange({ pattern: undefined, ratio: undefined, compound: undefined }) }}
            >
              Voltar ao automático
            </Button>
          )}
        </div>
      )}
    </div>
  )
}

export function LibraryEditor({ entry, onClose, onSaved }: { entry: LibraryExercise; onClose: () => void; onSaved?: (e: LibraryExercise) => void }) {
  const { state, update } = useStore()
  const nav = useNav()
  const [e, setE] = useState(entry)
  const isNew = !state.library.some((x) => x.id === entry.id)
  const used = usedIn(state.workouts, entry.id)
  const set = (p: Partial<LibraryExercise>) => setE((x) => ({ ...x, ...p }))
  // Exercício novo: o músculo acompanha o nome até ele escolher na mão
  const [musclesTouched, setMusclesTouched] = useState(!isNew)
  const rename = (name: string) => {
    if (musclesTouched) return set({ name })
    const [muscle, secondary] = guessMuscles(e.id, name)
    set({ name, muscle, secondary })
  }

  return (
    <Sheet title={isNew ? 'Novo exercício' : 'Exercício'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Nome" hint={!isNew ? 'Renomear atualiza as fichas. O histórico continua ligado a este exercício.' : undefined}>
          <input className={input} value={e.name} onChange={(ev) => rename(ev.target.value)} />
        </Field>
        <Field label="Equipamento">
          <select className={input} value={e.equipment} onChange={(ev) => {
            const eq = ev.target.value as Equipment
            set({ equipment: eq, perSide: eq === 'dumbbell' })
          }}>
            {EQUIPMENTS.map((q) => <option key={q} value={q}>{EQUIPMENT_LABEL[q]}</option>)}
          </select>
        </Field>
        <button
          type="button"
          role="switch"
          aria-checked={e.perSide}
          onClick={() => set({ perSide: !e.perSide })}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-control bg-surface p-3 text-left"
        >
          <span>
            <span className="block font-semibold">Carga de um lado só</span>
            <span className="block text-caption text-subtle">Ex: 1 halter. O volume conta em dobro.</span>
          </span>
          <span aria-hidden="true" className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${e.perSide ? 'bg-accent' : 'bg-surface-3'}`}>
            <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${e.perSide ? 'left-[22px]' : 'left-0.5'}`} />
          </span>
        </button>
        <MuscleFields muscle={e.muscle} secondary={e.secondary} onChange={(muscle, secondary) => { setMusclesTouched(true); set({ muscle, secondary }) }} />
        <StartLoadFields entry={e} onChange={set} />
        {used.length > 0 && <p className="text-footnote text-subtle">Usado em: {used.join(', ')}</p>}
        <Button
          variant="primary"
          className="w-full text-lg"
          disabled={!e.name.trim()}
          onClick={() => {
            const saved = { ...e, name: e.name.trim() }
            update((d) => upsertLibrary(d, saved))
            onSaved?.(saved)
            onClose()
          }}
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
        {!isNew && <p className="text-caption text-subtle">Arquivar esconde o exercício das listas sem apagar o histórico.</p>}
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
        {e.secondary.length > 0 && <span className="block text-caption text-subtle">+ {e.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}</span>}
      </span>
      <span className="shrink-0 text-caption text-subtle">{EQUIPMENT_LABEL[e.equipment]}{e.perSide ? ' · por lado' : ''}</span>
    </button>
  )

  return (
    <div className="space-y-4">
      <Button variant="primary" className="w-full" onClick={() => setEditing({ ...libraryEntry(newId(), '', 'dumbbell'), name: '' })}>
        + Novo exercício
      </Button>
      {groups.map(({ m, items }) => (
        <section key={m}>
          <h2 className="mb-1.5 px-1 text-caption font-bold uppercase tracking-wider text-subtle">{MUSCLE_LABEL[m]}</h2>
          <div className="divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-line">{items.map(row)}</div>
        </section>
      ))}
      {archived.length > 0 && (
        <section>
          <button onClick={() => setShowArchived((v) => !v)} className="mb-1.5 px-1 text-caption font-bold uppercase tracking-wider text-subtle">
            Arquivados ({archived.length}) {showArchived ? '▴' : '▾'}
          </button>
          {showArchived && <div className="divide-y divide-line overflow-hidden rounded-card bg-surface opacity-70 ring-1 ring-line">{archived.map(row)}</div>}
        </section>
      )}
      {editing && <LibraryEditor entry={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
