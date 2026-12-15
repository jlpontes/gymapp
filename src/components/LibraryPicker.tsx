import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { Sheet } from './ui'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { PATTERN_LABEL, exerciseProfile } from '../domain/library'
import { EQUIPMENT_LABEL } from '../lib/format'
import type { LibraryExercise } from '../types'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Escolher um exercício da biblioteca (busca + agrupado por músculo). */
export function LibraryPicker({
  title = 'Escolher exercício',
  excludeId,
  onPick,
  onClose,
  onNew,
}: {
  title?: string
  excludeId?: string
  onPick: (e: LibraryExercise) => void
  onClose: () => void
  /** Se informado, mostra "Criar novo" com o texto da busca */
  onNew?: (name: string) => void
}) {
  const { state } = useStore()
  const [q, setQ] = useState('')
  const items = useMemo(
    () => state.library.filter((e) => !e.archived && e.id !== excludeId && (!q || norm(e.name).includes(norm(q)))),
    [state.library, q, excludeId],
  )
  // Mesmo movimento do exercício atual primeiro (troca de máquina ocupada): a carga inicial
  // só é estimada a partir de exercícios do mesmo movimento. Sem repetir nos grupos de baixo.
  const similar = useMemo(() => {
    const ref = excludeId ? state.library.find((e) => e.id === excludeId) : undefined
    if (!ref || q) return null
    const pattern = exerciseProfile(ref).pattern
    const list = items
      .filter((e) => e.equipment !== 'bodyweight' && exerciseProfile(e).pattern === pattern)
      .sort((a, b) => Number(b.muscle === ref.muscle) - Number(a.muscle === ref.muscle) || a.name.localeCompare(b.name))
      .slice(0, 6)
    return list.length ? { pattern, list } : null
  }, [state.library, items, excludeId, q])
  const shown = new Set(similar?.list.map((e) => e.id))
  const groups = MUSCLES.map((m) => ({ m, items: items.filter((e) => e.muscle === m && !shown.has(e.id)) })).filter((g) => g.items.length)
  const row = (e: LibraryExercise) => (
    <button key={e.id} onClick={() => onPick(e)} className="flex min-h-12 w-full items-center justify-between gap-2 px-3 py-2 text-left active:bg-white/5">
      <span className="font-semibold">{e.name}</span>
      <span className="shrink-0 text-caption text-subtle">{EQUIPMENT_LABEL[e.equipment]}</span>
    </button>
  )

  return (
    <Sheet title={title} onClose={onClose}>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Buscar"
        className="mb-4 h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent"
      />
      {onNew && (
        <button
          onClick={() => onNew(q.trim())}
          className="mb-4 flex h-12 w-full items-center rounded-control px-3 font-semibold text-accent-fg ring-1 ring-accent/40"
        >
          + Criar novo{q.trim() ? ` “${q.trim()}”` : ''}
        </button>
      )}
      <div className="space-y-4">
        {similar && (
          <section>
            <h3 className="mb-1.5 text-caption font-bold uppercase tracking-wider text-accent-fg">Mesmo movimento · {PATTERN_LABEL[similar.pattern]}</h3>
            <div className="divide-y divide-line overflow-hidden rounded-control bg-surface ring-1 ring-accent/30">{similar.list.map(row)}</div>
          </section>
        )}
        {groups.map(({ m, items }) => (
          <section key={m}>
            <h3 className="mb-1.5 text-caption font-bold uppercase tracking-wider text-subtle">{MUSCLE_LABEL[m]}</h3>
            <div className="divide-y divide-line overflow-hidden rounded-control bg-surface">{items.map(row)}</div>
          </section>
        ))}
        {groups.length === 0 && !similar && <p className="text-footnote text-subtle">Nada encontrado.</p>}
      </div>
    </Sheet>
  )
}
