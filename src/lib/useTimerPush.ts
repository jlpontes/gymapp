import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import type { Settings, TimerState } from '../types'
import { useCoachConfig } from './useCoachConfig'
import {
  CANCEL_BEFORE_END_MS,
  createTimerPushSync,
  parseTimerPushConfig,
  pushSupported,
  refreshSubscription,
  TIMER_PUSH_EVENT,
  TIMER_PUSH_KEY,
  type TimerPushConfig,
} from './timerPush'

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === TIMER_PUSH_KEY) onChange()
  }
  window.addEventListener(TIMER_PUSH_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(TIMER_PUSH_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

function snapshot(): string | null {
  try {
    return localStorage.getItem(TIMER_PUSH_KEY)
  } catch {
    return null
  }
}

/** "Aviso com o app fechado" deste aparelho (null = desligado). Atualiza ao ligar/desligar em Ajustes. */
export function useTimerPushConfig(): TimerPushConfig | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  return useMemo(() => parseTimerPushConfig(raw), [raw])
}

/** Registro do service worker sem esperar (no Safari aberto como site pode não haver). */
const currentRegistration = () => navigator.serviceWorker.getRegistration().then((r) => r ?? null)

/** Tira da Central de Notificações um "Descanso acabou" que ficou para trás (você já voltou ao app). */
function closeTimerNotices() {
  if (!pushSupported()) return
  void currentRegistration()
    .then((reg) => reg?.getNotifications({ tag: 'gymapp-timer' }))
    .then((list) => list?.forEach((n) => n.close()))
    .catch(() => {})
}

type ShortcutSettings = Pick<Settings, 'shortcutEnabled' | 'autoShortcut' | 'shortcutMinRest'>

/**
 * Liga o timer ao aviso do servidor: agenda, reagenda e cancela conforme `pushPlan` (src/lib/timerPush.ts).
 * Montado uma vez (App.tsx). Tudo "dispara e esquece": o treino nunca espera a rede e nenhum erro aparece no treino.
 */
export function useTimerPush(timer: TimerState | null, settings: ShortcutSettings) {
  const coach = useCoachConfig()
  const config = useTimerPushConfig()
  const sync = useRef<ReturnType<typeof createTimerPushSync> | null>(null)
  const latest = useRef({ timer, coach, config, settings })

  const run = useCallback((visible: boolean = document.visibilityState === 'visible') => {
    sync.current ??= createTimerPushSync()
    const { timer: t, coach: c, config: cfg, settings: s } = latest.current
    // O atalho GymTimer abre sozinho neste descanso (store.startTimer): o Timer do relógio já avisa
    const shortcutAuto = !!t && t.kind === 'rest' && s.shortcutEnabled && s.autoShortcut && t.total >= s.shortcutMinRest
    sync.current.sync({ now: Date.now(), timer: t, visible, shortcutAuto, coach: c, config: cfg })
  }, [])

  const { shortcutEnabled, autoShortcut, shortcutMinRest } = settings
  useEffect(() => {
    latest.current = { timer, coach, config, settings: { shortcutEnabled, autoShortcut, shortcutMinRest } }
    run()
    if (!timer || !coach || !config) return
    // App na tela: acorda 5 s antes do fim para cancelar o aviso (o bipe do app toca)
    const wait = timer.endAt - CANCEL_BEFORE_END_MS - Date.now()
    if (wait < 0) return
    const id = setTimeout(() => run(), wait + 50)
    return () => clearTimeout(id)
  }, [timer, coach, config, shortcutEnabled, autoShortcut, shortcutMinRest, run])

  useEffect(() => {
    const onVis = () => {
      const visible = document.visibilityState === 'visible'
      run(visible)
      if (visible) closeTimerNotices()
    }
    // pagehide: o iPhone pode congelar o app sem passar por visibilitychange
    const onHide = () => run(false)
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', onHide)
    }
  }, [run])

  // Ao abrir: a Apple pode ter trocado a inscrição, ou você desligou as notificações no iPhone
  const on = !!config
  useEffect(() => {
    if (on && pushSupported()) void refreshSubscription({ registration: currentRegistration }, Date.now())
  }, [on])
}
