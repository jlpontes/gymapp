import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { produce } from 'immer'
import type { AppState, SetRef, TimerState } from './types'
import { addSnapshot, loadAll, persistDiff, writeAll, type LoadResult } from './db/repo'
import { requestPersistence } from './lib/storage'
import { openShortcut } from './lib/device'
import { RecoveryScreen } from './screens/Recovery'

interface Store {
  state: AppState
  update: (fn: (draft: AppState) => void) => void
  /** Substitui tudo (importar/restaurar). Faz uma cópia interna antes. */
  replaceAll: (next: AppState, reason: string) => Promise<void>
  /** Guarda uma cópia interna do estado atual. */
  checkpoint: (reason: string) => Promise<void>
  startTimer: (seconds: number, label: string, kind: TimerState['kind'], pending?: SetRef) => void
  saveError: string | null
  retrySave: () => void
}

const Ctx = createContext<Store | null>(null)

export function StoreProvider({ children }: { children: ReactNode }) {
  const [load, setLoad] = useState<LoadResult | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)

  useEffect(() => {
    loadAll()
      .then((r) => {
        setLoad(r)
        if (r.ok) void requestPersistence()
      })
      .catch((e) => setFatal((e as Error).message))
  }, [])

  if (fatal) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div className="space-y-3">
          <p className="text-lg font-bold">Não foi possível abrir o armazenamento do app.</p>
          <p className="text-sm text-neutral-400">{fatal}</p>
          <p className="text-sm text-neutral-400">Nada foi apagado. Feche o app e abra de novo.</p>
        </div>
      </div>
    )
  }
  if (!load) return <div className="min-h-dvh" />
  if (!load.ok) return <RecoveryScreen error={load.error} quarantineId={load.quarantineId} onRecovered={(state) => setLoad({ ok: true, state, migrated: false })} />
  return <LoadedStore initial={load.state}>{children}</LoadedStore>
}

function LoadedStore({ initial, children }: { initial: AppState; children: ReactNode }) {
  const [state, setState] = useState<AppState>(initial)
  const [saveError, setSaveError] = useState<string | null>(null)
  const saved = useRef(initial)
  const queue = useRef<Promise<void>>(Promise.resolve())
  const latest = useRef(initial)
  useEffect(() => {
    latest.current = state
  }, [state])

  const flush = useCallback(() => {
    queue.current = queue.current.then(async () => {
      const next = latest.current
      try {
        await persistDiff(saved.current, next)
        saved.current = next
        setSaveError(null)
      } catch (e) {
        setSaveError((e as Error).message || 'erro desconhecido')
      }
    })
  }, [])

  useEffect(() => {
    if (state !== saved.current) flush()
  }, [state, flush])

  const update = useCallback((fn: (draft: AppState) => void) => {
    setState((prev) => produce(prev, fn))
  }, [])

  const checkpoint = useCallback(async (reason: string) => {
    try {
      await addSnapshot(latest.current, reason)
    } catch {
      /* cópia interna é um extra: não bloqueia o uso */
    }
  }, [])

  const replaceAll = useCallback(
    async (next: AppState, reason: string) => {
      await queue.current
      await addSnapshot(latest.current, reason)
      await writeAll(next)
      saved.current = next
      setState(next)
    },
    [],
  )

  const startTimer = useCallback(
    (seconds: number, label: string, kind: TimerState['kind'], pending?: SetRef) => {
      if (seconds <= 0) return
      update((d) => {
        d.timer = { endAt: Date.now() + seconds * 1000, total: seconds, label, kind, pending }
      })
      const s = latest.current.settings
      if (kind === 'rest' && s.shortcutEnabled && s.autoShortcut && seconds >= s.shortcutMinRest) {
        openShortcut(s.shortcutName, seconds)
      }
    },
    [update],
  )

  return (
    <Ctx.Provider value={{ state, update, replaceAll, checkpoint, startTimer, saveError, retrySave: flush }}>
      {children}
    </Ctx.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider ausente')
  return s
}
