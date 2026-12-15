import { useState } from 'react'
import { useStore } from '../store'
import { Badge, Button, Card, Sheet } from '../components/ui'
import { ClaudeButton } from '../components/ClaudeButton'
import { SessionEditor } from '../components/SessionEditor'
import { IconClock, IconWeight } from '../components/icons'
import { finishedSessions, metGoal, sessionVolume, setReps } from '../lib/progress'
import { dateLabel, duration, num } from '../lib/format'

export function History({ openId, onOpen }: { openId: string | null; onOpen: (id: string | null) => void }) {
  const { state, update, checkpoint } = useStore()
  const sessions = finishedSessions(state.sessions)
  const open = sessions.find((s) => s.id === openId)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editing, setEditing] = useState(false)

  return (
    <div className="space-y-3 pt-[calc(env(safe-area-inset-top)+16px)]">
      <h1 className="text-2xl font-black">Histórico</h1>
      {sessions.length === 0 && <p className="text-neutral-400">Nenhum treino concluído ainda.</p>}
      {sessions.length > 0 && <ClaudeButton />}
      {sessions.map((s) => (
        <button key={s.id} onClick={() => onOpen(s.id)} className="block w-full text-left">
          <Card className="active:bg-neutral-800">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{s.workoutName}</p>
              <p className="shrink-0 text-sm text-neutral-500">{dateLabel(s.startedAt)}</p>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-neutral-400">
              <IconClock size={14} /> {duration(s.finishedAt! - s.startedAt)}
              <IconWeight size={14} className="ml-2" /> {sessionVolume(s).toLocaleString('pt-BR')} kg
            </p>
          </Card>
        </button>
      ))}

      {open && (
        <Sheet title={open.workoutName} onClose={() => { onOpen(null); setConfirmDelete(false); setEditing(false) }}>
          <p className="-mt-2 mb-4 text-sm text-neutral-400">
            {dateLabel(open.startedAt)} · {duration(open.finishedAt! - open.startedAt)} · {sessionVolume(open).toLocaleString('pt-BR')} kg
          </p>
          <Button
            className="mb-4 w-full"
            variant={editing ? 'primary' : 'ghost'}
            onClick={async () => {
              if (!editing) await checkpoint(`Antes de editar o treino de ${dateLabel(open.startedAt)}`)
              setEditing((v) => !v)
            }}
          >
            {editing ? 'Concluir edição' : 'Editar treino'}
          </Button>
          {editing ? <SessionEditor sessionId={open.id} /> : (
          <div className="space-y-3">
            {open.blocks.flatMap((b) =>
              b.exercises.map((e) => (
                <div key={b.blockId + e.exerciseId} className="rounded-xl bg-neutral-900 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{e.def.name}</p>
                    {metGoal(e) && <Badge>✓ Meta</Badge>}
                  </div>
                  <p className="mt-1 text-sm text-neutral-300">
                    {e.sets.filter((x) => x.done).map((x, i) =>
                      e.def.type === 'isometric' ? `${e.def.duration}s` : `${num(x.load ?? 0)}×${setReps(x, e.def)}${e.def.type === 'myo' && i === 0 ? ' |' : ''}`,
                    ).join('  ') || 'não feito'}
                    {e.rir != null && <span className="text-neutral-500"> · RIR {e.rir === 3 ? '3+' : e.rir}</span>}
                  </p>
                </div>
              )),
            )}
          </div>
          )}
          <ClaudeButton focus={open} className="mt-5" />
          {!confirmDelete ? (
            <button className="mt-4 w-full py-2 text-sm text-red-400" onClick={() => setConfirmDelete(true)}>Excluir treino</button>
          ) : (
            <Button
              variant="danger"
              className="mt-4 w-full"
              onClick={() => {
                void checkpoint(`Antes de excluir o treino de ${dateLabel(open.startedAt)}`).then(() => update((d) => { d.sessions = d.sessions.filter((x) => x.id !== open.id) }))
                onOpen(null)
                setConfirmDelete(false)
              }}
            >
              Confirmar exclusão
            </Button>
          )}
        </Sheet>
      )}
    </div>
  )
}
