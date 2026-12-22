import { describe, expect, it } from 'vitest'
import {
  archiveCurrent, copyBlock, copyCheck, currentRoutineStart, duplicateWorkout, exerciseIds, findSameName, newWorkoutName,
  nextWorkoutReason, sameName, sameWorkouts, workoutFromVersion, workoutText,
} from './routine'
import { blankExercise, seedWorkouts } from '../data/seed'
import { findPrevLog } from '../lib/progress'
import type { Block, Exercise, Session, Workout } from '../types'

const DAY = 86_400_000
const T0 = Date.UTC(2026, 9, 5, 12)

const session = (id: string, startedAt: number, finished = true): Session =>
  ({ id, workoutId: 'w-a', workoutName: 'Treino A', startedAt, finishedAt: finished ? startedAt + 3600_000 : undefined, blocks: [] }) as unknown as Session

describe('currentRoutineStart', () => {
  it('usa o início registrado da versão atual', () => {
    expect(currentRoutineStart({ meta: { routineStartedAt: T0 }, sessions: [session('s1', T0 - 30 * DAY)] }, T0 + DAY)).toBe(T0)
  })
  it('dados antigos sem início: o primeiro treino finalizado', () => {
    const sessions = [session('s2', T0 + 7 * DAY), session('s1', T0), session('s0', T0 - DAY, false)]
    expect(currentRoutineStart({ meta: {}, sessions }, T0 + 30 * DAY)).toBe(T0)
  })
  it('sem treino nenhum: agora', () => {
    expect(currentRoutineStart({ meta: {}, sessions: [] }, T0)).toBe(T0)
  })
})

describe('archiveCurrent', () => {
  it('guarda uma cópia das fichas atuais com nome, início e fim certos', () => {
    const workouts = seedWorkouts()
    const state = { meta: { routineName: 'Ficha 2', routineStartedAt: T0 }, sessions: [], workouts }
    const v = archiveCurrent(state, T0 + 50 * DAY, 'v1')
    expect(v).toEqual({ id: 'v1', name: 'Ficha 2', startedAt: T0, endedAt: T0 + 50 * DAY, workouts })
    // cópia de verdade: mexer nas fichas depois não muda a versão guardada
    expect(v.workouts).not.toBe(workouts)
    workouts[0].name = 'Mudou'
    expect(v.workouts[0].name).not.toBe('Mudou')
  })
  it('sem nome registrado: "Ficha 1"', () => {
    const v = archiveCurrent({ meta: {}, sessions: [session('s1', T0)], workouts: [] }, T0 + DAY, 'v1')
    expect(v.name).toBe('Ficha 1')
    expect(v.startedAt).toBe(T0)
  })
})

describe('sameWorkouts', () => {
  it('fichas de fábrica são iguais a elas mesmas; qualquer mudança conta', () => {
    expect(sameWorkouts(seedWorkouts(), seedWorkouts())).toBe(true)
    const edited = seedWorkouts()
    edited[0].blocks[0].rest = 90
    expect(sameWorkouts(edited, seedWorkouts())).toBe(false)
  })
})

// ── Modelos e rotinas (0.5) ────────────────────────────────────────────────────────────

const ids = () => {
  let n = 0
  return () => `id-${++n}`
}

const fin = (id: string, workoutId: string, workoutName: string, startedAt: number): Session =>
  ({ id, workoutId, workoutName, startedAt, finishedAt: startedAt + 3600_000, blocks: [] }) as unknown as Session

describe('sameName / findSameName', () => {
  it('ignora maiúsculas, acentos e espaços a mais', () => {
    expect(sameName('Treino  a — ombros', 'treino A — Ombros ')).toBe(true)
    expect(sameName('Pernas e Glúteos', 'pernas e gluteos')).toBe(true)
    expect(sameName('Treino A', 'Treino B')).toBe(false)
  })
  it('acha a outra ficha com o mesmo nome, mas não a própria', () => {
    const ws = seedWorkouts()
    expect(findSameName(ws, 'treino a — ombros e tronco')?.id).toBe('w-a')
    expect(findSameName(ws, 'Treino A — Ombros e Tronco', 'w-a')).toBeUndefined()
    expect(findSameName(ws, 'Treino D')).toBeUndefined()
    expect(findSameName(ws, '   ')).toBeUndefined()
  })
})

