import type { ExerciseLog, LoadSuggestion } from '../types'
import { num } from '../lib/format'
import { Badge } from './ui'

const BUTTON = 'min-h-11 rounded-full bg-accent px-4 text-footnote font-bold text-on-accent active:bg-accent-press'

/** Recorde como referência; na volta de uma pausa, como meta ("faltam 4 kg"), nunca como cobrança. */
function prText(s: LoadSuggestion): string | null {
  if (!s.pr) return null
  const pr = `${num(s.pr.load)} kg${s.pr.reps ? ` × ${s.pr.reps}` : ''}`
  const gap = Math.round((s.pr.load - s.load) * 100) / 100
  if (s.source === 'return' && gap > 0 && !s.noPR) return `faltam ${num(gap)} kg para o recorde (${pr})`
  return `recorde ${pr}`
}

/**
 * Botão da sugestão de carga do motor (src/domain/suggest.ts) e o porquê em uma linha,
 * com o recorde como referência. Nada é aplicado sem o seu toque.
 */
export function SuggestionChip({ log, onApply }: { log: ExerciseLog; onApply: () => void }) {
  const s = log.suggestion
  // Registros antigos (antes do motor) só têm suggestUp.
  if (!s) {
    if (log.suggestUp == null) return null
    if (log.suggestApplied) return <Badge>▲ Carga +{num(log.def.increment)} kg</Badge>
    return (
      <button onClick={onApply} className={BUTTON}>
        ▲ Subir para {num(log.suggestUp)} kg?
      </button>
    )
  }
  if (s.applied) return <Badge>✓ {num(s.load)} kg aplicado</Badge>
  // Depois da primeira série feita, a sugestão de partida já não vale para o resto.
  if (log.sets.some((x) => x.done)) return null
  // Na volta: se a sugestão é maior que a carga já preenchida, é subida (rampa); se menor, é recomeço leve.
  const filled = log.sets.filter((x) => !x.done && x.load != null).map((x) => x.load as number)
  const climbing = filled.length > 0 && s.load > Math.max(...filled)
  const label =
    s.source === 'progress' || (s.source === 'return' && climbing) ? `▲ Subir para ${num(s.load)} kg?`
    : s.source === 'start' ? `Começar com ${num(s.load)} kg?`
    : s.source === 'return' ? `Voltar com ${num(s.load)} kg?`
    : `Hoje: ${num(s.load)} kg?`
  const pr = prText(s)
  return (
    <span className="flex w-full flex-col items-start gap-0.5">
      <button onClick={onApply} className={BUTTON}>
        {label}
      </button>
      <span className="text-caption text-muted">
        {pr ? s.reason.replace(/\.$/, '') : s.reason}
        {s.weak ? ' · estimativa fraca' : ''}
        {pr && <> · <span aria-hidden>🏆 </span>{pr}</>}
      </span>
      {s.warning && <span className="text-caption text-warning-fg">{s.warning}</span>}
    </span>
  )
}
