import { useMemo, useSyncExternalStore } from 'react'
import { COACH_CONFIG_EVENT, COACH_CONFIG_KEY, parseCoachConfig, type CoachConfig } from './coach'

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === COACH_CONFIG_KEY) onChange()
  }
  window.addEventListener(COACH_CONFIG_EVENT, onChange)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(COACH_CONFIG_EVENT, onChange)
    window.removeEventListener('storage', onStorage)
  }
}

function snapshot(): string | null {
  try {
    return localStorage.getItem(COACH_CONFIG_KEY)
  } catch {
    return null
  }
}

/** Configuração do Coach (IA) deste aparelho; null se não estiver configurado. Atualiza ao salvar em Ajustes. */
export function useCoachConfig(): CoachConfig | null {
  const raw = useSyncExternalStore(subscribe, snapshot, () => null)
  return useMemo(() => parseCoachConfig(raw), [raw])
}
