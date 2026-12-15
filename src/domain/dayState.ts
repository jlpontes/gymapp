import type { DayCheckIn, Exercise, LoadSuggestion } from '../types'

/**
 * Ajuste do dia ("como estou hoje") por cima de qualquer sugestão.
 * Especificação e fontes: docs/ESTADO-DO-DIA.md.
 */
export function dayAdjustment(base: LoadSuggestion, _def: Exercise, _checkin: DayCheckIn): LoadSuggestion | null {
  // Sem ajuste: só mantém sugestões reais (a "mesma carga" do dia não vira botão).
  return base.source === 'day' ? null : base
}
