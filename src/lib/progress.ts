import type { BlockLog, Exercise, ExerciseLog, Session, SetLog, Workout } from '../types'

/** Reps efetivas de uma série (no Cluster, soma dos miniblocos marcados). */
export function setReps(set: SetLog, def: Exercise): number {
  if (def.type === 'cluster') {
    return (set.blocks ?? []).reduce((acc, done, i) => acc + (done ? (set.blockReps?.[i] ?? def.miniBlocks[i] ?? 0) : 0), 0)
  }
  return set.reps ?? 0
}

export function emptySets(def: Exercise): SetLog[] {
  switch (def.type) {
    case 'cluster':
      return Array.from({ length: def.sets }, () => ({ load: null, reps: null, done: false, blocks: def.miniBlocks.map(() => false) }))
    case 'myo':
      return Array.from({ length: def.miniSets + 1 }, () => ({ load: null, reps: null, done: false }))
    default:
      return Array.from({ length: def.sets }, () => ({ load: null, reps: null, done: false }))
  }
}

/** A meta de progressão foi batida neste registro? */
export function metGoal(log: ExerciseLog): boolean {
  const { def, sets } = log
  switch (def.type) {
    case 'traditional':
      return sets.length > 0 && sets.every((s) => s.done && (s.reps ?? 0) >= def.repMax)
    case 'cluster':
      return (
        sets.length > 0 &&
        sets.every(
          (s) => s.done && (s.blocks ?? []).every(Boolean) && def.miniBlocks.every((r, i) => (s.blockReps?.[i] ?? r) >= r),
        ) &&
        (log.rir ?? -1) >= def.minRir
      )
    case 'myo': {
      const [act, ...minis] = sets
      return (
        !!act?.done &&
        (act.reps ?? 0) >= def.repMax &&
        minis.length >= def.miniSets &&
        minis.slice(0, def.miniSets).every((m) => m.done && (m.reps ?? 0) >= def.miniReps)
      )
    }
    case 'isometric':
      return false
  }
}

export function finishedSessions(sessions: Session[]): Session[] {
  return sessions.filter((s) => s.finishedAt).sort((a, b) => b.startedAt - a.startedAt)
}

/** Treino livre (fora das fichas): `Session.workoutId` fixo, para não mexer na ordem A → B → C. */
export const FREE_WORKOUT_ID = 'livre'
export const FREE_WORKOUT_NAME = 'Treino livre'

/**
 * Aquecimento feito com o MESMO exercício das séries de trabalho do treino (treino livre: 1 leve + 3 valendo).
 * Não é um treino a mais do exercício: fica fora da "última vez", dos sinais e da volta de pausa.
 * Aquecimento fora da ficha (`extra`) nunca conta, mesmo que as séries valendo não tenham sido feitas.
 */
export function sideWarmup(s: Session, b: BlockLog, exerciseId: string): boolean {
  return !!b.warmup && (!!b.extra || s.blocks.some((x) => !x.warmup && x.exercises.some((e) => e.exerciseId === exerciseId && e.sets.some((y) => y.done))))
}

/**
 * A última vez do exercício, base das cargas: a última na ficha; se ele nunca foi feito numa ficha, a última
 * fora dela (`BlockLog.extra`). Assim um treino livre leve, ou em outra academia, não muda a carga da ficha.
 */
export function findPrevLog(sessions: Session[], exerciseId: string, excludeId?: string): ExerciseLog | null {
  let outside: ExerciseLog | null = null
  for (const s of finishedSessions(sessions)) {
    if (s.id === excludeId) continue
    for (const b of s.blocks) {
      const log = b.exercises.find((e) => e.exerciseId === exerciseId)
      if (!log || !log.sets.some((x) => x.done) || sideWarmup(s, b, exerciseId)) continue
      if (!b.extra) return log
      outside ??= log
    }
  }
  return outside
}

/** Reps previstas para uma série: as da última vez, se existirem. */
export function predictedReps(prev: ExerciseLog | null, si: number): number | null {
  const s = prev?.sets[si]
  return s?.done && s.reps != null ? s.reps : null
}

/**
 * Volume (kg × reps). Exercícios com carga por lado (ex: halteres) contam em dobro,
 * para comparar com barra e máquina de forma justa.
 */
export function sessionVolume(s: Session, perSide?: (exerciseId: string) => boolean): number {
  let v = 0
  for (const b of s.blocks)
    for (const e of b.exercises) {
      if (e.def.type === 'isometric') continue
      const mult = (perSide ? perSide(e.exerciseId) : e.def.equipment === 'dumbbell') ? 2 : 1
      for (const set of e.sets) if ((set.done || e.def.type === 'cluster') && set.load) v += set.load * setReps(set, e.def) * mult
    }
  return Math.round(v)
}

/** 1RM estimado (Epley). */
export const e1rm = (load: number, reps: number) => (reps <= 1 ? load : load * (1 + reps / 30))

export interface EvolutionPoint {
  ts: number
  maxLoad: number
  e1rm: number
  best: string
}

export function exerciseHistory(sessions: Session[], exerciseId: string): EvolutionPoint[] {
  const pts: EvolutionPoint[] = []
  for (const s of [...finishedSessions(sessions)].reverse()) {
    for (const b of s.blocks)
      for (const e of b.exercises) {
        if (e.exerciseId !== exerciseId || e.def.type === 'isometric') continue
        // Myo-Reps: só a série de ativação conta para o 1RM
        const sets = (e.def.type === 'myo' ? e.sets.slice(0, 1) : e.sets).filter((x) => x.done && x.load)
        if (!sets.length) continue
        let maxLoad = 0
        let best = 0
        let bestLabel = ''
        for (const set of sets) {
          const reps = setReps(set, e.def)
          maxLoad = Math.max(maxLoad, set.load!)
          const est = e1rm(set.load!, reps)
          if (est > best) {
            best = est
            bestLabel = `${set.load} kg × ${reps}`
          }
        }
        pts.push({ ts: s.startedAt, maxLoad, e1rm: Math.round(best * 10) / 10, best: bestLabel })
      }
  }
  return pts
}

/** Último treino de ficha (o treino livre não conta para a ordem das fichas). */
export function lastRoutineSession(sessions: Session[]): Session | undefined {
  return finishedSessions(sessions).find((s) => s.workoutId !== FREE_WORKOUT_ID)
}

export function nextWorkout(workouts: Workout[], sessions: Session[]): Workout | undefined {
  const last = lastRoutineSession(sessions)
  if (!last) return workouts[0]
  const idx = workouts.findIndex((w) => w.id === last.workoutId)
  return idx === -1 ? workouts[0] : workouts[(idx + 1) % workouts.length]
}

export function isLogComplete(log: ExerciseLog): boolean {
  if (log.def.type === 'myo') return log.myoEnded || log.sets.every((s) => s.done)
  return log.sets.every((s) => s.done)
}

/** Progresso de um bloco: séries concluídas / total. */
export function blockProgress(exercises: ExerciseLog[]): { done: number; total: number } {
  let done = 0
  let total = 0
  for (const e of exercises) {
    if (e.def.type === 'myo' && e.myoEnded) {
      const n = e.sets.filter((s) => s.done).length
      done += n
      total += n
      continue
    }
    total += e.sets.length
    done += e.sets.filter((s) => s.done).length
  }
  return { done, total }
}
