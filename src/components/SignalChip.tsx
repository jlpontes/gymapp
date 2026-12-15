import type { Signal } from '../domain/signals'
import { SIGNAL_LABEL } from '../domain/signals'

const TONE: Record<Signal, string> = {
  load_up: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
  reps_up: 'bg-emerald-500/10 text-emerald-300 ring-emerald-500/30',
  same: 'bg-white/5 text-neutral-300 ring-white/10',
  down: 'bg-red-500/10 text-red-300 ring-red-500/30',
  first: 'bg-white/5 text-neutral-400 ring-white/10',
}

/**
 * Selo do exercício. Prioridade: estagnado; voltando de afastamento (quando o último treino
 * não subiu); sinal do último treino.
 */
export function SignalChip({ signal, stagnant, returningPct }: { signal: Signal; stagnant?: boolean; returningPct?: number }) {
  if (stagnant) {
    return <span className="inline-flex shrink-0 rounded-full bg-amber-400/15 px-2 py-0.5 text-xs font-bold text-amber-300 ring-1 ring-amber-400/40">◆ Estagnado</span>
  }
  if (returningPct != null && signal !== 'load_up' && signal !== 'reps_up') {
    return (
      <span className="inline-flex shrink-0 rounded-full bg-sky-400/10 px-2 py-0.5 text-xs font-bold text-sky-300 ring-1 ring-sky-400/30">
        ↺ Voltando · {returningPct}%
      </span>
    )
  }
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-bold ring-1 ${TONE[signal]}`}>{SIGNAL_LABEL[signal]}</span>
}
