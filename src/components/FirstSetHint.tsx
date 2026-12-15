import { useMemo } from 'react'
import type { ExerciseLog } from '../types'
import { useStore } from '../store'
import { findPrevLog } from '../lib/progress'
import { num } from '../lib/format'
import { dayPlan, firstSetCheck } from '../domain/dayState'

/**
 * "A primeira série manda": se a 1ª série sair bem diferente do previsto, sugere a carga das
 * próximas (src/domain/dayState.ts → firstSetCheck). Vale mais que o check-in.
 * Nada muda sem o seu toque. Some quando você já mudou a carga ou fez a 2ª série.
 */
export function FirstSetHint({ log, onApply }: { log: ExerciseLog; onApply?: (load: number) => void }) {
  const { state } = useStore()
  const activeId = state.active?.id
  const prev = useMemo(() => findPrevLog(state.sessions, log.exerciseId, activeId), [state.sessions, log.exerciseId, activeId])
  const checkin = state.active?.checkin
  const noPR = !!log.suggestion?.noPR || (!!checkin && dayPlan(checkin, log.def).noPR)
  const hint = firstSetCheck(log, prev, { noPR })
  if (!hint) return null
  const tone = hint.kind === 'heavier' ? 'ring-warning/40 text-warning-fg' : 'ring-accent/40 text-emerald-200'
  return (
    <div role="status" className={`mt-2 flex items-center gap-3 rounded-control bg-white/5 px-3 py-2 text-footnote ring-1 ${tone}`}>
      <p className="min-w-0 flex-1">{hint.text}</p>
      {onApply && (
        <button
          onClick={() => onApply(hint.load)}
          className="min-h-11 shrink-0 rounded-full bg-surface-2 px-4 font-bold text-white active:bg-surface-3"
        >
          Usar {num(hint.load)} kg
        </button>
      )}
    </div>
  )
}
