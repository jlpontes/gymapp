import { useState } from 'react'
import { useStore } from '../store'
import { Button, Card, EmptyState, ListGroup, SectionTitle, Segmented, Sheet } from '../components/ui'
import { IconChevron, IconLayers } from '../components/icons'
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
        <p className="text-caption font-bold uppercase tracking-wider text-accent-fg">Versão atual</p>
        <p className="text-xl font-black">{currentName}</p>
        <p className="text-footnote text-muted">
          Desde {dateLabel(startedAt)} · {weeks} semana{weeks > 1 ? 's' : ''} · {sessionsIn(startedAt, Infinity)} treinos
        </p>
        {!creating ? (
          <Button className="mt-2 w-full" onClick={() => setCreating(true)}>Nova versão da ficha</Button>
        ) : (
          <div className="space-y-2 pt-2">
            <p className="text-footnote text-soft">
              A ficha atual fica guardada aqui. As fichas continuam iguais para você editar. Histórico e progresso dos exercícios não mudam.
            </p>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`Ficha ${state.routines.length + 2}`}
              className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent"
            />
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setCreating(false)}>Cancelar</Button>
              <Button variant="primary" className="flex-1" onClick={() => void startNew()}>Começar</Button>
            </div>
          </div>
        )}
      </Card>

      {state.routines.length === 0 ? (
        <EmptyState icon={IconLayers} title="Nenhuma versão anterior">
          Quando trocar de ficha (a cada 6 a 12 semanas, por exemplo), toque em Nova versão da ficha. A atual fica guardada aqui e
          aparece na linha do tempo; o histórico dos exercícios não muda.
        </EmptyState>
      ) : (
        <section>
          <SectionTitle>Anteriores</SectionTitle>
          <ListGroup>
            {[...state.routines].reverse().map((v) => (
              <button key={v.id} onClick={() => setViewing(v)} className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2.5 text-left active:bg-white/5">
                <span>
                  <span className="block font-semibold">{v.name}</span>
                  <span className="block text-caption text-subtle">{dateLabel(v.startedAt)} → {dateLabel(v.endedAt)} · {sessionsIn(v.startedAt, v.endedAt)} treinos</span>
                </span>
                <IconChevron size={18} className="shrink-0 text-faint" />
              </button>
            ))}
          </ListGroup>
        </section>
      )}

      {viewing && (
        <Sheet title={viewing.name} onClose={() => setViewing(null)}>
          <p className="-mt-2 mb-4 text-footnote text-muted">{dateLabel(viewing.startedAt)} → {dateLabel(viewing.endedAt)}</p>
          <div className="space-y-3">
            {viewing.workouts.map((w) => (
              <div key={w.id} className="rounded-control bg-surface p-3">
                <p className="mb-1 font-bold">{w.name}</p>
                {w.blocks.flatMap((b) => b.exercises).map((e, i) => (
                  <p key={i} className="text-footnote text-soft">{e.name} <span className="text-subtle">· {prescription(e)}</span></p>
                ))}
              </div>
            ))}
          </div>
          <Button className="mt-5 w-full" onClick={() => void restore(viewing)}>Voltar a usar esta ficha</Button>
          <p className="mt-2 text-caption text-subtle">A ficha atual é guardada antes, como uma versão.</p>
        </Sheet>
      )}
    </div>
  )
}
