import type { AppState, DayCheckIn, Exercise, ExerciseLog, LibraryExercise, LoadSuggestion, Meta, Session, TimelineEvent } from '../types'
import { findPrevLog, metGoal } from '../lib/progress'
import { suggestStartLoad } from './startLoad'
import { dayAdjustment } from './dayState'
import { learnedWeights } from './dayInsights'
import { returnSuggestion } from './retorno'
import { entriesFor, recordsOf } from './signals'

/**
 * Motor de sugestão de carga: "com quanto eu começo este exercício hoje?".
 * Um único lugar para todas as situações, nesta prioridade:
 *   1. histórico e treino em dia → regra de progressão (meta batida → +incremento);
 *   2. histórico, mas voltando de afastamento → histórico com desconto e rampa (retorno.ts, docs/CARGA-RETORNO.md);
 *   3. exercício novo → proporção com exercícios parecidos (startLoad.ts, docs/CARGA-INICIAL.md);
 *   4. por cima de tudo, o ajuste do dia (dayState.ts, docs/ESTADO-DO-DIA.md).
 * A sugestão nunca é aplicada sozinha e nunca mexe em recordes: o recorde vai junto só como referência (`pr`).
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

const noLoad = (def: Exercise) => def.type === 'isometric' || def.equipment === 'bodyweight'

/** Recorde do exercício (só leitura do histórico): maior carga e mais reps com ela. */
export function exercisePR(sessions: Session[], exerciseId: string): LoadSuggestion['pr'] {
  const r = recordsOf(entriesFor(sessions, exerciseId))
  if (!r.maxLoad) return undefined
  return { load: r.maxLoad.value, reps: r.mostRepsAtMax?.reps ?? 0 }
}

/** Sugestão base (sem o ajuste do dia). */
function baseSuggestion(def: Exercise, ctx: SuggestContext, prev: ExerciseLog | null): LoadSuggestion | null {
  if (noLoad(def)) return null
  if (!prev) return suggestStartLoad(def, ctx)
  const back = returnSuggestion(def, ctx)
  if (back) return back
  const top = topLoad(prev)
  if (top == null) return null
  if (metGoal(prev) && def.increment > 0) {
    return { load: top + def.increment, source: 'progress', reason: 'Bateu a meta da última vez.' }
  }
  return null
}

export function suggestLoad(def: Exercise, ctx: SuggestContext): LoadSuggestion | null {
  const prev = findPrevLog(ctx.sessions, def.id, ctx.excludeSessionId)
  const base = baseSuggestion(def, ctx, prev)
  let out = base
  if (ctx.checkin && !ctx.checkin.ok && !noLoad(def)) {
    // Sem sugestão, mas com check-in: parte da mesma carga da última vez para aplicar o ajuste do dia.
    const top = prev ? topLoad(prev) : null
    const start = base ?? (top != null ? { load: top, source: 'day' as const, reason: 'Mesma carga da última vez.' } : null)
    out = start ? dayAdjustment(start, def, ctx.checkin, learnedWeights(ctx.sessions), top) : null
  }
  if (!out || !prev) return out
  // Regra de ouro: o recorde nunca é apagado nem rebaixado; vai junto como referência e meta.
  const pr = exercisePR(ctx.sessions, def.id)
  return pr ? { ...out, pr } : out
}
