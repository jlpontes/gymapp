import { useMemo } from 'react'
import type { Exercise, Workout } from '../types'
import { shortPrescription } from '../lib/format'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { suggestContext } from '../domain/suggest'
import { previewCounts, previewSummary, previewWorkout, type NextLoad } from '../domain/progressionExplain'
import { NextLoadLabel } from './NextLoadLabel'

const METHOD: Partial<Record<Exercise['type'], { label: string; cls: string }>> = {
  cluster: { label: 'Cluster', cls: 'text-accent-fg ring-accent/40' },
  myo: { label: 'Myo-Reps', cls: 'text-info-fg ring-info/40' },
  isometric: { label: 'Isometria', cls: 'text-soft ring-fg/15' },
}

function Chip({ label, cls }: { label: string; cls: string }) {
  return <span className={`rounded-md px-1.5 py-px text-caption font-bold uppercase tracking-wide ring-1 ${cls}`}>{label}</span>
}

function Line({ ex, tag, next }: { ex: Exercise; tag?: string; next?: NextLoad }) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        {tag && <span className="w-5 shrink-0 text-caption font-black text-warning">{tag}</span>}
        <span className="min-w-0 flex-1 font-semibold leading-snug text-fg">{ex.name}</span>
        <span className="shrink-0 text-footnote tabular-nums text-muted">{shortPrescription(ex)}</span>
      </div>
      {next && next.kind !== 'none' && (
        <p className={`text-footnote leading-snug ${tag ? 'pl-7' : ''}`}>
          <NextLoadLabel next={next} />
          <span className="text-muted"> · {next.short}</span>
        </p>
      )}
    </div>
  )
}

/**
 * Lista limpa dos exercícios de um treino: número, nome, método e séries; e a prévia das cargas
 * com que cada um vai começar (a mesma conta do motor, `previewWorkout`). Nada é aplicado aqui:
 * no treino a sugestão continua num botão que só vale com o seu toque.
 */
export function WorkoutPreview({ workout }: { workout: Workout }) {
  const { state } = useStore()
  const now = useNow()
  const { sessions, library, events, meta } = state
  const preview = useMemo(
    () => previewWorkout(workout, suggestContext({ sessions, library, events, meta }, now)),
    [workout, sessions, library, events, meta, now],
  )
  const summary = previewSummary(previewCounts(preview))
  return (
    <div>
      {summary && <p className="mb-3 text-footnote font-semibold text-soft">Cargas: {summary}</p>}
      <ol className="divide-y divide-line">
        {workout.blocks.map((b, i) => {
          const superset = b.exercises.length > 1
          const method = superset ? { label: 'Supersérie', cls: 'text-warning-fg ring-warning/40' } : METHOD[b.exercises[0].type]
          return (
            <li key={b.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-fg/5 text-caption font-bold text-muted">{i + 1}</span>
              <div className="min-w-0 flex-1 space-y-1.5">
                {superset ? (
                  b.exercises.map((ex, ei) => <Line key={ex.id} ex={ex} tag={`A${ei + 1}`} next={preview[i]?.[ei]} />)
                ) : (
                  <Line ex={b.exercises[0]} next={preview[i]?.[0]} />
                )}
                {(method || b.warmup) && (
                  <div className="flex gap-1.5">
                    {b.warmup && <Chip label="Aquecimento" cls="text-muted ring-line-strong" />}
                    {method && <Chip {...method} />}
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {summary && (
        <p className="mt-3 text-caption text-muted">Nada muda sem o seu toque: no treino, cada sugestão é um botão. O check-in de hoje pode ajustar estas cargas.</p>
      )}
    </div>
  )
}
