import type { AppState, Block, Exercise, LibraryExercise, RoutineVersion, Session, Workout } from '../types'
import { finishedSessions, lastRoutineSession, nextWorkout } from '../lib/progress'
import { dayStart } from './dates'
import { breakDiscount } from './retorno'

/** Nome da versão atual das fichas (dados antigos não têm nome: "Ficha 1"). */
export function currentRoutineName(meta: AppState['meta']): string {
  return meta.routineName ?? 'Ficha 1'
}

/** Início da versão atual: o registrado ou, em dados antigos, o primeiro treino finalizado. */
export function currentRoutineStart(state: Pick<AppState, 'meta' | 'sessions'>, now: number): number {
  return state.meta.routineStartedAt ?? finishedSessions(state.sessions).at(-1)?.startedAt ?? now
}

/**
 * Cópia das fichas atuais como uma versão encerrada em `now` (para ir para Rotina › Versões).
 * Recebe o estado normal (não o rascunho do immer) e não muda nada: quem chama guarda a versão.
 */
export function archiveCurrent(
  state: Pick<AppState, 'meta' | 'sessions' | 'workouts'>,
  now: number,
  id: string = crypto.randomUUID(),
): RoutineVersion {
  return {
    id,
    name: currentRoutineName(state.meta),
    startedAt: currentRoutineStart(state, now),
    endedAt: now,
    workouts: structuredClone(state.workouts),
  }
}

/** As duas listas de fichas são iguais (mesmos treinos, exercícios e prescrições)? */
export function sameWorkouts(a: Workout[], b: Workout[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b)
}

// ── Modelos e rotinas (0.5): reaproveitar as próprias fichas ───────────────────────────
// Modelo = uma ficha sua (atual ou de uma versão antiga). Copiar mantém o id de cada exercício:
// o histórico, os recordes e as sugestões de carga seguem o exercício, não a ficha.

type MakeId = () => string
const uuid: MakeId = () => crypto.randomUUID()

const normName = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Dois nomes iguais para quem lê (ignora maiúsculas, acentos e espaços a mais). */
export function sameName(a: string, b: string): boolean {
  return normName(a) === normName(b)
}

/** Outra ficha com o mesmo nome (para avisar ao criar ou renomear). Nome vazio não conta. */
export function findSameName<T extends { id: string; name: string }>(items: T[], name: string, exceptId?: string): T | undefined {
  if (!normName(name)) return undefined
  return items.find((w) => w.id !== exceptId && sameName(w.name, name))
}

/** Primeiro nome livre da sequência `candidate(1)`, `candidate(2)`… */
function freeName(taken: { name: string }[], candidate: (n: number) => string): string {
  for (let n = 1; ; n++) {
    const name = candidate(n)
    if (!taken.some((w) => sameName(w.name, name))) return name
  }
}

/** Nome de uma ficha nova: "Treino D" depois de A, B e C (pulando nomes já usados). */
export function newWorkoutName(workouts: Workout[]): string {
  return freeName(workouts, (n) => {
    const i = workouts.length + n - 1
    return i < 26 ? `Treino ${String.fromCharCode(65 + i)}` : `Treino ${i + 1}`
  })
}

/** Nome e equipamento atuais da biblioteca (uma versão antiga pode guardar um nome que você já trocou). */
function withLibrary(ex: Exercise, library: LibraryExercise[]): Exercise {
  const l = library.find((x) => x.id === ex.id)
  return l ? { ...ex, name: l.name, equipment: l.equipment } : ex
}

/** Cópia de um bloco (exercícios com séries, método e nota; descanso; aquecimento) com id novo. */
export function copyBlock(block: Block, library: LibraryExercise[] = [], makeId: MakeId = uuid): Block {
  const c = structuredClone(block)
  c.id = makeId()
  c.exercises = c.exercises.map((e) => withLibrary(e, library))
  return c
}

function cloneWorkout(w: Workout, name: string, library: LibraryExercise[], makeId: MakeId): Workout {
  return { id: makeId(), name, blocks: w.blocks.map((b) => copyBlock(b, library, makeId)) }
}

/** "Duplicar este treino": mesma ficha com ids novos e nome "(cópia)". Recebe o estado normal, não o rascunho. */
export function duplicateWorkout(w: Workout, workouts: Workout[], makeId: MakeId = uuid): Workout {
  const name = freeName(workouts, (n) => `${w.name} (cópia${n > 1 ? ` ${n}` : ''})`)
  return cloneWorkout(w, name, [], makeId)
}

/** Um treino de uma versão antiga trazido para as fichas atuais: "Treino A (Ficha 1)". */
export function workoutFromVersion(
  w: Workout,
  version: Pick<RoutineVersion, 'name'>,
  workouts: Workout[],
  library: LibraryExercise[],
  makeId: MakeId = uuid,
): Workout {
  const base = `${w.name} (${version.name})`
  return cloneWorkout(w, freeName(workouts, (n) => (n > 1 ? `${base} ${n}` : base)), library, makeId)
}

