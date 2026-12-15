import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { ExerciseCard } from '../components/ExerciseCard'
import { SupersetCard } from '../components/SupersetCard'
import { Badge, Button, Card } from '../components/ui'
import { IconCheck, IconChevron, IconClock } from '../components/icons'
import { blockProgress, findPrevLog } from '../lib/progress'
import { useVolume } from '../lib/useVolume'
import { clock } from '../lib/format'
import { keepScreenOn } from '../lib/device'
import type { BlockLog } from '../types'

const blockTitle = (b: BlockLog) => b.exercises.map((e) => e.def.name).join(' + ')

export function ActiveWorkout({ onFinished }: { onFinished: (id: string) => void }) {
  const { state, update, checkpoint } = useStore()
  const session = state.active!
  const volume = useVolume()
  const [now, setNow] = useState(() => Date.now())
  const [confirm, setConfirm] = useState<null | 'finish' | 'discard'>(null)
  const current = Math.min(session.current ?? 0, session.blocks.length - 1)
  const progress = session.blocks.map((b) => blockProgress(b.exercises))
  const allDone = progress.every((p) => p.done === p.total)

  const setCurrent = (i: number) => {
    update((d) => { if (d.active) d.active.current = i })
    requestAnimationFrame(() => document.getElementById(`block-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  // Quando o bloco atual termina, abre o próximo pendente. Só avança quando o MESMO bloco acabou de
  // terminar: abrir um bloco já concluído (para corrigir carga, reps ou RIR) nunca puxa de volta.
  const prev = useRef({ i: current, done: progress[current]?.done === progress[current]?.total })
  const advance = useRef<number | undefined>(undefined)
  useEffect(() => {
    const p = progress[current]
    const isDone = !!p && p.done === p.total
    const was = prev.current
    if (was.i !== current) clearTimeout(advance.current) // trocou de bloco: cancela um avanço pendente
    else if (isDone && !was.done) {
      const next = progress.findIndex((x, i) => i > current && x.done < x.total)
      const fallback = progress.findIndex((x) => x.done < x.total)
      const target = next !== -1 ? next : fallback
      if (target !== -1) advance.current = window.setTimeout(() => setCurrent(target), 600)
    }
    prev.current = { i: current, done: isDone }
  })
  useEffect(() => () => clearTimeout(advance.current), [])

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
      delete d.active.current
      d.sessions.push(d.active)
      d.active = null
      d.timer = null
    })
    setTimeout(() => void checkpoint(`Treino finalizado: ${session.workoutName}`), 300)
    onFinished(id)
  }

  const discard = () =>
    update((d) => {
      d.active = null
      d.timer = null
    })

  const letters = session.blocks.map((_, i) =>
    String.fromCharCode(65 + session.blocks.slice(0, i).filter((x) => x.exercises.length > 1).length),
  )

  return (
    <div className="space-y-3 pb-56">
      <div className="sticky top-0 z-30 -mx-4 space-y-3 bg-neutral-950/95 px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] backdrop-blur">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-lg font-bold">{session.workoutName}</h1>
            <p className="flex items-center gap-1 text-sm text-neutral-400 tabular-nums">
              <IconClock size={14} /> {clock((now - session.startedAt) / 1000)} · {volume(session)} kg
            </p>
          </div>
          <button
            onClick={() => setConfirm('finish')}
            className={`h-10 rounded-xl px-4 text-sm font-bold transition-colors ${
              allDone ? 'bg-emerald-500 text-black' : 'text-neutral-400 ring-1 ring-white/15'
            }`}
          >
            Finalizar
          </button>
        </div>
        <div className="flex gap-1.5">
          {session.blocks.map((b, i) => {
            const p = progress[i]
            const done = p.done === p.total
            return (
              <button
                key={b.blockId}
                onClick={() => setCurrent(i)}
                aria-label={`Exercício ${i + 1} de ${session.blocks.length}`}
                className={`flex h-9 flex-1 items-center justify-center gap-1 rounded-lg text-sm font-bold ${
                  i === current
                    ? 'bg-amber-400 text-black'
                    : done
                      ? 'bg-emerald-500/20 text-emerald-300'
                      : 'bg-neutral-900 text-neutral-500'
                }`}
              >
                {done && i !== current ? <IconCheck size={14} /> : null}
                {i + 1}/{session.blocks.length}
              </button>
            )
          })}
        </div>
      </div>

      {session.blocks.map((b, bi) => {
        const superset = b.exercises.length > 1
        const letter = letters[bi]
        const p = progress[bi]
        const done = p.done === p.total
        const prevs = b.exercises.map((l) => findPrevLog(state.sessions, l.exerciseId, session.id))

        if (bi !== current) {
          return (
            <button
              id={`block-${bi}`}
              key={b.blockId}
              onClick={() => setCurrent(bi)}
              className="flex min-h-14 w-full scroll-mt-36 items-center gap-3 rounded-2xl bg-neutral-900 px-4 py-3 text-left ring-1 ring-white/5 active:bg-neutral-800"
            >
              <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${done ? 'bg-emerald-500 text-black' : 'ring-1 ring-white/15 text-transparent'}`}>
                <IconCheck size={14} />
              </span>
              <span className={`min-w-0 flex-1 truncate font-semibold ${done ? 'text-neutral-400' : ''}`}>{blockTitle(b)}</span>
              <span className="text-sm tabular-nums text-neutral-500">{p.done}/{p.total}</span>
              <IconChevron size={16} className="text-neutral-600" />
            </button>
          )
        }

        const roundBased = superset && b.exercises.length === 2 && b.exercises.every((e) => e.def.type === 'traditional')
        return (
          <Card key={b.blockId} className={`${superset ? 'ring-amber-400/30' : ''}`}>
            <div id={`block-${bi}`} className="scroll-mt-36" />
            {(superset || b.warmup) && (
              <div className="mb-3 flex gap-2">
                {superset && <Badge tone="amber">Supersérie · descanso {b.rest}s após {letter}2</Badge>}
                {b.warmup && <Badge tone="gray">Aquecimento</Badge>}
              </div>
            )}
            {roundBased ? (
              <SupersetCard block={b} bi={bi} letter={letter} prevs={prevs} />
            ) : (
              <div className="space-y-6">
                {b.exercises.map((log, ei) => (
                  <ExerciseCard key={log.exerciseId + ei} block={b} log={log} bi={bi} ei={ei} prev={prevs[ei]} />
                ))}
              </div>
            )}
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
              {confirm === 'discard'
                ? 'Descartar este treino? Nada será salvo.'
                : allDone
                  ? 'Finalizar e salvar este treino?'
                  : 'Ainda há séries não concluídas. Finalizar mesmo assim?'}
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
