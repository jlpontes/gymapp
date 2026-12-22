import { nextLabel, type NextKind, type NextLoad } from '../domain/progressionExplain'

/** Cor pelo significado (uma cor, um significado): lima = subir; pervinca = contexto (volta, check-in); o resto neutro. */
const TONE: Record<NextKind, string> = {
  up: 'text-accent-fg',
  same: 'text-fg',
  down: 'text-info-fg',
  start: 'text-soft',
  none: 'text-muted',
}

/** "▲ 26 kg" com o sentido falado para o VoiceOver ("sobe para 26 kg"). O símbolo nunca é a única pista. */
export function NextLoadLabel({ next }: { next: NextLoad }) {
  const l = nextLabel(next)
  return (
    <b className={`whitespace-nowrap font-display tabular-nums ${TONE[next.kind]}`}>
      {l.symbol && <span aria-hidden="true">{l.symbol} </span>}
      <span className="sr-only">{l.spoken} </span>
      {l.text}
    </b>
  )
}
