import type { ExerciseLog } from '../types'
import { num } from '../lib/format'
import { Badge } from './ui'

/**
 * Botão da sugestão de carga do motor (src/domain/suggest.ts) e o porquê em uma linha.
 * Nada é aplicado sem o seu toque.
 */
export function SuggestionChip({ log, onApply }: { log: ExerciseLog; onApply: () => void }) {
  const s = log.suggestion
  // Registros antigos (antes do motor) só têm suggestUp.
  if (!s) {
    if (log.suggestUp == null) return null
    if (log.suggestApplied) return <Badge>▲ Carga +{num(log.def.increment)} kg</Badge>
    return (
      <button onClick={onApply} className="min-h-11 rounded-full bg-emerald-500 px-4 text-sm font-bold text-black active:bg-emerald-400">
        ▲ Subir para {num(log.suggestUp)} kg?
      </button>
    )
  }
  if (s.applied) return <Badge>✓ {num(s.load)} kg aplicado</Badge>
  const label =
    s.source === 'progress' ? `▲ Subir para ${num(s.load)} kg?`
    : s.source === 'start' ? `Começar com ${num(s.load)} kg?`
    : s.source === 'return' ? `Voltar com ${num(s.load)} kg?`
    : `Hoje: ${num(s.load)} kg?`
  return (
    <span className="flex w-full flex-col items-start gap-1">
      <button onClick={onApply} className="min-h-11 rounded-full bg-emerald-500 px-4 text-sm font-bold text-black active:bg-emerald-400">
        {label}
      </button>
      <span className="text-xs text-neutral-400">{s.reason}{s.weak ? ' · estimativa fraca' : ''}</span>
      {s.warning && <span className="text-xs text-amber-300">{s.warning}</span>}
    </span>
  )
}
