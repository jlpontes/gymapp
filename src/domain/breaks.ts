import type { Session } from '../types'
import { finishedSessions } from '../lib/progress'

export const DAY = 86_400_000

/** Um período sem treinar entre dois treinos (ou entre o último treino e agora). */
export interface TrainingBreak {
  from: number
  to: number
  days: number
}

/** Início dos treinos finalizados, do mais antigo ao mais recente (ignora `excludeId`). */
export function sessionTimes(sessions: Session[], excludeId?: string): number[] {
  return finishedSessions(sessions)
    .filter((s) => s.id !== excludeId)
    .map((s) => s.startedAt)
    .sort((a, b) => a - b)
}

/** Afastamentos de pelo menos `minDays` dias, do mais antigo ao mais recente. */
export function trainingBreaks(sessions: Session[], now: number, minDays = 14): TrainingBreak[] {
  const ts = sessionTimes(sessions)
  const out: TrainingBreak[] = []
  for (let i = 1; i <= ts.length; i++) {
    const from = ts[i - 1]
    const to = i < ts.length ? ts[i] : now
    const days = Math.floor((to - from) / DAY)
    if (days >= minDays) out.push({ from, to, days })
  }
  return out
}

/** Dias desde o último treino (de qualquer ficha ou, com exerciseId, deste exercício). null = nunca. */
export function daysSinceLast(sessions: Session[], now: number, exerciseId?: string): number | null {
  for (const s of finishedSessions(sessions)) {
    if (exerciseId && !s.blocks.some((b) => b.exercises.some((e) => e.exerciseId === exerciseId && e.sets.some((x) => x.done)))) continue
    return Math.floor((now - s.startedAt) / DAY)
  }
  return null
}

/**
 * Maior período sem treinar NADA entre `from` e `to` (em dias), olhando todos os treinos.
 * `times` vem de sessionTimes (ordenado). Ex: o exercício ficou 6 semanas sem aparecer, mas você
 * treinou pernas toda semana: a parada total foi de só alguns dias.
 */
export function longestStopDays(times: number[], from: number, to: number): number {
  let prev = from
  let longest = 0
  for (const t of times) {
    if (t <= from) continue
    if (t >= to) break
    longest = Math.max(longest, t - prev)
    prev = t
  }
  longest = Math.max(longest, to - prev)
  return Math.floor(longest / DAY)
}
