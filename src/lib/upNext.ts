import type { BlockLog, ExerciseLog, Session } from '../types'
import { num } from './format'
import { blockFinished, rirVisible } from './flow'
import { myoStep } from './myo'

/** O que vem depois do descanso: nome do exercício e o passo ("série 3 · 24 kg"). */
export interface UpNext {
  name: string
  detail: string
}

const withLoad = (text: string, load: number | null | undefined) => (load != null ? `${text} · ${num(load)} kg` : text)

/** Próximo passo pendente de um exercício (null se ele já acabou, RIR incluído). */
function nextStep(log: ExerciseLog): string | null {
  const { def, sets } = log
  if (def.type === 'myo') {
    const step = myoStep(log)
    if (step.kind === 'activation') return 'ativação'
    if (step.kind === 'mini') return `mini ${step.n} de ${step.total}`
  } else {
    const si = sets.findIndex((s) => !s.done)
    if (si !== -1) {
      const s = sets[si]
      if (def.type === 'isometric') return `série ${si + 1} · ${def.duration} s`
      if (def.type === 'cluster') {
        // miniblocos marcados ficam no começo; a lista pode ser mais curta que a ficha
        const marked = s.blocks ?? []
        const free = marked.findIndex((b) => !b)
        const mi = Math.min(free === -1 ? marked.length : free, def.miniBlocks.length - 1)
        return withLoad(`série ${si + 1} · bloco ${mi + 1}`, s.load)
      }
      return withLoad(`série ${si + 1}`, s.load)
    }
  }
  return rirVisible(log) && log.rir == null ? 'anotar o RIR' : null
}

/** Supersérie por rodada (A1 e A2 tradicionais): a ordem é rodada a rodada, não exercício a exercício. */
const roundBased = (b: BlockLog) => b.exercises.length === 2 && b.exercises.every((e) => e.def.type === 'traditional')

function blockNext(b: BlockLog): UpNext | null {
  if (roundBased(b)) {
    const rounds = Math.max(...b.exercises.map((e) => e.sets.length))
    for (let r = 0; r < rounds; r++) {
      const log = b.exercises.find((e) => e.sets[r] && !e.sets[r].done)
      if (log) return { name: log.def.name, detail: withLoad(`rodada ${r + 1}`, log.sets[r].load) }
    }
  }
  for (const log of b.exercises) {
    const detail = nextStep(log)
    if (detail) return { name: log.def.name, detail }
  }
  return null
}

/**
 * "A seguir" da doca do descanso. Olha o bloco aberto; se ele já terminou, o próximo pendente
 * (o mesmo que o treino abre sozinho: primeiro depois do atual, senão o primeiro que faltou).
 * Só lê o treino: não muda nada nem decide carga.
 */
export function upNext(session: Session): UpNext | null {
  const { blocks } = session
  if (!blocks.length) return null
  const current = Math.min(session.current ?? 0, blocks.length - 1)
  const finished = blocks.map(blockFinished)
  let target = current
  if (finished[current]) {
    const after = finished.findIndex((x, i) => i > current && !x)
    target = after !== -1 ? after : finished.findIndex((x) => !x)
  }
  return target === -1 ? null : blockNext(blocks[target])
}