export type CopyCheck = { ok: true } | { ok: false; reason: 'duplicate'; names: string[] }

/**
 * Dá para copiar o bloco para esta ficha? Não, se ela já tem algum dos exercícios: o mesmo exercício duas
 * vezes no mesmo treino confundiria a "última vez" e a lista do treino.
 */
export function copyCheck(block: Block, target: Workout): CopyCheck {
  const inTarget = new Set(exerciseIds(target.blocks))
  const names = block.exercises.filter((e) => inTarget.has(e.id)).map((e) => e.name)
  return names.length ? { ok: false, reason: 'duplicate', names } : { ok: true }
}

/** Ids dos exercícios dos blocos, sem repetir (ex.: para desarquivar o que voltou para a ficha). */
export function exerciseIds(blocks: Block[]): string[] {
  return [...new Set(blocks.flatMap((b) => b.exercises.map((e) => e.id)))]
}

// ── Ficha como texto (compartilhar) ────────────────────────────────────────────────────

function methodText(e: Exercise): string {
  const reps = e.repMin === e.repMax ? `${e.repMax}` : `${e.repMin}-${e.repMax}`
  switch (e.type) {
    case 'traditional':
      return `${e.sets}× ${reps}`
    case 'cluster':
      return `Cluster ${e.sets}× (${e.miniBlocks.join('+')}), micropausa ${e.microRest} s`
    case 'myo':
      return `Myo-Reps ${reps} + ${e.miniSets}×${e.miniReps}, pausa ${e.microRest} s`
    case 'isometric':
      return `Isometria ${e.sets}× ${e.duration} s`
  }
}

const exerciseLine = (e: Exercise) => `${e.name}: ${methodText(e)}${e.note.trim() ? ` (${e.note.trim()})` : ''}`

/** A ficha em texto simples, para mandar a alguém (sem cargas: só a prescrição). */
export function workoutText(w: Workout): string {
  const lines = [w.name]
  if (!w.blocks.length) lines.push('(sem exercícios)')
  w.blocks.forEach((b, i) => {
    const rest = b.rest > 0 ? `. Descanso ${b.rest} s` : ''
    const warm = b.warmup ? ' (aquecimento)' : ''
    if (b.exercises.length > 1) {
      lines.push(`${i + 1}. Supersérie${warm}${rest}`)
      b.exercises.forEach((e, ei) => lines.push(`   A${ei + 1} ${exerciseLine(e)}`))
    } else {
      const [e] = b.exercises
      lines.push(`${i + 1}. ${e.name}${warm}: ${methodText(e)}${e.note.trim() ? ` (${e.note.trim()})` : ''}${rest}`)
    }
  })
  return lines.join('\n')
}

// ── "Por que este treino hoje" ─────────────────────────────────────────────────────────

/** Uma frase dizendo por que o app propõe a ficha do dia (mesma regra de `nextWorkout`). null sem fichas. */
export function nextWorkoutReason(workouts: Workout[], sessions: Session[], now: number): string | null {
  if (!nextWorkout(workouts, sessions)) return null
  const latest = finishedSessions(sessions)[0]
  if (!latest) return 'Nenhum treino feito ainda: começa pela primeira ficha da lista.'
  const last = lastRoutineSession(sessions)
  if (!last) return 'Só treinos livres até agora: começa pela primeira ficha da lista.'
  const days = Math.max(0, Math.round((dayStart(now) - dayStart(last.startedAt)) / 86_400_000))
  const when = days === 0 ? 'hoje' : days === 1 ? 'ontem' : `há ${days} dias`
  const idx = workouts.findIndex((w) => w.id === last.workoutId)
  const name = idx === -1 ? last.workoutName : workouts[idx].name
  const order =
    workouts.length === 1 && idx === 0 ? `É a sua única ficha. O último treino foi ${when}.`
    : idx === -1 ? `O último foi ${name} (${when}), que não está mais nas fichas; começa pela primeira da lista.`
    : idx === workouts.length - 1 ? `O último foi ${name} (${when}), o fim da lista; a ordem recomeça pela primeira ficha.`
    : `O último foi ${name} (${when}); este é o seguinte na ordem das fichas.`
  const main = latest === last ? order : `${order} O treino livre não muda a ordem.`
  const off = Math.floor((now - latest.startedAt) / 86_400_000)
  if (breakDiscount(off) > 0) return `${main} A pausa não muda a ordem; as cargas sugeridas vêm mais leves (veja o aviso da volta).`
  if (off >= 7) return `${main} A pausa não muda a ordem.`
  return main
}
