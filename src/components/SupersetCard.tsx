import type { BlockLog, ExerciseLog } from '../types'
import { ExerciseHeader, RirPicker, TradRow } from './ExerciseCard'
import { prevText, repsFieldId, useExerciseActions } from './exerciseActions'
import { predictedReps } from '../lib/progress'

interface Props {
  block: BlockLog
  bi: number
  letter: string
  prevs: (ExerciseLog | null)[]
}

/** Supersérie organizada por rodada: A1 e A2 lado a lado, descanso só depois do A2. */
export function SupersetCard({ block, bi, letter, prevs }: Props) {
  const [l1, l2] = block.exercises
  const a1 = useExerciseActions(bi, 0, block, l1, prevs[0])
  const a2 = useExerciseActions(bi, 1, block, l2, prevs[1])
  const pairs: [ExerciseLog, typeof a1, string, ExerciseLog | null][] = [
    [l1, a1, `${letter}1`, prevs[0]],
    [l2, a2, `${letter}2`, prevs[1]],
  ]
  const rounds = Math.max(l1.sets.length, l2.sets.length)
  const current = Array.from({ length: rounds }).findIndex((_, r) => pairs.some(([l]) => l.sets[r] && !l.sets[r].done))

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        {pairs.map(([log, a, tag]) => (
          <ExerciseHeader key={tag} log={log} tag={tag} actions={a} showType={false} />
        ))}
      </div>

      <div className="space-y-2">
        {Array.from({ length: rounds }).map((_, r) => {
          const isCurrent = r === current
          const roundDone = pairs.every(([l]) => !l.sets[r] || l.sets[r].done)
          return (
            <div
              key={r}
              className={`space-y-2 rounded-xl p-2 ${isCurrent ? 'bg-white/[0.04] ring-1 ring-amber-400/40' : roundDone ? 'opacity-60' : ''}`}
            >
              <div className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                Rodada {r + 1}
                {r === 0 && <span className="ml-3 text-neutral-600">kg · reps</span>}
              </div>
              {pairs.map(([log, a, tag, prev], ei) =>
                log.sets[r] ? (
                  <TradRow
                    key={tag}
                    label={tag}
                    set={log.sets[r]}
                    def={log.def}
                    hint={prevText(prev, r)}
                    repsId={repsFieldId(bi, ei, r)}
                    predicted={predictedReps(prev, r)}
                    onLoad={(v) => a.editLoad(r, v)}
                    onReps={(v) => a.editSet(r, { reps: v })}
                    onToggle={() => a.toggleTraditional(r)}
                  />
                ) : null,
              )}
            </div>
          )
        })}
      </div>

      <div className="space-y-2">
        {pairs.map(([log, a, tag, prev]) => (
          <RirPicker key={tag} log={log} prev={prev} actions={a} tag={tag} />
        ))}
      </div>
    </div>
  )
}
