import { useState } from 'react'
import { useStore } from '../store'
import { Button, Card, EmptyState, ListGroup, SectionTitle, Segmented, Sheet } from '../components/ui'
import { IconChevron, IconLayers } from '../components/icons'
import { PageHeader } from '../components/PageHeader'
import { LibraryPanel } from '../components/LibraryPanel'
import { Workouts } from './Workouts'
import { dateLabel, prescription } from '../lib/format'
import { finishedSessions } from '../lib/progress'
import type { Block, RoutineVersion, Workout } from '../types'
import { useNow } from '../lib/useNow'
import {
  archiveCurrent, copyBlock, currentRoutineName, currentRoutineStart, exerciseIds, findSameName, workoutFromVersion,
} from '../domain/routine'
import { CopySheet } from '../components/CopySheet'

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
  // Exercício (bloco) de uma versão antiga a caminho de uma ficha atual
  const [copying, setCopying] = useState<Block | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const now = useNow()
  const currentName = currentRoutineName(state.meta)
  const startedAt = currentRoutineStart(state, now)
  const sessionsIn = (from: number, to: number) => finishedSessions(state.sessions).filter((s) => s.startedAt >= from && s.startedAt < to).length
  const weeks = Math.max(1, Math.round((now - startedAt) / (7 * DAY)))
  const newName = name.trim() || `Ficha ${state.routines.length + 2}`
  const nameTaken = sameVersionName(state, newName)

  /** O exercício volta para a ficha: se estava arquivado na biblioteca, sai do arquivo. */
  const reviveInLibrary = (d: { library: { id: string; archived?: boolean }[] }, blocks: Block[]) => {
    const ids = new Set(exerciseIds(blocks))
    for (const l of d.library) if (ids.has(l.id) && l.archived) l.archived = false
  }
  const copyWorkout = (v: RoutineVersion, w: Workout) => {
    const copy = workoutFromVersion(w, v, state.workouts, state.library)
    update((d) => {
      d.workouts.push(copy)
      reviveInLibrary(d, copy.blocks)
    })
    setMsg(`“${copy.name}” entrou no fim das fichas atuais. Ela entra na ordem dos treinos; arraste em Fichas para mudar.`)
  }
  const copyBlockTo = (block: Block, target: Workout) => {
    const copy = copyBlock(block, state.library)
    update((d) => {
      d.workouts.find((x) => x.id === target.id)?.blocks.push(copy)
      reviveInLibrary(d, [copy])
    })
    setCopying(null)
    setMsg(`${copy.exercises.map((e) => e.name).join(' + ')} copiado para ${target.name} (no fim da ficha).`)
  }

  const startNew = async () => {
    const n = newName
    await checkpoint(`Antes de criar a versão “${n}”`)
    const now = Date.now()
    const archived = archiveCurrent(state, now)
    update((d) => {
      d.routines.push(archived)
      d.meta.routineName = n
      d.meta.routineStartedAt = now
    })
    setCreating(false)
    setName('')
  }

  const restore = async (v: RoutineVersion) => {
    await checkpoint(`Antes de voltar para “${v.name}”`)
    const now = Date.now()
    const archived = archiveCurrent(state, now)
    update((d) => {
      d.routines.push(archived)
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
              aria-label="Nome da nova versão"
              aria-describedby={nameTaken ? 'versao-repetida' : undefined}
              className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent"
            />
            {nameTaken && (
              <p id="versao-repetida" role="status" className="text-footnote text-soft">
                <span aria-hidden="true">ⓘ </span>Já existe uma versão chamada “{newName}”. Um nome diferente evita confusão na Jornada.
              </p>
            )}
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
              <button key={v.id} onClick={() => { setViewing(v); setMsg(null) }} className="flex min-h-14 w-full items-center justify-between gap-2 px-4 py-2.5 text-left active:bg-fg/5">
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

      {viewing && copying && (
        <CopySheet block={copying} targets={state.workouts} onClose={() => setCopying(null)} onPick={(t) => copyBlockTo(copying, t)} />
      )}
      {viewing && !copying && (
        <Sheet title={viewing.name} onClose={() => setViewing(null)}>
          <p className="-mt-2 mb-2 text-footnote text-muted">{dateLabel(viewing.startedAt)} → {dateLabel(viewing.endedAt)}</p>
          <p className="mb-4 text-footnote text-soft">
            Copie um treino inteiro ou um exercício para as fichas atuais. As fichas atuais não mudam, e o histórico de cada exercício continua valendo.
          </p>
          {msg && <p role="status" className="mb-3 rounded-control bg-fg/5 px-3 py-2 text-footnote text-accent-fg ring-1 ring-line">{msg}</p>}
          <div className="space-y-3">
            {viewing.workouts.map((w) => (
              <div key={w.id} className="rounded-control bg-surface p-3">
                <p className="mb-1 font-bold">{w.name}</p>
                <ul className="divide-y divide-line">
                  {w.blocks.map((b) => (
                    <li key={b.id} className="flex items-center gap-2 py-1">
                      <span className="min-w-0 flex-1">
                        {b.exercises.map((e, i) => (
                          <span key={i} className="block text-footnote text-soft">{e.name} <span className="text-subtle">· {prescription(e)}</span></span>
                        ))}
                      </span>
                      <button
                        className="min-h-11 shrink-0 rounded-control px-3 text-footnote font-semibold text-soft active:bg-fg/5"
                        aria-label={`Copiar… ${b.exercises.map((e) => e.name).join(' + ')} para uma ficha atual`}
                        onClick={() => { setCopying(b); setMsg(null) }}
                      >
                        Copiar…
                      </button>
                    </li>
                  ))}
                </ul>
                <Button className="mt-2 w-full text-footnote" onClick={() => copyWorkout(viewing, w)}>Copiar treino para as fichas atuais</Button>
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

/** Já existe uma versão (guardada ou a atual) com este nome? */
function sameVersionName(state: { routines: RoutineVersion[]; meta: { routineName?: string } }, name: string): boolean {
  const all = [...state.routines, { id: 'atual', name: currentRoutineName(state.meta) }]
  return !!findSameName(all, name)
}
