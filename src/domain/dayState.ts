import type { DayCheckIn, Exercise, LoadSuggestion } from '../types'

/**
 * Ajuste do dia ("como estou hoje") por cima de qualquer sugestão.
 * Especificação e fontes: docs/ESTADO-DO-DIA.md.
 */
export function dayAdjustment(base: LoadSuggestion, _def: Exercise, _checkin: DayCheckIn): LoadSuggestion {
  return base
}
