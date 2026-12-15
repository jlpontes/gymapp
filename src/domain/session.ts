import type { Exercise, ExerciseLog, Session, Workout } from '../types'
import { emptySets, findPrevLog } from '../lib/progress'
import { suggestLoad, type SuggestContext } from './suggest'

function lastLoad(log: ExerciseLog): number | null {
  const loads = log.sets.filter((s) => s.done && s.load != null).map((s) => s.load as number)
  return loads.length ? Math.max(...loads) : null
}

/**
 * Registro novo de um exercício: cargas da última vez já preenchidas e, se houver,
 * a sugestão do motor (só aplicada se você tocar).
 */
export function buildLog(def: Exercise, ctx: SuggestContext): ExerciseLog {
  const sets = emptySets(def)
  const prev = findPrevLog(ctx.sessions, def.id, ctx.excludeSessionId)
  if (prev && def.type !== 'isometric') {
    const top = lastLoad(prev)
    sets.forEach((s, i) => {
      s.load = def.type === 'myo' ? top : (prev.sets[i]?.load ?? top)
    })
  }
  const suggestion = suggestLoad(def, ctx) ?? undefined
  // suggestUp: formato antigo, mantido para quem ainda lê (relatórios, backups)
  const suggestUp = suggestion?.source === 'progress' && !suggestion.noPR ? suggestion.load : undefined
  return { exerciseId: def.id, def: structuredClone(def), sets, rir: null, suggestUp, suggestion }
}

/**
 * Cria a sessão com as cargas da última vez. A carga NÃO muda sozinha:
 * a sugestão fica num botão que você aplica com um toque.
 */
export function buildSession(workout: Workout, ctx: SuggestContext): Session {
  return {
    id: crypto.randomUUID(),
    workoutId: workout.id,
    workoutName: workout.name,
    startedAt: ctx.now,
    ...(ctx.checkin ? { checkin: ctx.checkin } : {}),
    blocks: workout.blocks.map((b) => ({
      blockId: b.id,
      rest: b.rest,
      warmup: b.warmup,
      exercises: b.exercises.map((def) => buildLog(def, ctx)),
    })),
  }
}
