import type { BlockLog, ExerciseLog, LibraryExercise, SetLog } from '../types'
import { DEFAULT_INCREMENT } from '../data/seed'
import { useStore } from '../store'
import { num } from '../lib/format'
import { predictedReps, setReps } from '../lib/progress'
import { buildLog } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { afterClusterBlock, afterMyo, afterSet, blockRest } from '../lib/flow'
import { unlockAudio } from '../lib/device'

export const repsFieldId = (bi: number, ei: number, si: number) => `reps-${bi}-${ei}-${si}`

export function prevText(prev: ExerciseLog | null, i: number): string {
  const s = prev?.sets[i]
  if (!prev || !s?.done) return ''
  if (prev.def.type === 'isometric') return `${prev.def.duration}s`
  return `${s.load != null ? num(s.load) : '–'}×${setReps(s, prev.def)}`
}

/** Todas as ações de registro de um exercício do treino ativo. */
export function useExerciseActions(bi: number, ei: number, block: BlockLog, log: ExerciseLog, prev: ExerciseLog | null) {
  const { state, update, startTimer } = useStore()
  const { def } = log

  const edit = (fn: (l: ExerciseLog) => void) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) fn(l)
    })
  const editSet = (si: number, patch: Partial<SetLog>) =>
    edit((l) => {
      Object.assign(l.sets[si], patch)
      if (patch.done === true) l.sets[si].doneAt = Date.now()
      if (patch.done === false) delete l.sets[si].doneAt
    })

  /** Peso da série 1 vira sugestão para as séries seguintes ainda não feitas. */
  const editLoad = (si: number, v: number | null) =>
    edit((l) => {
      const old = l.sets[si].load
      l.sets[si].load = v
      if (si !== 0) return
      for (const other of l.sets.slice(1)) {
        if (!other.done && (other.load == null || other.load === old)) other.load = v
      }
    })

  /** Sem reps digitadas e sem previsão: abre o campo em vez de inventar um número. */
  const needReps = (si: number) => {
    const el = document.getElementById(repsFieldId(bi, ei, si)) as HTMLInputElement | null
    el?.focus()
    el?.classList.add('ring-amber-400!', 'ring-2!')
    setTimeout(() => el?.classList.remove('ring-amber-400!', 'ring-2!'), 1200)
  }

  const toggleTraditional = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return editSet(si, { done: false })
    const reps = s.reps ?? predictedReps(prev, si)
    if (reps == null) return needReps(si)
    editSet(si, { done: true, reps })
    const t = afterSet(block, ei)
    if (t) startTimer(t.seconds, t.label, t.kind)
  }

  const tapMiniBlock = (si: number, mi: number) => {
    unlockAudio()
    const blocks = [...(log.sets[si].blocks ?? [])]
    if (blocks[mi] || log.sets[si].done) {
      const blockReps = [...(log.sets[si].blockReps ?? [])]
      for (let k = mi; k < blocks.length; k++) { blocks[k] = false; blockReps[k] = null }
      return editSet(si, { blocks, blockReps: blockReps.some((r) => r != null) ? blockReps : undefined, done: false })
    }
    for (let k = 0; k <= mi; k++) blocks[k] = true
    editSet(si, { blocks, done: blocks.every(Boolean) })
    const t = afterClusterBlock(block, log, mi)
    startTimer(t.seconds, t.label, t.kind)
  }

  /** Minibloco parcial (ex: 2+2+1): registra as reps feitas e encerra a série. */
  const partialMiniBlock = (si: number, mi: number, reps: number) => {
    unlockAudio()
    const target = def.miniBlocks[mi] ?? 0
    const blocks = [...(log.sets[si].blocks ?? [])]
    const blockReps = [...(log.sets[si].blockReps ?? def.miniBlocks.map(() => null))]
    for (let k = 0; k <= mi; k++) blocks[k] = true
    blockReps[mi] = reps === target ? null : reps
    const ended = reps < target || mi === def.miniBlocks.length - 1
    editSet(si, { blocks, blockReps: blockReps.some((r) => r != null) ? blockReps : undefined, ...(ended ? { done: true } : {}) })
    const t = afterClusterBlock(block, log, ended ? def.miniBlocks.length - 1 : mi)
    startTimer(t.seconds, t.label, t.kind)
  }

  const toggleMyo = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return edit((l) => { l.sets[si].done = false; l.myoEnded = false })
    // Ativação: reps reais ou as da última vez. Mini-séries: a meta (4) está visível no campo.
    const reps = s.reps ?? (si === 0 ? predictedReps(prev, 0) : def.miniReps)
    if (reps == null) return needReps(si)
    edit((l) => {
      l.sets[si].done = true
      l.sets[si].doneAt = Date.now()
      l.sets[si].reps = reps
      l.sets[si].load = l.sets[0].load
    })
    const t = afterMyo(block, log, si)
    startTimer(t.seconds, t.label, t.kind)
  }

  const endMyo = () => {
    edit((l) => { l.myoEnded = true })
    const t = blockRest(block)
    startTimer(t.seconds, t.label, t.kind)
  }

  const startIso = (si: number) => {
    unlockAudio()
    startTimer(def.duration, `${def.name} · série ${si + 1}`, 'work', { b: bi, e: ei, s: si })
  }

  const toggleIso = (si: number) => {
    const s = log.sets[si]
    editSet(si, { done: !s.done })
    if (!s.done) {
      const t = afterSet(block, ei)
      if (t) startTimer(t.seconds, t.label, t.kind)
    }
  }

  const saveNote = (note: string) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) l.def.note = note
      for (const w of d.workouts) for (const b of w.blocks) for (const ex of b.exercises) if (ex.id === def.id) ex.note = note
    })

  const setRir = (v: number) => edit((l) => { l.rir = l.rir === v ? null : v })

  /** Aplica a carga sugerida nas séries ainda não feitas. */
  const applySuggestion = () =>
    edit((l) => {
      const load = l.suggestion?.load ?? l.suggestUp
      if (load == null) return
      for (const s of l.sets) if (!s.done) s.load = load
      if (l.suggestion) l.suggestion.applied = true
      if (l.suggestion?.source === 'progress' || (!l.suggestion && l.suggestUp != null)) l.suggestApplied = true
    })

  /** Troca o exercício só neste treino (máquina ocupada, dor...). A ficha não muda. */
  const swap = (lib: LibraryExercise) => {
    // Monta fora do update: structuredClone não aceita os rascunhos do immer.
    const orig = log.substitutedFrom ?? { id: log.exerciseId, name: def.name }
    const sameEq = def.equipment === lib.equipment
    const next = buildLog(
      { ...def, id: lib.id, name: lib.name, equipment: lib.equipment, note: '', increment: sameEq ? def.increment : DEFAULT_INCREMENT[lib.equipment] },
      suggestContext(state, Date.now(), state.active?.checkin, state.active?.id),
    )
    if (lib.id !== orig.id) next.substitutedFrom = orig
    update((d) => {
      if (d.active?.blocks[bi]?.exercises[ei]) d.active.blocks[bi].exercises[ei] = next
    })
  }

  return { edit, editSet, editLoad, toggleTraditional, tapMiniBlock, partialMiniBlock, toggleMyo, endMyo, startIso, toggleIso, saveNote, setRir, applySuggestion, swap }
}

export type ExerciseActions = ReturnType<typeof useExerciseActions>
