import type { Session } from '../types'
import { finishedSessions } from '../lib/progress'

const DAY = 86_400_000

/** Um período sem treinar entre dois treinos (ou entre o último treino e agora). */
export interface TrainingBreak {
  from: number
  to: number
  days: number
}

/** Afastamentos de pelo menos `minDays` dias, do mais antigo ao mais recente. */
export function trainingBreaks(sessions: Session[], now: number, minDays = 14): TrainingBreak[] {
  const ts = finishedSessions(sessions).map((s) => s.startedAt).sort((a, b) => a - b)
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
