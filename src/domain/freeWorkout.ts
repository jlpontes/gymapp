import type { BlockLog, Exercise, ExerciseLog, LibraryExercise, Session, SetLog, Workout } from '../types'
import { blankExercise, DEFAULT_INCREMENT } from '../data/seed'
import { finishedSessions, FREE_WORKOUT_ID, FREE_WORKOUT_NAME } from '../lib/progress'
import { exerciseProfile } from './library'
import { buildLog } from './session'
import type { SuggestContext } from './suggest'

/**
 * Treino fora da ficha (pedido do dono em 24/12/2026): treino livre, exercício acrescentado na hora e treino
 * que já passou. Tudo é uma `Session` comum, com blocos marcados `extra`: conta para histórico, volume, recordes,
 * meta da semana e pausas, mas não mexe na ordem das fichas nem na carga da ficha (`findPrevLog`).
 */

/** Ficha vazia do treino livre: os exercícios entram um a um, na hora. */
export const freeWorkout = (): Workout => ({ id: FREE_WORKOUT_ID, name: FREE_WORKOUT_NAME, blocks: [] })

export const MAX_SETS = 10
const WARMUP_REST = 60

/**
 * Prescrição de um exercício fora da ficha: séries normais (nada de Cluster ou Myo sem você montar).
 * Faixa de reps: a da ficha, se lá ele é tradicional; senão a da última vez fora dela; senão 8–12.
 */
export function extraDef(lib: LibraryExercise, workouts: Workout[], sessions: Session[]): Exercise {
  const inRoutine = workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises)).find((e) => e.id === lib.id)
  const lastExtra = finishedSessions(sessions)
    .flatMap((s) => s.blocks.filter((b) => b.extra && !b.warmup).flatMap((b) => b.exercises))
    .find((e) => e.exerciseId === lib.id)?.def
  const range = [inRoutine, lastExtra].find((d) => d?.type === 'traditional')
  const known = inRoutine ?? lastExtra
  const iso = known?.type === 'isometric'
  return blankExercise({
    id: lib.id,
    name: lib.name,
    equipment: lib.equipment,
    type: iso ? 'isometric' : 'traditional',
    increment: known?.equipment === lib.equipment ? known.increment : DEFAULT_INCREMENT[lib.equipment],
    note: known?.note ?? '',
    sets: iso ? known.sets : 3,
    duration: known?.duration ?? 40,
    repMin: range?.repMin ?? 8,
    repMax: range?.repMax ?? 12,
  })
}

const restFor = (lib: LibraryExercise) => (exerciseProfile(lib).compound ? 120 : 90)

/** Bloco(s) de um exercício acrescentado: com `warmup`, uma série leve num bloco de aquecimento antes. */
export function extraBlocks(lib: LibraryExercise, opts: { sets: number; warmup: boolean }, workouts: Workout[], ctx: SuggestContext): BlockLog[] {
  // o exercício recém-criado pode ainda não estar no estado: entra na conta da carga inicial mesmo assim
  const full: SuggestContext = { ...ctx, library: [...ctx.library.filter((x) => x.id !== lib.id), lib] }
  const def = { ...extraDef(lib, workouts, ctx.sessions), sets: Math.min(MAX_SETS, Math.max(1, Math.round(opts.sets))) }
  const work: BlockLog = { blockId: crypto.randomUUID(), rest: restFor(lib), extra: true, exercises: [buildLog(def, full)] }
  return opts.warmup && def.type === 'traditional' ? [warmupBlock(def, [{ load: null, reps: null, done: false }]), work] : [work]
}

/** Aquecimento: carga em branco de propósito (a da última vez é a das séries valendo) e sem sugestão. */
function warmupBlock(def: Exercise, sets: SetLog[]): BlockLog {
  const d = structuredClone({ ...def, sets: sets.length })
  return { blockId: crypto.randomUUID(), rest: WARMUP_REST, warmup: true, extra: true, exercises: [{ exerciseId: def.id, def: d, sets, rir: null }] }
}

/** Mais uma série (repete a carga da última). O RIR é da última série: volta a ficar em branco. Altera `log`. */
export function addSet(log: ExerciseLog): void {
  if (log.def.type !== 'traditional' || log.sets.length >= MAX_SETS) return
  log.sets.push({ load: log.sets.at(-1)?.load ?? null, reps: null, done: false })
  log.def.sets = log.sets.length
  log.rir = null
}

/** Tira a última série, se ela ainda não foi feita (a primeira nunca sai). Altera `log`. */
export function removeSet(log: ExerciseLog): void {
  if (!canRemoveSet(log)) return
  log.sets.pop()
  log.def.sets = log.sets.length
}

export const canRemoveSet = (log: ExerciseLog) => log.def.type === 'traditional' && log.sets.length > 1 && !log.sets.at(-1)!.done
export const canAddSet = (log: ExerciseLog) => log.def.type === 'traditional' && log.sets.length < MAX_SETS

// ── Treino que já passou ──────────────────────────────────────────────────────────────────

export interface PastSet {
  load: number | null
  reps: number | null
  warmup?: boolean
  /** Isometria não tem reps: marcada como feita */
  done?: boolean
}

export interface PastExercise {
  lib: LibraryExercise
  sets: PastSet[]
  rir: number | null
}

export interface PastDraft {
  /** 00:00 do dia do treino, hora local */
  day: number
  minutes: number | null
  note: string
  exercises: PastExercise[]
}

export const newPastDraft = (day: number): PastDraft => ({ day, minutes: 60, note: '', exercises: [] })

/** A série conta quando tem reps (na isometria, quando está marcada). */
export const pastSetDone = (s: PastSet) => !!s.done || (s.reps ?? 0) > 0
export const pastSetCount = (d: PastDraft) => d.exercises.reduce((n, e) => n + e.sets.filter(pastSetDone).length, 0)

/** Monta o treino finalizado. null se nenhuma série tem reps. O horário é meio-dia (ou agora há pouco, se foi hoje). */
export function pastSession(draft: PastDraft, workouts: Workout[], sessions: Session[], now: number): Session | null {
  const ms = Math.min(600, Math.max(1, Math.round(draft.minutes ?? 60))) * 60_000
  const noon = new Date(draft.day)
  noon.setHours(12, 0, 0, 0)
  const startedAt = Math.min(noon.getTime(), now - ms)
  const blocks = draft.exercises.flatMap((e): BlockLog[] => {
    const def = extraDef(e.lib, workouts, sessions)
    const done = e.sets.filter(pastSetDone)
    const log = (s: PastSet): SetLog => ({ load: s.load, reps: def.type === 'isometric' ? null : s.reps, done: true })
    const warm = done.filter((s) => s.warmup).map(log)
    const work = done.filter((s) => !s.warmup).map(log)
    const out: BlockLog[] = []
    if (warm.length) out.push(warmupBlock(def, warm))
    if (work.length)
      out.push({
        blockId: crypto.randomUUID(), rest: restFor(e.lib), extra: true,
        exercises: [{ exerciseId: def.id, def: { ...def, sets: work.length }, sets: work, rir: def.type === 'isometric' ? null : e.rir }],
      })
    return out
  })
  if (!blocks.length) return null
  const note = draft.note.trim()
  return {
    id: crypto.randomUUID(), workoutId: FREE_WORKOUT_ID, workoutName: FREE_WORKOUT_NAME,
    startedAt, finishedAt: startedAt + ms, ...(note ? { note } : {}), blocks,
  }
}
