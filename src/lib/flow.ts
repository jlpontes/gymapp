import type { BlockLog, ExerciseLog, TimerState } from '../types'
import { isLogComplete } from './progress'

export interface NextTimer {
  seconds: number
  label: string
  kind: TimerState['kind']
}

/** Rótulo da pausa curta do Myo-Reps. A tela do Myo usa para mostrar a pausa no lugar do passo. */
export const MYO_PAUSE_LABEL = 'Pausa Myo'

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

export { rest as blockRest }

/**
 * Falta só o último toque do exercício (última série tradicional, ou último minibloco do Cluster)?
 * Então o RIR já aparece e tocar nele conclui a série e anota o RIR de uma vez.
 * O RIR continua sendo escolhido por você: nada é preenchido sozinho.
 */
export function rirCanFinish(log: ExerciseLog): boolean {
  const { def, sets } = log
  const last = sets.at(-1)
  if (!last || last.done || !sets.slice(0, -1).every((s) => s.done)) return false
  if (def.type === 'traditional') return true
  if (def.type === 'cluster') return (last.blocks ?? []).slice(0, -1).every(Boolean)
  return false
}

/** O RIR aparece depois da última série (ou quando ele mesmo pode concluir a última). */
export function rirVisible(log: ExerciseLog): boolean {
  if (log.def.type === 'isometric') return false
  if (log.rir != null) return true
  if (log.def.type === 'myo') return isLogComplete(log) && !!log.sets[0]?.done
  return !!log.sets.at(-1)?.done || rirCanFinish(log)
}

/**
 * Bloco terminado de verdade: todas as séries feitas e o RIR anotado onde ele é pedido.
 * Só então o treino passa sozinho para o próximo bloco (antes, o RIR sumia 0,6 s depois da última série).
 */
export function blockFinished(block: BlockLog): boolean {
  return block.exercises.every((e) => isLogComplete(e) && !(rirVisible(e) && e.rir == null))
}
