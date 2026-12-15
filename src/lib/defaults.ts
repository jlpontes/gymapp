import type { AppState, Settings } from '../types'
import { SCHEMA_VERSION } from '../types'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from '../domain/library'

export const DEFAULT_SETTINGS: Settings = {
  sound: true,
  shortcutEnabled: false,
  shortcutName: 'GymTimer',
  shortcutMinRest: 90,
  autoShortcut: false,
  weeklyGoal: 3,
}

export function initialState(): AppState {
  const workouts = seedWorkouts()
  return {
    version: SCHEMA_VERSION,
    workouts,
    sessions: [],
    active: null,
    timer: null,
    settings: DEFAULT_SETTINGS,
    meta: { routineName: 'Ficha 1', routineStartedAt: Date.now() },
    library: buildLibrary(workouts, []),
    body: [],
    events: [],
    routines: [],
  }
}
