import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { ExerciseCard } from '../components/ExerciseCard'
import { Badge, Button, Card } from '../components/ui'
import { findPrevLog, sessionVolume } from '../lib/progress'
import { clock } from '../lib/format'
import { keepScreenOn } from '../lib/device'

export function ActiveWorkout({ onFinished }: { onFinished: (id: string) => void }) {
  const { state, update } = useStore()
  const session = state.active!
  const [now, setNow] = useState(() => Date.now())
  const [confirm, setConfirm] = useState<null | 'finish' | 'discard'>(null)

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  // Mantém a tela acesa durante o treino
  useEffect(() => {
    void keepScreenOn(true)
    const onVis = () => document.visibilityState === 'visible' && keepScreenOn(true)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      void keepScreenOn(false)
    }
  }, [])

  const finish = () => {
    const id = session.id
    update((d) => {
      if (!d.active) return
      d.active.finishedAt = Date.now()
      d.sessions.push(d.active)
      d.active = null
      d.timer = null
    })
    onFinished(id)
  }

  const discard = () =>
    update((d) => {
      d.active = null
      d.timer = null
    })

  return (
    <div className="space-y-4 pb-48">
      <div className="sticky top-0 z-30 -mx-4 bg-neutral-950/95 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{session.workoutName}</h1>
            <p className="text-sm text-neutral-400 tabular-nums">
              ⏱ {clock((now - session.startedAt) / 1000)} · {sessionVolume(session)} kg
            </p>
          </div>
          <Button variant="primary" onClick={() => setConfirm('finish')}>Finalizar</Button>
        </div>
      </div>

      {session.blocks.map((b, bi) => {
        const superset = b.exercises.length > 1
        const letter = String.fromCharCode(65 + session.blocks.slice(0, bi).filter((x) => x.exercises.length > 1).length)
        return (
          <Card key={b.blockId} className={superset ? 'ring-amber-400/30' : ''}>
            {(superset || b.warmup) && (
              <div className="mb-3 flex gap-2">
                {superset && <Badge tone="amber">Supersérie · alterne e descanse {b.rest}s</Badge>}
                {b.warmup && <Badge tone="gray">Aquecimento</Badge>}
              </div>
            )}
            <div className="space-y-6">
              {b.exercises.map((log, ei) => (
                <ExerciseCard
                  key={log.exerciseId + ei}
                  block={b}
                  log={log}
                  bi={bi}
                  ei={ei}
                  prev={findPrevLog(state.sessions, log.exerciseId, session.id)}
                  tag={superset ? `${letter}${ei + 1}` : undefined}
                />
              ))}
            </div>
          </Card>
        )
      })}

      <button onClick={() => setConfirm('discard')} className="w-full py-3 text-sm text-neutral-500">
        Descartar treino
      </button>

      {confirm && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-6" onClick={() => setConfirm(null)}>
          <Card className="w-full max-w-sm space-y-4">
            <p className="text-lg font-semibold">
              {confirm === 'finish' ? 'Finalizar e salvar este treino?' : 'Descartar este treino? Nada será salvo.'}
            </p>
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => setConfirm(null)}>Voltar</Button>
              <Button
                className="flex-1"
                variant={confirm === 'finish' ? 'primary' : 'danger'}
                onClick={(e) => { e.stopPropagation(); if (confirm === 'finish') finish(); else discard(); setConfirm(null) }}
              >
                {confirm === 'finish' ? 'Salvar' : 'Descartar'}
              </Button>
            </div>
          </Card>
        </div>
      )}
    </div>
  )
}
