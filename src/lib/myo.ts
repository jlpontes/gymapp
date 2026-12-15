import type { AppState, Exercise, ExerciseLog } from '../types'
import { MYO_PAUSE_LABEL } from './flow'

/**
 * Myo-Reps guiado, um passo de cada vez.
 *
 * Formato dos dados (não muda): `sets[0]` é a ativação, `sets[1..]` são as mini-séries e
 * `myoEnded` marca que o Myo acabou antes da última mini (falhou ou foi encerrado).
 * As funções abaixo não alteram o registro recebido: devolvem uma cópia nova.
 */

export type MyoStep =
  | { kind: 'activation' }
  /** si = índice em sets (1 = primeira mini); n = número da mini (1..total) */
  | { kind: 'mini'; si: number; n: number; total: number; target: number }
  /** complete = todas as minis; failed = uma mini ficou abaixo da meta; ended = encerrado à mão */
  | { kind: 'done'; reason: 'complete' | 'failed' | 'ended'; failedAt?: number }

/** O que vem depois do toque: pausa curta, descanso completo ou nada. */
export type MyoTimer = 'micro' | 'rest' | null

export interface MyoResult {
  log: ExerciseLog
  timer: MyoTimer
}

const copy = (log: ExerciseLog): ExerciseLog => structuredClone(log)

/** Índice da última etapa concluída (−1 = nenhuma). */
export function lastDoneIndex(log: ExerciseLog): number {
  for (let i = log.sets.length - 1; i >= 0; i--) if (log.sets[i].done) return i
  return -1
}

/** Passo atual do Myo-Reps. */
export function myoStep(log: ExerciseLog): MyoStep {
  const [act, ...minis] = log.sets
  if (!act?.done) return { kind: 'activation' }
  const total = minis.length
  const target = log.def.miniReps
  if (!log.myoEnded) {
    const k = minis.findIndex((m) => !m.done)
    if (k !== -1) return { kind: 'mini', si: k + 1, n: k + 1, total, target }
    return { kind: 'done', reason: 'complete' }
  }
  const last = lastDoneIndex(log)
  if (last >= 1 && (log.sets[last].reps ?? 0) < target) return { kind: 'done', reason: 'failed', failedAt: last }
  if (minis.every((m) => m.done)) return { kind: 'done', reason: 'complete' }
  return { kind: 'done', reason: 'ended' }
}

/** Conclui a ativação com as reps feitas. A carga da ativação vale para as minis. */
export function completeActivation(log: ExerciseLog, reps: number, now: number): MyoResult {
  if (log.sets[0]?.done) return { log, timer: null }
  const l = copy(log)
  const act = l.sets[0]
  act.done = true
  act.reps = reps
  act.doneAt = now
  for (const s of l.sets.slice(1)) if (!s.done) s.load = act.load
  l.myoEnded = false
  return { log: l, timer: l.sets.length > 1 ? 'micro' : 'rest' }
}

/**
 * "Fiz N" na mini atual. Regra do método: se saiu menos que a meta, o Myo acaba ali
 * e começa o descanso completo. Na última mini também começa o descanso.
 */
export function doMini(log: ExerciseLog, reps: number, now: number): MyoResult {
  const step = myoStep(log)
  if (step.kind !== 'mini') return { log, timer: null }
  const l = copy(log)
  const s = l.sets[step.si]
  s.done = true
  s.reps = reps
  s.load = l.sets[0].load
  s.doneAt = now
  const failed = reps < step.target
  if (failed) l.myoEnded = true
  const last = step.si === l.sets.length - 1
  return { log: l, timer: failed || last ? 'rest' : 'micro' }
}

/** Encerrar à mão (depois da ativação). */
export function endMyo(log: ExerciseLog): MyoResult {
  if (myoStep(log).kind !== 'mini') return { log, timer: null }
  const l = copy(log)
  l.myoEnded = true
  return { log: l, timer: 'rest' }
}

/** Continuar um Myo encerrado à mão (não vale para o que parou por falha: corrija a mini). */
export function reopenMyo(log: ExerciseLog): ExerciseLog {
  const step = myoStep(log)
  if (step.kind !== 'done' || step.reason !== 'ended') return log
  const l = copy(log)
  l.myoEnded = false
  return l
}

