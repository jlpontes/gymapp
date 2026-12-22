import type { BlockLog, ExerciseLog } from '../types'
import { FirstSetHint } from './FirstSetHint'
import { ExerciseHeader, RirPicker, TradRow } from './ExerciseCard'
import { prevText, repsFieldId, useExerciseActions } from './exerciseActions'
import { metGoal, predictedReps } from '../lib/progress'
import { SuggestionChip } from './SuggestionChip'
import { Badge } from './ui'

interface Props {
  block: BlockLog
  bi: number
  letter: string
  prevs: (ExerciseLog | null)[]
}

const hasChip = (l: ExerciseLog) => l.suggestion != null || l.suggestUp != null || metGoal(l)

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
      <div className="space-y-1">
        {pairs.map(([log, a, tag]) => (
          <ExerciseHeader key={tag} log={log} tag={tag} actions={a} showType={false} chips={false} />
        ))}
      </div>

      {/* Sugestões lado a lado (A1 | A2), para as rodadas não descerem */}
      {pairs.some(([l]) => hasChip(l)) && (
        <div className="grid grid-cols-2 gap-2">
          {pairs.map(([log, a, tag]) => (
            <div key={tag} className="min-w-0 space-y-1 text-footnote">
              {hasChip(log) && <span className="text-caption font-black text-soft">{tag}</span>}
              <SuggestionChip log={log} onApply={a.applySuggestion} />
              {metGoal(log) && <Badge>✓ Meta batida</Badge>}
            </div>
          ))}
        </div>
      )}
      {pairs.map(([log, a, tag]) => (
        <FirstSetHint key={tag} log={log} onApply={(load) => a.edit((l) => { for (const s of l.sets) if (!s.done) s.load = load })} />
      ))}

      <div className="space-y-2">
        {Array.from({ length: rounds }).map((_, r) => {
          const isCurrent = r === current
          const roundDone = pairs.every(([l]) => !l.sets[r] || l.sets[r].done)
          return (
            // Rodada atual = chapa erguida com contorno lima; rodada feita mostra as linhas no estado "feita"
            // (sem esmaecer: opacidade baixava o contraste do texto). Mesmo espaço em todas: nada pula.
            <div
              key={r}
              className={`space-y-1 rounded-card p-2 ring-[1.5px] ring-inset ${isCurrent ? 'bg-surface-2 ring-accent/70' : 'ring-transparent'}`}
            >
              <div className={`px-1 text-caption font-semibold uppercase tracking-wide ${isCurrent ? 'text-accent-fg' : 'text-subtle'}`}>
                {roundDone && <span aria-hidden>✓ </span>}Rodada {r + 1}
                {r === 0 && <span className="ml-3 text-faint">kg · reps</span>}
              </div>
              {pairs.map(([log, a, tag, prev], ei) =>
                log.sets[r] ? (
                  <TradRow
                    key={tag}
                    label={tag}
                    who={`${tag}, rodada ${r + 1}`}
                    set={log.sets[r]}
                    def={log.def}
                    hint={prevText(prev, r)}
                    repsId={repsFieldId(bi, ei, r)}
                    predicted={predictedReps(prev, r)}
                    inRound
                    current={isCurrent && pairs.findIndex(([l]) => l.sets[r] && !l.sets[r].done) === ei}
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