describe('newWorkoutName', () => {
  it('segue a letra seguinte e pula nomes já usados', () => {
    expect(newWorkoutName([])).toBe('Treino A')
    expect(newWorkoutName(seedWorkouts())).toBe('Treino D')
    const ws = [...seedWorkouts(), { id: 'x', name: 'treino d', blocks: [] }]
    expect(newWorkoutName(ws)).toBe('Treino E')
  })
})

describe('duplicateWorkout', () => {
  it('cópia com ids novos na ficha e nos blocos, mesmos exercícios, nome "(cópia)"', () => {
    const ws = seedWorkouts()
    const a = ws[0]
    const copy = duplicateWorkout(a, ws, ids())
    expect(copy.name).toBe('Treino A — Ombros e Tronco (cópia)')
    expect(copy.id).not.toBe(a.id)
    const blockIds = copy.blocks.map((b) => b.id)
    expect(new Set(blockIds).size).toBe(blockIds.length)
    for (const b of copy.blocks) expect(a.blocks.map((x) => x.id)).not.toContain(b.id)
    // mesmos exercícios (mesmo id = mesmo histórico), mesmas prescrições, descanso, supersérie e aquecimento
    expect(copy.blocks.map((b) => ({ ...b, id: '' }))).toEqual(a.blocks.map((b) => ({ ...b, id: '' })))
  })
  it('cópia de verdade: mexer na cópia não muda o original', () => {
    const ws = seedWorkouts()
    const copy = duplicateWorkout(ws[0], ws, ids())
    copy.blocks[0].exercises[0].sets = 9
    copy.blocks[0].rest = 1
    expect(ws[0].blocks[0].exercises[0].sets).not.toBe(9)
    expect(ws[0].blocks[0].rest).toBe(120)
  })
  it('segunda cópia ganha outro nome', () => {
    const ws = seedWorkouts()
    ws.push(duplicateWorkout(ws[0], ws, ids()))
    expect(duplicateWorkout(ws[0], ws, ids()).name).toBe('Treino A — Ombros e Tronco (cópia 2)')
  })
  it('o histórico continua: a "última vez" de um exercício da cópia é a do original', () => {
    const ws = seedWorkouts()
    const copy = duplicateWorkout(ws[0], ws, ids())
    const exId = copy.blocks[0].exercises[0].id
    const log = { exerciseId: exId, def: ws[0].blocks[0].exercises[0], sets: [{ load: 20, reps: 6, done: true }], rir: 1 }
    const s = { ...fin('s1', 'w-a', 'Treino A', T0), blocks: [{ blockId: 'a1', rest: 120, exercises: [log] }] } as Session
    expect(findPrevLog([s], exId)).toBe(log)
  })
})