/**
 * Corrige as reps de uma etapa já feita, mantendo os dados coerentes:
 * - a última mini feita passa a ficar abaixo da meta → o Myo acaba ali (myoEnded);
 * - a última mini feita estava abaixo da meta e foi corrigida para a meta → o Myo reabre
 *   (o próximo passo é a mini seguinte).
 * Minis feitas depois de uma mini corrigida nunca são apagadas: são séries reais.
 * `done` e `doneAt` (horário) não mudam.
 */
export function editStep(log: ExerciseLog, si: number, reps: number): ExerciseLog {
  const set = log.sets[si]
  if (!set?.done || reps < 0 || set.reps === reps) return log
  const l = copy(log)
  const before = set.reps ?? 0
  l.sets[si].reps = reps
  if (si > 0 && si === lastDoneIndex(l)) {
    const target = l.def.miniReps
    if (reps < target) l.myoEnded = true
    else if (before < target && l.myoEnded) l.myoEnded = false
  }
  return l
}

/** Desfaz a última etapa feita (só a última, para a sequência continuar coerente). */
export function undoLast(log: ExerciseLog): ExerciseLog {
  const i = lastDoneIndex(log)
  if (i < 0) return log
  const l = copy(log)
  const s = l.sets[i]
  s.done = false
  delete s.doneAt
  // Nas minis as reps vêm do botão "Fiz N"; na ativação o número fica no campo para reaproveitar.
  if (i > 0) s.reps = null
  l.myoEnded = false
  return l
}

/** Mesma carga em todas as etapas (ativação e minis). */
export function setMyoLoad(log: ExerciseLog, load: number | null): ExerciseLog {
  const l = copy(log)
  for (const s of l.sets) s.load = load
  return l
}

export interface MyoDone {
  si: number
  reps: number
  /** Mini abaixo da meta */
  short: boolean
}

/** Etapas feitas, em ordem, para o resumo "15 + 4 + 4 + 3". */
export function myoDoneSteps(log: ExerciseLog): MyoDone[] {
  return log.sets.flatMap((s, si) =>
    s.done ? [{ si, reps: s.reps ?? 0, short: si > 0 && (s.reps ?? 0) < log.def.miniReps }] : [],
  )
}

/** "15 + 4 + 4 + 3" (vazio se nada foi feito). */
export function myoSumText(log: ExerciseLog | null): string {
  if (!log) return ''
  return myoDoneSteps(log).map((d) => d.reps).join(' + ')
}

/** Botões menores "Fiz 3 / 2 / 1" (abaixo da meta, no máximo 5). */
export function shortChoices(def: Exercise): number[] {
  const out: number[] = []
  for (let r = def.miniReps - 1; r >= 1 && out.length < 5; r--) out.push(r)
  return out
}

/** Opções de reps ao corrigir uma etapa (inclui sempre o valor atual). */
export function editChoices(def: Exercise, si: number, current: number | null): number[] {
  const [lo, hi] = si === 0 ? [Math.max(1, def.repMin - 4), def.repMax + 5] : [1, def.miniReps + 2]
  const out: number[] = []
  for (let r = lo; r <= hi; r++) out.push(r)
  if (current != null && !out.includes(current)) out.push(current)
  return out.sort((a, b) => a - b)
}

/**
 * A pausa curta do Myo está sendo mostrada no lugar do passo (dentro do cartão do exercício)?
 * Nesse caso o rodapé do timer fica escondido para não mostrar dois relógios.
 */
export function myoPauseInPlace(state: Pick<AppState, 'active' | 'timer'>): boolean {
  const { active, timer } = state
  if (!active || !timer || timer.kind !== 'micro' || timer.label !== MYO_PAUSE_LABEL) return false
  const bi = Math.max(0, Math.min(active.current ?? 0, active.blocks.length - 1))
  return !!active.blocks[bi]?.exercises.some((e) => e.def.type === 'myo' && myoStep(e).kind === 'mini')
}
