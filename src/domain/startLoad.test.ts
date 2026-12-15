import { describe, expect, it } from 'vitest'
import { blankExercise, seedWorkouts } from '../data/seed'
import { buildLibrary, exerciseProfile, guessProfile } from './library'
import { libraryEntry } from './muscles'
import { personalRatio, roundDownTo, startReps, suggestStartLoad } from './startLoad'
import { suggestContext } from './suggest'
import { buildLog } from './session'
import type { Equipment, Exercise, ExerciseLog, LibraryExercise, Session } from '../types'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 15, 9).getTime()

const LP = 'ex-leg-press'
const EXT = 'ex-extensora'
const SQUAT = 'ex-agachamento'
const BENCH = 'ex-supino-reto'

function def(id: string, name: string, equipment: Equipment, over: Partial<Exercise> = {}): Exercise {
  return blankExercise({ id, name, equipment, repMin: 10, repMax: 12, increment: equipment === 'legpress' ? 5 : equipment === 'dumbbell' ? 2 : 2.5, ...over })
}

function log(d: Exercise, load: number, reps: number): ExerciseLog {
  return { exerciseId: d.id, def: d, sets: [{ load, reps, done: true }, { load, reps: reps - 1, done: true }], rir: 2 }
}

let n = 0
function session(daysAgo: number, ...logs: ExerciseLog[]): Session {
  const t = NOW - daysAgo * DAY
  return { id: `s${++n}`, workoutId: 'w', workoutName: 'Treino', startedAt: t, finishedAt: t + 3600_000, blocks: [{ blockId: 'b', rest: 90, exercises: logs }] }
}

const ctx = (sessions: Session[], library: LibraryExercise[] = []) => suggestContext({ sessions, library, events: [], meta: {} }, NOW)

const legPress = def(LP, 'Leg Press 45°', 'legpress')
const extensora = def(EXT, 'Cadeira Extensora', 'machine')
const squat = def(SQUAT, 'Agachamento Livre', 'barbell', { repMin: 6, repMax: 8 })
const bench = def(BENCH, 'Supino Reto com Barra', 'barbell', { repMin: 6, repMax: 8 })

describe('carga inicial: assimetria', () => {
  it('leg press 400 kg → extensora começa com pelo menos ~100 kg', () => {
    const s = suggestStartLoad(extensora, ctx([session(3, log(legPress, 400, 10))]))
    expect(s?.source).toBe('start')
    // 1RM LP 533 × (0,65 ÷ 2) × 0,9 = 156 → 14 reps (12 + 2) → 106 → 105 (para baixo, de 2,5 em 2,5)
    expect(s?.load).toBe(105)
    expect(s!.load).toBeGreaterThanOrEqual(100)
    expect(s?.reason).toContain('Leg Press 45°')
    expect(s?.reason).toContain('1RM est. 533 kg')
  })

  it('extensora 100 kg → leg press bem abaixo de 400 kg, marcada como fraca', () => {
    const s = suggestStartLoad(legPress, ctx([session(3, log(extensora, 100, 12))]))
    // 1RM ext 140 × (2 ÷ 0,65) × 0,7 = 302 → 14 reps → 206 → 205
    expect(s?.load).toBe(205)
    expect(s!.load).toBeLessThan(300)
    expect(s?.weak).toBe(true)
    expect(s?.reason).toContain('isolado')
  })

  it('isolado → multiarticular só quando não há outra fonte', () => {
    const hack = def('ex-hack', 'Agachamento Hack', 'machine')
    const both = [session(2, log(extensora, 100, 12)), session(4, log(legPress, 200, 10))]
    const s = suggestStartLoad(hack, ctx(both))
    expect(s?.reason).toContain('Leg Press')
    expect(s?.reason).not.toContain('isolado')
  })

  it('várias fontes da mesma categoria: a estimativa mais conservadora', () => {
    // agachamento 100×8 → 1RM 127; leg press 400×10 → 1RM 533 (equivale a 267 de agachamento)
    const sessions = [session(2, log(squat, 100, 8)), session(4, log(legPress, 400, 10))]
    const s = suggestStartLoad(extensora, ctx(sessions))
    expect(s?.reason).toContain('Agachamento Livre')
    // 127 × 0,65 × 0,9 = 74 → 14 reps → 50,6 → 50
    expect(s?.load).toBe(50)
  })
})

