import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { AppState, SetRef, TimerState } from './types'
import { loadState, saveState } from './lib/storage'
import { openShortcut } from './lib/device'

interface Store {
  state: AppState
  update: (fn: (draft: AppState) => void) => void
  replace: (next: AppState) => void
  startTimer: (seconds: number, label: string, kind: TimerState['kind'], pending?: SetRef) => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(loadState)

  useEffect(() => saveState(state), [state])

  const update = useCallback((fn: (draft: AppState) => void) => {
    setState((prev) => {
      const draft = structuredClone(prev)
      fn(draft)
      return draft
    })
  }, [])

  const startTimer = useCallback(
    (seconds: number, label: string, kind: TimerState['kind'], pending?: SetRef) => {
      if (seconds <= 0) return
      update((d) => {
        d.timer = { endAt: Date.now() + seconds * 1000, total: seconds, label, kind, pending }
      })
      const s = state.settings
      if (kind === 'rest' && s.shortcutEnabled && s.autoShortcut && seconds >= s.shortcutMinRest) {
        openShortcut(s.shortcutName, seconds)
      }
    },
    [update, state.settings],
  )

  return <Ctx.Provider value={{ state, update, replace: setState, startTimer }}>{children}</Ctx.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider ausente')
  return s
}
