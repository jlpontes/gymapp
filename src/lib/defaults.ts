import type { AppState, Settings } from '../types'
import { SCHEMA_VERSION } from '../types'
import { seedWorkouts } from '../data/seed'

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  shortcutEnabled: false,
  shortcutName: 'GymTimer',
  shortcutMinRest: 90,
  autoShortcut: false,
}

export function initialState(): AppState {
  return {
    version: SCHEMA_VERSION,
    workouts: seedWorkouts(),
    sessions: [],
    active: null,
    timer: null,
    settings: DEFAULT_SETTINGS,
    meta: {},
  }
}
