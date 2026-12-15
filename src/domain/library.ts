import type { Exercise, LibraryExercise, Session, Workout } from '../types'
import { libraryEntry } from './muscles'

/** Garante uma entrada na biblioteca para cada exercício das fichas e do histórico. */
export function buildLibrary(workouts: Workout[], sessions: Session[], existing: LibraryExercise[] = []): LibraryExercise[] {
  const lib = new Map(existing.map((e) => [e.id, e]))
  const add = (ex: Exercise) => {
    if (!lib.has(ex.id)) lib.set(ex.id, libraryEntry(ex.id, ex.name, ex.equipment))
  }
  for (const w of workouts) for (const b of w.blocks) b.exercises.forEach(add)
  for (const s of sessions) for (const b of s.blocks) for (const e of b.exercises) if (e.def) add({ ...e.def, id: e.exerciseId })
  return [...lib.values()]
}

export function libraryMap(lib: LibraryExercise[]) {
  return new Map(lib.map((e) => [e.id, e]))
}

/**
 * Cria ou atualiza uma entrada da biblioteca (draft do immer) e propaga o nome e o
 * equipamento para as fichas. O histórico guarda o nome da época e não é alterado.
 */
export function upsertLibrary(d: { library: LibraryExercise[]; workouts: Workout[] }, entry: LibraryExercise) {
  const i = d.library.findIndex((e) => e.id === entry.id)
  if (i === -1) d.library.push(entry)
  else d.library[i] = { ...d.library[i], ...entry }
  for (const w of d.workouts)
    for (const b of w.blocks)
      for (const ex of b.exercises)
        if (ex.id === entry.id) {
          ex.name = entry.name
          ex.equipment = entry.equipment
        }
}

/** Fichas que usam o exercício. */
export function usedIn(workouts: Workout[], id: string): string[] {
  return workouts.filter((w) => w.blocks.some((b) => b.exercises.some((e) => e.id === id))).map((w) => w.name)
}
