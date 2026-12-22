import type { AppState, RoutineVersion, Workout } from '../types'
import { finishedSessions } from '../lib/progress'

/** Nome da versão atual das fichas (dados antigos não têm nome: "Ficha 1"). */
export function currentRoutineName(meta: AppState['meta']): string {
  return meta.routineName ?? 'Ficha 1'
}

/** Início da versão atual: o registrado ou, em dados antigos, o primeiro treino finalizado. */
export function currentRoutineStart(state: Pick<AppState, 'meta' | 'sessions'>, now: number): number {
  return state.meta.routineStartedAt ?? finishedSessions(state.sessions).at(-1)?.startedAt ?? now
}

/**
 * Cópia das fichas atuais como uma versão encerrada em `now` (para ir para Rotina › Versões).
 * Recebe o estado normal (não o rascunho do immer) e não muda nada: quem chama guarda a versão.
 */
export function archiveCurrent(
  state: Pick<AppState, 'meta' | 'sessions' | 'workouts'>,
  now: number,
  id: string = crypto.randomUUID(),
): RoutineVersion {
  return {
    id,
    name: currentRoutineName(state.meta),
    startedAt: currentRoutineStart(state, now),
    endedAt: now,
    workouts: structuredClone(state.workouts),
  }
}

/** As duas listas de fichas são iguais (mesmos treinos, exercícios e prescrições)? */
export function sameWorkouts(a: Workout[], b: Workout[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}
