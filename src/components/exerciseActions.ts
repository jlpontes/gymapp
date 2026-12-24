import type { BlockLog, ExerciseLog, LibraryExercise, SetLog } from '../types'
import { DEFAULT_INCREMENT } from '../data/seed'
import { useStore } from '../store'
import { num } from '../lib/format'
import { predictedReps, setReps } from '../lib/progress'
import { buildLog } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { afterClusterBlock, afterSet, blockRest, MYO_PAUSE_LABEL, rirCanFinish } from '../lib/flow'
import { completeActivation, doMini, editStep, endMyo, reopenMyo, setMyoLoad, undoLast, type MyoResult } from '../lib/myo'
import { unlockAudio } from '../lib/device'
import { prefersReducedMotion } from '../lib/motion'

/** Toque com resposta visual imediata (o Safari do iPhone ignora vibração). */
export const PRESS = 'transition-transform duration-100 active:scale-[0.96]'

/** Entrada suave de um passo novo (use em ref de elemento com key do passo). */
export function enterFx(el: HTMLElement | null) {
  if (!el?.animate || prefersReducedMotion()) return
  el.animate([{ opacity: 0.2, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' })
}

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
    el?.classList.add('ring-warning!', 'ring-2!')
    setTimeout(() => el?.classList.remove('ring-warning!', 'ring-2!'), 1200)
  }

  /** Marca/desmarca uma série tradicional. Devolve true se a série ficou feita. */
  const toggleTraditional = (si: number): boolean => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) { editSet(si, { done: false }); return false }
    const reps = s.reps ?? predictedReps(prev, si)
    if (reps == null) { needReps(si); return false }
    editSet(si, { done: true, reps })
    const t = afterSet(block, ei)
    if (t) startTimer(t.seconds, t.label, t.kind)
    return true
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
    const wasDone = log.sets[si].done
    const blocks = [...(log.sets[si].blocks ?? [])]
    const blockReps = [...(log.sets[si].blockReps ?? def.miniBlocks.map(() => null))]
    for (let k = 0; k <= mi; k++) blocks[k] = true
    blockReps[mi] = reps === target ? null : reps
    const ended = reps < target || mi === def.miniBlocks.length - 1
    editSet(si, { blocks, blockReps: blockReps.some((r) => r != null) ? blockReps : undefined, ...(ended ? { done: true } : {}) })
    // Corrigindo uma série que já tinha acabado ("Corrigir"): só anota, sem reiniciar o descanso que já está correndo
    if (wasDone) return
    const t = afterClusterBlock(block, log, ended ? def.miniBlocks.length - 1 : mi)
    startTimer(t.seconds, t.label, t.kind)
  }

  /** Myo-Reps: grava o passo (registro inteiro, calculado em lib/myo.ts) e dispara o timer certo. */
  const applyMyo = (r: MyoResult) => {
    if (r.log === log) return
    update((d) => {
      const b = d.active?.blocks[bi]
      if (b?.exercises[ei]) b.exercises[ei] = r.log
    })
    if (r.timer === 'micro') startTimer(def.microRest, MYO_PAUSE_LABEL, 'micro')
    else if (r.timer === 'rest') {
      const t = blockRest(block)
      startTimer(t.seconds, t.label, t.kind)
    }
  }
  const myo = {
    /** Ativação: reps digitadas ou as da última vez; sem nenhuma, abre o campo. */
    activate: () => {
      unlockAudio()
      const reps = log.sets[0].reps ?? predictedReps(prev, 0)
      if (reps == null) return needReps(0)
      applyMyo(completeActivation(log, reps, Date.now()))
    },
    mini: (reps: number) => { unlockAudio(); applyMyo(doMini(log, reps, Date.now())) },
    end: () => applyMyo(endMyo(log)),
    reopen: () => applyMyo({ log: reopenMyo(log), timer: null }),
    edit: (si: number, reps: number) => applyMyo({ log: editStep(log, si, reps), timer: null }),
    undo: () => {
      applyMyo({ log: undoLast(log), timer: null })
      update((d) => { if (d.timer?.label === MYO_PAUSE_LABEL) d.timer = null })
    },
    load: (v: number | null) => applyMyo({ log: setMyoLoad(log, v), timer: null }),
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

  /** Toque no RIR: se só falta o último toque do exercício, conclui e anota de uma vez. */
  const pickRir = (v: number) => {
    if (!rirCanFinish(log)) return setRir(v)
    const si = log.sets.length - 1
    if (def.type === 'traditional' && !toggleTraditional(si)) return
    if (def.type === 'cluster') tapMiniBlock(si, def.miniBlocks.length - 1)
    edit((l) => { l.rir = v })
  }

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
      // Exercício recém-criado ainda não está no estado: entra na conta da carga inicial mesmo assim
      suggestContext({ ...state, library: [...state.library.filter((x) => x.id !== lib.id), lib] }, Date.now(), state.active?.checkin, state.active?.id),
    )
    // Fora da ficha não há exercício "no lugar de": só troca
    if (lib.id !== orig.id && !block.extra) next.substitutedFrom = orig
    update((d) => {
      if (d.active?.blocks[bi]?.exercises[ei]) d.active.blocks[bi].exercises[ei] = next
    })
  }

  return { edit, editSet, editLoad, toggleTraditional, tapMiniBlock, partialMiniBlock, myo, startIso, toggleIso, saveNote, setRir, pickRir, applySuggestion, swap }
}

export type ExerciseActions = ReturnType<typeof useExerciseActions>