describe('carga inicial: regras', () => {
  it('nunca cruza padrões (supino não estima agachamento)', () => {
    expect(suggestStartLoad(squat, ctx([session(1, log(bench, 120, 8))]))).toBeNull()
    // com fonte do mesmo padrão, o supino é ignorado
    const s = suggestStartLoad(extensora, ctx([session(1, log(bench, 200, 8)), session(2, log(legPress, 200, 10))]))
    expect(s?.reason).toContain('Leg Press')
  })

  it('arredonda para baixo no incremento do exercício', () => {
    expect(roundDownTo(32.9, 2)).toBe(32)
    expect(roundDownTo(47.4, 2.5)).toBe(45)
    expect(roundDownTo(7.5, 2.5)).toBe(7.5)
    expect(roundDownTo(209.9, 5)).toBe(205)
    // supino reto 100×8 (1RM 127) → 1 halter do supino: 127 × 0,4 × 0,85 = 43 → 10 reps → 32,3 → 32
    const halteres = def('ex-supino-halter', 'Supino Reto com Halteres', 'dumbbell', { repMin: 6, repMax: 8 })
    expect(suggestStartLoad(halteres, ctx([session(1, log(bench, 100, 8))]))?.load).toBe(32)
  })

  it('mira 2–3 reps de sobra: topo da faixa + 2 (Cluster: soma dos miniblocos + 2)', () => {
    expect(startReps(def('x', 'x', 'machine', { repMax: 12 }))).toBe(14)
    expect(startReps(def('x', 'x', 'legpress', { type: 'cluster', miniBlocks: [3, 3, 3] }))).toBe(11)
    expect(startReps(def('x', 'x', 'cable', { type: 'myo', repMax: 15 }))).toBe(17)
  })

  it('só usa os últimos 3 registros e os últimos 90 dias', () => {
    // recorde antigo (100 dias) não conta
    expect(suggestStartLoad(extensora, ctx([session(100, log(legPress, 400, 10))]))).toBeNull()
    // 4º registro mais pesado fica de fora
    const sessions = [session(1, log(legPress, 200, 10)), session(3, log(legPress, 200, 10)), session(5, log(legPress, 200, 10)), session(7, log(legPress, 400, 10))]
    const s = suggestStartLoad(extensora, ctx(sessions))
    expect(s?.reason).toContain('1RM est. 267 kg')
  })

  it('usa ctx.now, não o relógio: treinos "no futuro" não contam', () => {
    expect(suggestStartLoad(extensora, ctx([session(-5, log(legPress, 400, 10))]))).toBeNull()
  })

  it('isometria, peso do corpo e exercício sem proporção ficam de fora', () => {
    const sessions = [session(1, log(legPress, 400, 10))]
    expect(suggestStartLoad(def('ex-wall', 'Cadeirinha na Parede', 'bodyweight', { type: 'isometric' }), ctx(sessions))).toBeNull()
    expect(suggestStartLoad(def('ex-pistol', 'Agachamento Pistol', 'bodyweight'), ctx(sessions))).toBeNull()
    expect(suggestStartLoad(def('ex-x', 'Máquina Esquisita', 'machine'), ctx(sessions))).toBeNull()
  })

  it('fonte do mesmo equipamento sem máquina no meio não é fraca', () => {
    const halteres = def('ex-supino-incl-h', 'Supino Inclinado com Halteres', 'dumbbell', { repMin: 6, repMax: 8 })
    const desenv = def('ex-desenv', 'Desenvolvimento com Halteres', 'dumbbell', { repMin: 6, repMax: 8 })
    const s = suggestStartLoad(desenv, ctx([session(1, log(halteres, 30, 8))]))
    expect(s?.weak).toBeUndefined()
    expect(s?.reason).toContain('estimativa conservadora')
  })
})

