import { createContext, useContext } from 'react'

export type Tab = 'today' | 'progress' | 'history' | 'routine' | 'settings'

export interface Nav {
  tab: Tab
  go: (t: Tab) => void
  openExercise: (id: string) => void
  openSession: (id: string) => void
}

export const NavCtx = createContext<Nav | null>(null)

export function useNav() {
  const n = useContext(NavCtx)
  if (!n) throw new Error('NavCtx ausente')
  return n
}
