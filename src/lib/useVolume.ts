import { useCallback, useMemo } from 'react'
import { useStore } from '../store'
import { sessionVolume } from './progress'
import type { Session } from '../types'

/** Volume da sessão usando "carga de um lado só" da biblioteca. */
export function useVolume() {
  const { state } = useStore()
  const perSide = useMemo(() => new Map(state.library.map((e) => [e.id, e.perSide])), [state.library])
  return useCallback(
    (s: Session) => sessionVolume(s, (id) => perSide.get(id) ?? s.blocks.some((b) => b.exercises.some((e) => e.exerciseId === id && e.def.equipment === 'dumbbell'))),
    [perSide],
  )
}
