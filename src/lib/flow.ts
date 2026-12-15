import type { BlockLog, ExerciseLog, TimerState } from '../types'

export interface NextTimer {
  seconds: number
  label: string
  kind: TimerState['kind']
}

const rest = (b: BlockLog): NextTimer => ({ seconds: b.rest, label: 'Descanso', kind: 'rest' })

/** Timer depois de concluir uma série tradicional ou isometria. */
export function afterSet(block: BlockLog, exIdx: number): NextTimer | null {
  // Supersérie: só descansa depois do último exercício da rodada
  if (exIdx < block.exercises.length - 1) return null
  return rest(block)
}

/** Timer depois de marcar um minibloco do Cluster. */
export function afterClusterBlock(block: BlockLog, log: ExerciseLog, miniIdx: number): NextTimer {
  if (miniIdx < log.def.miniBlocks.length - 1) {
    return { seconds: log.def.microRest, label: 'Micropausa', kind: 'micro' }
  }
  return rest(block)
}

/** Timer depois de uma série do Myo-Reps (0 = ativação). */
export function afterMyo(block: BlockLog, log: ExerciseLog, setIdx: number): NextTimer {
  if (setIdx < log.def.miniSets) return { seconds: log.def.microRest, label: 'Pausa Myo', kind: 'micro' }
  return rest(block)
}

export { rest as blockRest }
