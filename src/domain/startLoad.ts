import type { Exercise, LoadSuggestion } from '../types'
import type { SuggestContext } from './suggest'

/**
 * Carga inicial de um exercício novo (sem histórico), a partir de exercícios parecidos.
 * Especificação e fontes: docs/CARGA-INICIAL.md.
 */
export function suggestStartLoad(_def: Exercise, _ctx: SuggestContext): LoadSuggestion | null {
  return null
}
