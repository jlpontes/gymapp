import type { Signal } from '../domain/signals'
import { SIGNAL_LABEL } from '../domain/signals'

const TONE: Record<Signal, string> = {
  load_up: 'bg-accent/15 text-accent-fg ring-accent/40',
  reps_up: 'bg-accent/10 text-accent-fg ring-accent/30',
  same: 'bg-white/5 text-soft ring-line-strong',
  down: 'bg-danger-press/10 text-danger-fg ring-danger/30',
  first: 'bg-white/5 text-muted ring-line-strong',
}

/**
 * Selo do exercício. Prioridade: queda planejada (seguiu a sugestão reduzida); estagnado; voltando de afastamento (quando o último treino
 * não subiu); sinal do último treino.
 */
export function SignalChip({ signal, stagnant, returningPct, planned }: { signal: Signal; stagnant?: boolean; returningPct?: number; planned?: boolean }) {
  // Carga mais baixa de propósito (volta de pausa ou dia ruim) e seguida: não é queda
  if (planned && signal === 'down') {
    return <span className="inline-flex shrink-0 rounded-full bg-info/10 px-2 py-0.5 text-caption font-bold text-info-fg ring-1 ring-info/30">↺ Como planejado</span>
  }
  if (stagnant) {
    return <span className="inline-flex shrink-0 rounded-full bg-warning/15 px-2 py-0.5 text-caption font-bold text-warning-fg ring-1 ring-warning/40">◆ Estagnado</span>
  }
  if (returningPct != null && signal !== 'load_up' && signal !== 'reps_up') {
    return (
      <span className="inline-flex shrink-0 rounded-full bg-info/10 px-2 py-0.5 text-caption font-bold text-info-fg ring-1 ring-info/30">
        ↺ Voltando · {returningPct}%
      </span>
    )
  }
  return <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-caption font-bold ring-1 ${TONE[signal]}`}>{SIGNAL_LABEL[signal]}</span>
}
