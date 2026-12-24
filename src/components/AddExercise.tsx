import { useRef, useState } from 'react'
import type { LibraryExercise } from '../types'
import { newId } from '../data/seed'
import { libraryEntry } from '../domain/muscles'
import { extraBlocks, extraDef, MAX_SETS } from '../domain/freeWorkout'
import { suggestContext } from '../domain/suggest'
import { useStore } from '../store'
import { LibraryPicker } from './LibraryPicker'
import { LibraryEditor } from './LibraryPanel'
import { IconMinus, IconPlus } from './icons'
import { Button, Sheet, Switch } from './ui'

/** Escolher da biblioteca ou criar na hora. `onPick` recebe o exercício já guardado na biblioteca. */
export function PickOrCreate({ onPick, onClose }: { onPick: (e: LibraryExercise) => void; onClose: () => void }) {
  const [creating, setCreating] = useState<LibraryExercise | null>(null)
  // o editor avisa que salvou e em seguida pede para fechar: depois de salvar, quem decide é o onPick
  const saved = useRef(false)
  if (creating) return <LibraryEditor entry={creating} onClose={() => { if (!saved.current) onClose() }} onSaved={(e) => { saved.current = true; onPick(e) }} />
  return (
    <LibraryPicker
      title="Acrescentar exercício"
      onClose={onClose}
      onPick={onPick}
      onNew={(name) => setCreating({ ...libraryEntry(newId(), name, 'machine'), name })}
    />
  )
}

/** "+ Exercício" no treino em andamento: escolhe, diz quantas séries e se começa com aquecimento. A ficha não muda. */
export function AddExerciseSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (index: number) => void }) {
  const { state, update } = useStore()
  const [lib, setLib] = useState<LibraryExercise | null>(null)
  const [sets, setSets] = useState(3)
  const [warmup, setWarmup] = useState(false)

  if (!lib) return <PickOrCreate onPick={(e) => { setLib(e); setSets(extraDef(e, state.workouts, state.sessions).sets) }} onClose={onClose} />

  const def = extraDef(lib, state.workouts, state.sessions)
  const add = () => {
    if (!state.active) return onClose()
    // Monta fora do update: structuredClone não aceita os rascunhos do immer.
    const blocks = extraBlocks(lib, { sets, warmup }, state.workouts, suggestContext(state, Date.now(), state.active.checkin, state.active.id))
    const index = state.active.blocks.length
    update((d) => { d.active?.blocks.push(...blocks) })
    onClose()
    onAdded(index)
  }
  const step = 'grid h-12 w-12 shrink-0 place-items-center rounded-control bg-surface-2 text-soft active:bg-surface-3 disabled:opacity-30'
  return (
    <Sheet title={lib.name} onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <span className="flex-1 font-semibold">{def.type === 'isometric' ? `Séries de ${def.duration} s` : 'Séries valendo'}</span>
          <button className={step} aria-label="Menos uma série" disabled={sets <= 1} onClick={() => setSets(sets - 1)}><IconMinus size={18} /></button>
          <span className="w-8 text-center font-display text-title-3 font-extrabold tabular-nums" aria-live="polite">{sets}<span className="sr-only"> séries</span></span>
          <button className={step} aria-label="Mais uma série" disabled={sets >= MAX_SETS} onClick={() => setSets(sets + 1)}><IconPlus size={18} /></button>
        </div>
        {def.type === 'traditional' && (
          <Switch on={warmup} onChange={setWarmup} className="rounded-control bg-surface p-3">
            <span className="block font-semibold">Mais 1 de aquecimento antes</span>
            <span className="block text-caption text-subtle">Não conta para recorde nem para as séries do músculo.</span>
          </Switch>
        )}
        <Button variant="primary" className="w-full text-lg" onClick={add}>Acrescentar ao treino</Button>
        <p className="text-footnote text-muted">Vale só para este treino: a sua ficha e as cargas dela não mudam.</p>
      </div>
    </Sheet>
  )
}
