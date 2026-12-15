import { useState } from 'react'
import { useStore } from '../store'
import { Button, Card, Segmented, Sheet } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { LibraryPanel } from '../components/LibraryPanel'
import { Workouts } from './Workouts'
import { dateLabel, prescription } from '../lib/format'
import { finishedSessions } from '../lib/progress'
import type { RoutineVersion } from '../types'
import { useNow } from '../lib/useNow'

type Seg = 'workouts' | 'library' | 'versions'

export function Routine() {
  const [seg, setSeg] = useState<Seg>('workouts')
  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="Rotina" settings />
      <Segmented
        compact
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'workouts', label: 'Fichas' },
          { value: 'library', label: 'Biblioteca' },
          { value: 'versions', label: 'Versões' },
        ]}
      />
      {seg === 'workouts' && <Workouts />}
      {seg === 'library' && <LibraryPanel />}
      {seg === 'versions' && <Versions />}
    </div>
  )
}

const DAY = 86_400_000

/** Versões da ficha (mesociclos): arquivar a atual e começar outra, sem perder histórico. */
function Versions() {
  const { state, update, checkpoint } = useStore()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [viewing, setViewing] = useState<RoutineVersion | null>(null)
  const now = useNow()
  const currentName = state.meta.routineName ?? 'Ficha 1'
  const startedAt = state.meta.routineStartedAt ?? finishedSessions(state.sessions).at(-1)?.startedAt ?? now
  const sessionsIn = (from: number, to: number) => finishedSessions(state.sessions).filter((s) => s.startedAt >= from && s.startedAt < to).length
  const weeks = Math.max(1, Math.round((now - startedAt) / (7 * DAY)))

  const startNew = async () => {
    const n = name.trim() || `Ficha ${state.routines.length + 2}`
    await checkpoint(`Antes de criar a versão “${n}”`)
    update((d) => {
      const now = Date.now()
      d.routines.push({ id: crypto.randomUUID(), name: currentName, startedAt, endedAt: now, workouts: structuredClone(state.workouts) })
      d.meta.routineName = n
      d.meta.routineStartedAt = now
    })
    setCreating(false)
    setName('')
  }

  const restore = async (v: RoutineVersion) => {
    await checkpoint(`Antes de voltar para “${v.name}”`)
    update((d) => {
      const now = Date.now()
      d.routines.push({ id: crypto.randomUUID(), name: currentName, startedAt, endedAt: now, workouts: structuredClone(state.workouts) })
      d.workouts = structuredClone(v.workouts)
      d.meta.routineName = `${v.name} (retomada)`
      d.meta.routineStartedAt = now
    })
    setViewing(null)
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Versão atual</p>
        <p className="text-xl font-black">{currentName}</p>
        <p className="text-sm text-neutral-400">
          Desde {dateLabel(startedAt)} · {weeks} semana{weeks > 1 ? 's' : ''} · {sessionsIn(startedAt, Infinity)} treinos
        </p>
        {!creating ? (
          <Button className="mt-2 w-full" onClick={() => setCreating(true)}>Nova versão da ficha</Button>
        ) : (
          <div className="space-y-2 pt-2">
            <p className="text-sm text-neutral-300">
              A ficha atual fica guardada aqui. As fichas continuam iguais para você editar. Histórico e progresso dos exercícios não mudam.
            </p>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`Ficha ${state.routines.length + 2}`}
              className="h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setCreating(false)}>Cancelar</Button>
              <Button variant="primary" className="flex-1" onClick={() => void startNew()}>Começar</Button>
            </div>
          </div>
        )}
      </Card>

      {state.routines.length === 0 ? (
        <p className="px-1 text-sm text-neutral-500">
          Quando você trocar de ficha (a cada 6 a 12 semanas, por exemplo), crie uma nova versão. A anterior fica guardada e aparece na linha do tempo.
        </p>
      ) : (
        <section>
          <h2 className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Anteriores</h2>
          <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-neutral-900 ring-1 ring-white/5">
            {[...state.routines].reverse().map((v) => (
              <button key={v.id} onClick={() => setViewing(v)} className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2.5 text-left active:bg-white/5">
                <span>
                  <span className="block font-semibold">{v.name}</span>
                  <span className="block text-xs text-neutral-500">{dateLabel(v.startedAt)} → {dateLabel(v.endedAt)} · {sessionsIn(v.startedAt, v.endedAt)} treinos</span>
                </span>
                <span className="text-sm text-neutral-500">ver</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {viewing && (
        <Sheet title={viewing.name} onClose={() => setViewing(null)}>
          <p className="-mt-2 mb-4 text-sm text-neutral-400">{dateLabel(viewing.startedAt)} → {dateLabel(viewing.endedAt)}</p>
          <div className="space-y-3">
            {viewing.workouts.map((w) => (
              <div key={w.id} className="rounded-xl bg-neutral-900 p-3">
                <p className="mb-1 font-bold">{w.name}</p>
                {w.blocks.flatMap((b) => b.exercises).map((e, i) => (
                  <p key={i} className="text-sm text-neutral-300">{e.name} <span className="text-neutral-500">· {prescription(e)}</span></p>
                ))}
              </div>
            ))}
          </div>
          <Button className="mt-5 w-full" onClick={() => void restore(viewing)}>Voltar a usar esta ficha</Button>
          <p className="mt-2 text-xs text-neutral-500">A ficha atual é guardada antes, como uma versão.</p>
        </Sheet>
      )}
    </div>
  )
}
