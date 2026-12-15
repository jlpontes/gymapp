import type { AppState, Settings } from '../types'
import { seedWorkouts } from '../data/seed'

const KEY = 'gymapp:v1'

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  shortcutEnabled: false,
  shortcutName: 'GymTimer',
  shortcutMinRest: 90,
  autoShortcut: false,
}

export function initialState(): AppState {
  return { version: 1, workouts: seedWorkouts(), sessions: [], active: null, timer: null, settings: DEFAULT_SETTINGS }
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return initialState()
    return normalize(JSON.parse(raw))
  } catch {
    return initialState()
  }
}

export function saveState(state: AppState) {
  localStorage.setItem(KEY, JSON.stringify(state))
}

/** Valida e completa um estado vindo do disco ou de um backup. */
export function normalize(data: unknown): AppState {
  if (!data || typeof data !== 'object') throw new Error('Arquivo inválido')
  const d = data as Partial<AppState>
  if (!Array.isArray(d.workouts) || !Array.isArray(d.sessions)) throw new Error('Backup sem treinos ou histórico')
  return {
    version: 1,
    workouts: d.workouts,
    sessions: d.sessions,
    active: d.active ?? null,
    timer: d.timer ?? null,
    settings: { ...DEFAULT_SETTINGS, ...(d.settings ?? {}) },
  }
}

export async function exportBackup(state: AppState) {
  const date = new Date().toISOString().slice(0, 10)
  const name = `gymapp-backup-${date}.json`
  const json = JSON.stringify({ ...state, timer: null, exportedAt: new Date().toISOString() }, null, 2)
  const file = new File([json], name, { type: 'application/json' })
  // No iPhone, a folha de compartilhamento permite "Salvar em Arquivos" (iCloud Drive)
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

export async function readBackup(file: File): Promise<AppState> {
  const text = await file.text()
  return normalize(JSON.parse(text))
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
