import { describe, expect, it } from 'vitest'
import type { AppState, Exercise, ExerciseLog, Session } from '../types'
import { emptySets, isLogComplete, metGoal } from './progress'
import {
  completeActivation, doMini, editChoices, editStep, endMyo, lastDoneIndex, myoDoneSteps, myoPauseInPlace,
  myoStep, myoSumText, reopenMyo, setMyoLoad, shortChoices, undoLast,
} from './myo'
import { MYO_PAUSE_LABEL } from './flow'

const def: Exercise = {
  id: 'ex-elev', name: 'Elevação Lateral', type: 'myo', equipment: 'cable', increment: 2.5, note: '',
  sets: 1, repMin: 12, repMax: 15, miniBlocks: [], microRest: 15, miniSets: 4, miniReps: 4, duration: 0, minRir: 0,
}
const fresh = (load = 10): ExerciseLog => ({
  exerciseId: def.id, def, rir: null, sets: emptySets(def).map((s) => ({ ...s, load })),
})
/** Faz a sequência: ativação e as minis informadas. */
function run(act: number, minis: number[]): ExerciseLog {
  let l = completeActivation(fresh(), act, 1000).log
  minis.forEach((r, i) => { l = doMini(l, r, 2000 + i).log })
  return l
}

describe('Myo-Reps guiado', () => {
  it('começa pela ativação e passa por cada mini, uma de cada vez', () => {
    const l0 = fresh()
    expect(myoStep(l0)).toEqual({ kind: 'activation' })
    const a = completeActivation(l0, 15, 1000)
    expect(a.timer).toBe('micro')
    expect(a.log.sets[0]).toMatchObject({ done: true, reps: 15, doneAt: 1000, load: 10 })
    expect(myoStep(a.log)).toEqual({ kind: 'mini', si: 1, n: 1, total: 4, target: 4 })
    const m1 = doMini(a.log, 4, 2000)
    expect(m1.timer).toBe('micro')
    expect(myoStep(m1.log)).toMatchObject({ kind: 'mini', n: 2 })
    // não altera o registro recebido
    expect(l0.sets[0].done).toBe(false)
    expect(a.log.sets[1].done).toBe(false)
  })

  it('"Fiz 4" mantém a carga da ativação e grava o horário', () => {
    let l = fresh(10)
    l = setMyoLoad(l, 12.5)
    l = completeActivation(l, 14, 1000).log
    const m = doMini(l, 4, 5000).log
    expect(m.sets[1]).toEqual({ load: 12.5, reps: 4, done: true, doneAt: 5000 })
  })

  it('4 minis de 4: completo, descanso completo na última e meta batida com 15', () => {
    let l = completeActivation(fresh(), 15, 1000).log
    const timers: string[] = []
    for (let i = 0; i < 4; i++) { const r = doMini(l, 4, 2000 + i); timers.push(String(r.timer)); l = r.log }
    expect(timers).toEqual(['micro', 'micro', 'micro', 'rest'])
    expect(myoStep(l)).toEqual({ kind: 'done', reason: 'complete' })
    expect(l.myoEnded).toBe(false)
    expect(isLogComplete(l)).toBe(true)
    expect(metGoal(l)).toBe(true)
    expect(myoSumText(l)).toBe('15 + 4 + 4 + 4 + 4')
  })

  it('mini abaixo da meta encerra o Myo ali e começa o descanso (regra do método)', () => {
    let l = run(15, [4, 4])
    const r = doMini(l, 3, 9000)
    l = r.log
    expect(r.timer).toBe('rest')
    expect(l.myoEnded).toBe(true)
    expect(myoStep(l)).toEqual({ kind: 'done', reason: 'failed', failedAt: 3 })
    expect(l.sets.map((s) => s.done)).toEqual([true, true, true, true, false])
    expect(isLogComplete(l)).toBe(true)
    expect(metGoal(l)).toBe(false)
    expect(myoSumText(l)).toBe('15 + 4 + 4 + 3')
    expect(myoDoneSteps(l).map((d) => d.short)).toEqual([false, false, false, true])
    // depois de acabar, "Fiz" não faz nada
    expect(doMini(l, 4, 1).log).toBe(l)
  })

  it('encerrar à mão e continuar depois', () => {
    const l = run(13, [4])
    const e = endMyo(l)
    expect(e.timer).toBe('rest')
    expect(myoStep(e.log)).toEqual({ kind: 'done', reason: 'ended' })
    expect(myoStep(reopenMyo(e.log))).toMatchObject({ kind: 'mini', n: 2 })
    // antes da ativação não há o que encerrar
    expect(endMyo(fresh()).timer).toBeNull()
  })

  it('corrigir a última mini para menos que a meta encerra; voltar para a meta reabre', () => {
    const l = run(15, [4, 4])
    const short = editStep(l, 2, 2)
    expect(short.myoEnded).toBe(true)
    expect(myoStep(short)).toMatchObject({ kind: 'done', reason: 'failed', failedAt: 2 })
    expect(short.sets[2]).toMatchObject({ done: true, reps: 2, doneAt: l.sets[2].doneAt })
    const back = editStep(short, 2, 4)
    expect(back.myoEnded).toBe(false)
    expect(myoStep(back)).toMatchObject({ kind: 'mini', n: 3 })
  })

  it('corrigir uma mini do meio não apaga as minis feitas depois', () => {
    const l = run(15, [4, 4, 4])
    const e = editStep(l, 1, 3)
    expect(e.sets.map((s) => s.done)).toEqual([true, true, true, true, false])
    expect(e.myoEnded).toBe(false)
    expect(myoStep(e)).toMatchObject({ kind: 'mini', n: 4 })
    expect(metGoal(e)).toBe(false)
  })

  it('corrigir a ativação só muda as reps', () => {
    const l = run(13, [4, 4, 4, 4])
    const e = editStep(l, 0, 15)
    expect(e.sets[0].reps).toBe(15)
    expect(metGoal(e)).toBe(true)
    // etapa não feita não é corrigida
    expect(editStep(fresh(), 0, 15).sets[0].done).toBe(false)
  })

  it('desfazer volta só a última etapa', () => {
    const l = run(15, [4, 3])
    expect(lastDoneIndex(l)).toBe(2)
    const u = undoLast(l)
    expect(u.sets[2]).toEqual({ load: 10, reps: null, done: false })
    expect(u.myoEnded).toBe(false)
    expect(myoStep(u)).toMatchObject({ kind: 'mini', n: 2 })
    const u2 = undoLast(undoLast(u))
    expect(myoStep(u2)).toEqual({ kind: 'activation' })
    expect(u2.sets[0].reps).toBe(15) // o número da ativação fica no campo
    expect(undoLast(fresh()).sets).toEqual(fresh().sets)
  })

  it('registros antigos com minis fora de ordem continuam utilizáveis', () => {
    const l = fresh()
    l.sets[0] = { load: 10, reps: 15, done: true }
    l.sets[2] = { load: 10, reps: 4, done: true }
    expect(myoStep(l)).toMatchObject({ kind: 'mini', si: 1 })
    expect(myoSumText(l)).toBe('15 + 4')
  })

  it('opções dos botões', () => {
    expect(shortChoices(def)).toEqual([3, 2, 1])
    expect(editChoices(def, 1, 4)).toEqual([1, 2, 3, 4, 5, 6])
    expect(editChoices(def, 0, 15)).toEqual([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20])
    expect(editChoices(def, 0, 25).at(-1)).toBe(25)
  })

  it('a pausa aparece no lugar do passo só no bloco atual com Myo em andamento', () => {
    const log = run(15, [4])
    const active = { id: 's', workoutId: 'w', workoutName: 'A', startedAt: 0, current: 1, blocks: [
      { blockId: 'b0', rest: 90, exercises: [] },
      { blockId: 'b1', rest: 90, exercises: [log] },
    ] } as Session
    const timer = { endAt: 1, total: 15, label: MYO_PAUSE_LABEL, kind: 'micro' as const }
    const st = (patch: Partial<Pick<AppState, 'active' | 'timer'>>) => ({ active, timer, ...patch })
    expect(myoPauseInPlace(st({}))).toBe(true)
    expect(myoPauseInPlace(st({ active: { ...active, current: 0 } }))).toBe(false)
    expect(myoPauseInPlace(st({ timer: { ...timer, label: 'Micropausa' } }))).toBe(false)
    expect(myoPauseInPlace(st({ timer: { ...timer, kind: 'rest', label: 'Descanso' } }))).toBe(false)
    expect(myoPauseInPlace(st({ timer: null }))).toBe(false)
  })
})