describe('copyCheck / copyBlock', () => {
  const ws = seedWorkouts()
  const [a, b] = ws
  it('recusa a própria ficha e a ficha que já tem o exercício', () => {
    expect(copyCheck(a.blocks[0], a)).toEqual({ ok: false, reason: 'duplicate', names: ['Desenvolvimento com Halteres'] })
    const dup = { ...b, blocks: [...b.blocks, structuredClone(a.blocks[1])] }
    // supersérie: basta um dos dois já estar no destino
    const half = { ...b, blocks: [...b.blocks, { id: 'z', rest: 90, exercises: [structuredClone(a.blocks[1].exercises[1])] }] }
    expect(copyCheck(a.blocks[1], dup).ok).toBe(false)
    expect(copyCheck(a.blocks[1], half)).toEqual({ ok: false, reason: 'duplicate', names: [a.blocks[1].exercises[1].name] })
    expect(copyCheck(a.blocks[0], b)).toEqual({ ok: true })
  })
  it('bloco novo com id novo, mesmos exercícios, séries, método, descanso e aquecimento', () => {
    const src = { ...structuredClone(a.blocks[1]), warmup: true }
    const c = copyBlock(src, [], ids())
    expect(c.id).toBe('id-1')
    expect({ ...c, id: '' }).toEqual({ ...src, id: '' })
    c.exercises[0].sets = 9
    expect(src.exercises[0].sets).not.toBe(9)
  })
  it('de uma versão antiga: usa o nome e o equipamento atuais da biblioteca', () => {
    const old = structuredClone(a.blocks[0])
    old.exercises[0].name = 'Desenvolvimento (nome antigo)'
    const lib = [{ id: old.exercises[0].id, name: 'Desenvolvimento com Halteres', equipment: 'dumbbell' as const, muscle: 'shoulders' as const, secondary: [], perSide: true }]
    const c = copyBlock(old, lib, ids())
    expect(c.exercises[0].name).toBe('Desenvolvimento com Halteres')
    expect(c.exercises[0].type).toBe('cluster')
  })
})

describe('workoutFromVersion', () => {
  it('entra com o nome da versão, ids novos e nomes da biblioteca', () => {
    const ws = seedWorkouts()
    const v = archiveCurrent({ meta: { routineName: 'Ficha 1', routineStartedAt: T0 }, sessions: [], workouts: ws }, T0 + 50 * DAY, 'v1')
    const w = workoutFromVersion(v.workouts[0], v, ws, [], ids())
    expect(w.name).toBe('Treino A — Ombros e Tronco (Ficha 1)')
    expect(w.id).not.toBe('w-a')
    expect(w.blocks.flatMap((b) => b.exercises.map((e) => e.id))).toEqual(ws[0].blocks.flatMap((b) => b.exercises.map((e) => e.id)))
    // já trazido uma vez: o nome não repete
    expect(workoutFromVersion(v.workouts[0], v, [...ws, w], [], ids()).name).toBe('Treino A — Ombros e Tronco (Ficha 1) 2')
  })
})

describe('exerciseIds', () => {
  it('ids de todos os exercícios dos blocos, sem repetir', () => {
    const [a] = seedWorkouts()
    expect(exerciseIds([...a.blocks, a.blocks[0]])).toEqual(['ex-desenv-halter', ...a.blocks.slice(1).flatMap((b) => b.exercises.map((e) => e.id))])
  })
})

