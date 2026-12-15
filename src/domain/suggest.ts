import type { AppState, DayCheckIn, Exercise, ExerciseLog, LibraryExercise, LoadSuggestion, Meta, Session, TimelineEvent } from '../types'
import { findPrevLog, metGoal } from '../lib/progress'
import { suggestStartLoad } from './startLoad'
import { dayAdjustment } from './dayState'

/**
 * Motor de sugestão de carga: "com quanto eu começo este exercício hoje?".
 * Um único lugar para todas as situações, nesta prioridade:
 *   1. histórico e treino em dia → regra de progressão (meta batida → +incremento);
 *   2. histórico, mas voltando de afastamento → histórico com desconto e rampa (docs/CARGA-RETORNO.md);
 *   3. exercício novo → proporção com exercícios parecidos (startLoad.ts, docs/CARGA-INICIAL.md);
 *   4. por cima de tudo, o ajuste do dia (dayState.ts, docs/ESTADO-DO-DIA.md).
 * A sugestão nunca é aplicada sozinha e nunca mexe em recordes.
 */
export interface SuggestContext {
  /** Treinos (finalizados ou não; só os finalizados contam) */
  sessions: Session[]
  library: LibraryExercise[]
  events: TimelineEvent[]
  meta: Meta
  now: number
  checkin?: DayCheckIn
  /** Sessão a ignorar (a que está em andamento) */
  excludeSessionId?: string
}

export function suggestContext(state: Pick<AppState, 'sessions' | 'library' | 'events' | 'meta'>, now: number, checkin?: DayCheckIn, excludeSessionId?: string): SuggestContext {
  return { sessions: state.sessions, library: state.library, events: state.events, meta: state.meta, now, checkin, excludeSessionId }
}

function topLoad(log: ExerciseLog): number | null {
  const loads = log.sets.filter((s) => s.done && s.load != null).map((s) => s.load as number)
  return loads.length ? Math.max(...loads) : null
}

/** Sugestão base (sem o ajuste do dia). */
function baseSuggestion(def: Exercise, ctx: SuggestContext): LoadSuggestion | null {
  if (def.type === 'isometric' || def.equipment === 'bodyweight') return null
  const prev = findPrevLog(ctx.sessions, def.id, ctx.excludeSessionId)
  if (!prev) return suggestStartLoad(def, ctx)
  const top = topLoad(prev)
  if (top == null) return null
  if (metGoal(prev) && def.increment > 0) {
    return { load: top + def.increment, source: 'progress', reason: 'Bateu a meta da última vez.' }
  }
  return null
}

export function suggestLoad(def: Exercise, ctx: SuggestContext): LoadSuggestion | null {
  const base = baseSuggestion(def, ctx)
  if (!ctx.checkin || ctx.checkin.ok || def.type === 'isometric' || def.equipment === 'bodyweight') return base
  // Sem sugestão, mas com check-in: parte da mesma carga da última vez para aplicar o ajuste do dia.
  const prev = findPrevLog(ctx.sessions, def.id, ctx.excludeSessionId)
  const top = prev ? topLoad(prev) : null
  const start = base ?? (top != null ? { load: top, source: 'day' as const, reason: 'Mesma carga da última vez.' } : null)
  return start ? dayAdjustment(start, def, ctx.checkin) : null
}
