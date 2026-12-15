import type { Exercise, Workout } from '../types'
import { shortPrescription } from '../lib/format'

const METHOD: Partial<Record<Exercise['type'], { label: string; cls: string }>> = {
  cluster: { label: 'Cluster', cls: 'text-emerald-300 ring-emerald-500/40' },
  myo: { label: 'Myo-Reps', cls: 'text-sky-300 ring-sky-400/40' },
  isometric: { label: 'Isometria', cls: 'text-neutral-300 ring-white/15' },
}

function Chip({ label, cls }: { label: string; cls: string }) {
  return <span className={`rounded-md px-1.5 py-px text-[11px] font-bold uppercase tracking-wide ring-1 ${cls}`}>{label}</span>
}

function Line({ ex, tag }: { ex: Exercise; tag?: string }) {
  return (
    <div className="flex items-baseline gap-2">
      {tag && <span className="w-5 shrink-0 text-xs font-black text-amber-400">{tag}</span>}
      <span className="min-w-0 flex-1 font-semibold leading-snug text-white">{ex.name}</span>
      <span className="shrink-0 text-sm tabular-nums text-neutral-400">{shortPrescription(ex)}</span>
    </div>
  )
}

/** Lista limpa dos exercícios de um treino: número, nome, método e séries. */
export function WorkoutPreview({ workout }: { workout: Workout }) {
  return (
    <ol className="divide-y divide-white/5">
      {workout.blocks.map((b, i) => {
        const superset = b.exercises.length > 1
        const method = superset ? { label: 'Supersérie', cls: 'text-amber-300 ring-amber-400/40' } : METHOD[b.exercises[0].type]
        return (
          <li key={b.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/5 text-xs font-bold text-neutral-400">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-1.5">
              {superset ? (
                b.exercises.map((ex, ei) => <Line key={ex.id} ex={ex} tag={`A${ei + 1}`} />)
              ) : (
                <Line ex={b.exercises[0]} />
              )}
              {(method || b.warmup) && (
                <div className="flex gap-1.5">
                  {b.warmup && <Chip label="Aquecimento" cls="text-neutral-400 ring-white/10" />}
                  {method && <Chip {...method} />}
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ol>
  )
}