describe('workoutText', () => {
  const ex = (over: Partial<Exercise>) => blankExercise({ id: 'e', name: 'Exercício', ...over })
  const w = (blocks: Block[]): Workout => ({ id: 'w', name: 'Treino A — Ombros e Tronco', blocks })
  it('um caso por tipo, com descanso', () => {
    const text = workoutText(
      w([
        { id: 'b1', rest: 120, exercises: [ex({ name: 'Desenvolvimento com Halteres', type: 'cluster', sets: 3, miniBlocks: [2, 2, 2], microRest: 15 })] },
        { id: 'b2', rest: 90, exercises: [ex({ name: 'Elevação Lateral na Polia', type: 'myo', repMin: 12, repMax: 15, miniSets: 4, miniReps: 4, microRest: 15 })] },
        { id: 'b3', rest: 60, exercises: [ex({ name: 'Prancha', type: 'isometric', sets: 3, duration: 40 })] },
        { id: 'b4', rest: 75, exercises: [ex({ name: 'Rosca Direta', sets: 4, repMin: 10, repMax: 10 })] },
      ]),
    )
    expect(text).toBe(
      [
        'Treino A — Ombros e Tronco',
        '1. Desenvolvimento com Halteres: Cluster 3× (2+2+2), micropausa 15 s. Descanso 120 s',
        '2. Elevação Lateral na Polia: Myo-Reps 12-15 + 4×4, pausa 15 s. Descanso 90 s',
        '3. Prancha: Isometria 3× 40 s. Descanso 60 s',
        '4. Rosca Direta: 4× 10. Descanso 75 s',
      ].join('\n'),
    )
  })
  it('supersérie A1/A2, aquecimento e nota fixa', () => {
    const text = workoutText(
      w([
        { id: 'b0', rest: 0, warmup: true, exercises: [ex({ name: 'Manguito', sets: 2, repMin: 15, repMax: 20 })] },
        {
          id: 'b1',
          rest: 120,
          exercises: [ex({ name: 'Supino Inclinado com Halteres', note: 'banco no 3' }), ex({ id: 'f', name: 'Puxada Alta Pronada' })],
        },
      ]),
    )
    expect(text).toBe(
      [
        'Treino A — Ombros e Tronco',
        '1. Manguito (aquecimento): 2× 15-20',
        '2. Supersérie. Descanso 120 s',
        '   A1 Supino Inclinado com Halteres: 3× 6-8 (banco no 3)',
        '   A2 Puxada Alta Pronada: 3× 6-8',
      ].join('\n'),
    )
  })
  it('ficha vazia', () => {
    expect(workoutText(w([]))).toBe('Treino A — Ombros e Tronco\n(sem exercícios)')
  })
})

describe('nextWorkoutReason', () => {
  const ws = seedWorkouts()
  const now = T0 + 2 * DAY
  it('sem histórico: começa pela primeira ficha', () => {
    expect(nextWorkoutReason(ws, [], now)).toBe('Nenhum treino feito ainda: começa pela primeira ficha da lista.')
  })
  it('segue a ordem das fichas depois do último treino', () => {
    expect(nextWorkoutReason(ws, [fin('s1', 'w-a', 'Treino A', T0)], now)).toBe(
      'O último foi Treino A — Ombros e Tronco (há 2 dias); este é o seguinte na ordem das fichas.',
    )
  })
  it('depois da última ficha, a volta recomeça', () => {
    expect(nextWorkoutReason(ws, [fin('s1', 'w-c', 'Treino C', T0 + DAY)], now)).toBe(
      'O último foi Treino C — Costas, Ombros e Braços (ontem), o fim da lista; a ordem recomeça pela primeira ficha.',
    )
  })
  it('último treino de uma ficha que não existe mais', () => {
    expect(nextWorkoutReason(ws, [fin('s1', 'w-velha', 'Treino Z', T0)], now)).toBe(
      'O último foi Treino Z (há 2 dias), que não está mais nas fichas; começa pela primeira da lista.',
    )
  })
  it('ficha única', () => {
    expect(nextWorkoutReason([ws[0]], [fin('s1', 'w-a', 'Treino A', now - 3600_000)], now)).toBe('É a sua única ficha. O último treino foi hoje.')
  })
  it('depois de uma pausa: a ordem continua de onde parou e as cargas vêm reduzidas', () => {
    expect(nextWorkoutReason(ws, [fin('s1', 'w-a', 'Treino A', T0)], T0 + 20 * DAY)).toBe(
      'O último foi Treino A — Ombros e Tronco (há 20 dias); este é o seguinte na ordem das fichas. A pausa não muda a ordem; as cargas sugeridas vêm mais leves (veja o aviso da volta).',
    )
    expect(nextWorkoutReason(ws, [fin('s1', 'w-a', 'Treino A', T0)], T0 + 9 * DAY)).toBe(
      'O último foi Treino A — Ombros e Tronco (há 9 dias); este é o seguinte na ordem das fichas. A pausa não muda a ordem.',
    )
  })
  it('sem fichas: nada a explicar', () => {
    expect(nextWorkoutReason([], [], now)).toBeNull()
  })
})
