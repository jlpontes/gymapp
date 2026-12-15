import type { Session } from '../types'
import { finishedSessions } from '../lib/progress'

/**
 * Descanso real entre séries do mesmo exercício (a partir do horário de cada série).
 * Considera só intervalos entre 20 s e 10 min, para ignorar pausas longas e toques acidentais.
 */
export function restStats(sessions: Session[], exerciseId: string, maxSessions = 6) {
  const gaps: number[] = []
  let planned = 0
  for (const s of finishedSessions(sessions).slice(0, 30)) {
    for (const b of s.blocks)
      for (const e of b.exercises) {
        if (e.exerciseId !== exerciseId || e.def.type === 'myo') continue
        planned = b.rest
        const times = e.sets.map((x) => x.doneAt).filter((t): t is number => !!t).sort((a, c) => a - c)
        for (let i = 1; i < times.length; i++) {
          const g = (times[i] - times[i - 1]) / 1000
          if (g >= 20 && g <= 600) gaps.push(g)
        }
      }
    if (gaps.length >= maxSessions * 3) break
  }
  if (gaps.length < 2) return null
  return { avg: Math.round(gaps.reduce((a, g) => a + g, 0) / gaps.length), planned, samples: gaps.length }
}