describe('carga inicial: aprendizado pessoal', () => {
  it('com histórico nos dois exercícios, usa a SUA proporção no lugar da tabela', () => {
    // há 200 dias: leg press 300×10 (1RM 400) e extensora 60×10 (1RM 80) → sua proporção 0,2
    const old = session(200, log(legPress, 300, 10), log(extensora, 60, 10))
    const recent = session(2, log(legPress, 300, 10))
    const s = suggestStartLoad(extensora, ctx([old, recent]))
    // 400 × 0,2 = 80 → 14 reps → 54,5 → 52,5 (a tabela daria 77,5)
    expect(s?.load).toBe(52.5)
    expect(s?.weak).toBeUndefined()
    expect(s?.reason).toContain('proporção real')
  })

  it('proporção pessoal mede os dois na mesma época', () => {
    const p = (daysAgo: number, v: number) => ({ t: NOW - daysAgo * DAY, v })
    expect(personalRatio([p(10, 200), p(150, 400)], [p(160, 80)])).toBe(0.2)
    expect(personalRatio([p(10, 200)], [p(160, 80)])).toBeNull()
  })
})

describe('carga inicial: perfil na biblioteca', () => {
  it('adivinha padrão, proporção e tipo das fichas iniciais', () => {
    const got = Object.fromEntries(
      seedWorkouts().flatMap((w) => w.blocks.flatMap((b) => b.exercises)).map((e) => {
        const g = guessProfile(e.id, e.name, e.equipment)
        return [e.name, `${g.pattern} ${g.ratio} ${g.compound ? 'multi' : 'iso'}`]
      }),
    )
    expect(got).toEqual({
      'Desenvolvimento com Halteres': 'push 0.25 multi',
      'Supino Inclinado com Halteres': 'push 0.33 multi',
      'Puxada Alta Pronada': 'pull 0.9 multi',
      'Elevação Lateral na Polia': 'push 0.12 iso',
      'Cadeirinha na Parede (Wall Sit)': 'knee null multi',
      'Leg Press 45° (Pés Altos)': 'knee 2 multi',
      'Stiff (RDL)': 'hip 0.75 multi',
      'Rosca Inclinada 45°': 'pull 0.17 iso',
      'Tríceps Francês': 'push 0.3 iso',
      'Remada Baixa Triângulo': 'pull 1 multi',
      'Supino Máquina': 'push 0.9 multi',
      'Rosca Direta Barra W': 'pull 0.45 iso',
      'Tríceps Testa': 'push 0.4 iso',
      'Elevação Lateral com Halteres': 'push 0.15 iso',
      'Crucifixo Inverso Máquina': 'pull 0.6 iso',
    })
  })

  it('o que você editou vale; o resto vem do palpite', () => {
    const base = libraryEntry(EXT, 'Cadeira Extensora', 'machine')
    expect(exerciseProfile(base)).toMatchObject({ pattern: 'knee', ratio: 0.65, compound: false, auto: { pattern: true, ratio: true, compound: true } })
    expect(exerciseProfile({ ...base, ratio: 0.8 })).toMatchObject({ ratio: 0.8, auto: { ratio: false, pattern: true } })
    // padrão trocado sem proporção: a proporção adivinhada era de outra âncora, então some
    expect(exerciseProfile({ ...base, pattern: 'hip' }).ratio).toBeNull()
    // e a sua proporção entra na conta
    const s = suggestStartLoad(extensora, ctx([session(3, log(legPress, 400, 10))], [{ ...base, ratio: 0.5 }]))
    expect(s?.load).toBe(80) // 533 × 0,25 × 0,9 = 120 → 14 reps → 81,8 → 80
  })

  it('buildLibrary nunca sobrescreve o que você editou e não grava palpites', () => {
    const workouts = seedWorkouts()
    const edited: LibraryExercise = { ...libraryEntry('ex-leg-press', 'Leg Press 45° (Pés Altos)', 'legpress'), pattern: 'knee', ratio: 2.4, compound: true }
    const lib = buildLibrary(workouts, [], [edited])
    expect(lib.find((e) => e.id === 'ex-leg-press')).toEqual(edited)
    const stiff = lib.find((e) => e.id === 'ex-stiff')!
    expect(stiff.pattern).toBeUndefined()
    expect(exerciseProfile(stiff).pattern).toBe('hip')
  })
})

describe('carga inicial no motor', () => {
  it('exercício novo (ou troca) ganha "Começar com"; com histórico, não', () => {
    const sessions = [session(3, log(legPress, 400, 10))]
    const fresh = buildLog(extensora, ctx(sessions))
    expect(fresh.suggestion?.source).toBe('start')
    expect(fresh.sets.every((s) => s.load == null)).toBe(true) // nada aplicado sem toque
    expect(buildLog(legPress, ctx(sessions)).suggestion?.source).not.toBe('start')
  })
})
