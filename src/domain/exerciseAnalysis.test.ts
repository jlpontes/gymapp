import { describe, expect, it } from 'vitest'
import { blankExercise } from '../data/seed'
import {
  analyzeExercise,
  exerciseConsistency,
  exerciseFactLines,
  exerciseFacts,
  fatigueSignal,
  goalAt,
  stagnationTarget,
  strengthTrend,
  theilSen,
  volumeSeries,
  volumeTrend,
} from './exerciseAnalysis'
import { entriesFor } from './signals'
import { exerciseLogs } from './records'
import type { Exercise, ExerciseLog, LibraryExercise, Session, SetLog, TimelineEvent, Workout } from '../types'

const DAY = 86_400_000
const T0 = new Date(2026, 0, 5, 9).getTime()

const SUPINO = blankExercise({ id: 'supino', name: 'Supino', equipment: 'barbell', sets: 3, repMin: 8, repMax: 10, increment: 2 })
const HALTER = blankExercise({ id: 'halter', name: 'Rosca', equipment: 'dumbbell', sets: 3, repMin: 8, repMax: 10 })
const LEG = blankExercise({ id: 'leg', name: 'Leg Press', equipment: 'legpress', type: 'cluster', sets: 3, miniBlocks: [2, 2, 2], minRir: 1 })
const ELEV = blankExercise({ id: 'elev', name: 'Elevação Lateral', equipment: 'cable', type: 'myo', repMin: 12, repMax: 15, miniSets: 4, miniReps: 4 })
const WALL = blankExercise({ id: 'wall', name: 'Wall Sit', equipment: 'bodyweight', type: 'isometric', duration: 40, sets: 2 })

type S = [number, number]
function log(def: Exercise, sets: S[], rir: number | null = null): ExerciseLog {
  const toSet = ([load, reps]: S): SetLog => {
    if (def.type === 'cluster') {
      const blockReps = def.miniBlocks.map((_, i) => Math.max(0, Math.min(def.miniBlocks[i], reps - def.miniBlocks.slice(0, i).reduce((a, x) => a + x, 0))))
      return { load, reps: null, done: true, blocks: def.miniBlocks.map(() => true), blockReps }
    }
    return { load, reps, done: true }
  }
  return { exerciseId: def.id, def, sets: sets.map(toSet), rir }
}
let n = 0
function session(ts: number, logs: ExerciseLog[], workoutId = 'w'): Session {
  n++
  return { id: `a${n}`, workoutId, workoutName: 'Treino A', startedAt: ts, finishedAt: ts + 3600_000, blocks: logs.map((l, i) => ({ blockId: `b${i}`, rest: 120, exercises: [l] })) }
}
/** Um treino por semana, um item de `rows` por treino. */
const weekly = (def: Exercise, rows: S[][], opts: { start?: number; gap?: number; rir?: (number | null)[] } = {}) =>
  rows.map((sets, i) => session((opts.start ?? T0) + i * (opts.gap ?? 7) * DAY, [log(def, sets, opts.rir?.[i] ?? null)]))
/** 1RM = carga quando reps = 1: facilita escrever a série de 1RM que se quer testar. */
const oneRm = (def: Exercise, values: number[], gap = 7, start = T0) => weekly(def, values.map((v) => [[v, 1]]), { gap, start })

describe('Theil–Sen (inclinação robusta)', () => {
  it('reta perfeita dá a própria inclinação; um ponto fora não muda o resultado', () => {
    expect(theilSen([0, 1, 2, 3], [10, 12, 14, 16])).toBe(2)
    expect(theilSen([0, 1, 2, 3, 4], [10, 12, 0, 16, 18])).toBe(2)
    expect(theilSen([0, 0], [1, 2])).toBe(0)
  })
})

describe('tendência do 1RM estimado (% por mês)', () => {
  it('100, 101, 102, 103 kg semanais = +4,2% por mês, subindo', () => {
    const s = oneRm(SUPINO, [100, 101, 102, 103])
    const t = strengthTrend(entriesFor(s, 'supino'))!
    expect(t.pctPerMonth).toBe(4.2)
    expect(t.direction).toBe('up')
    expect(t.sessions).toBe(4)
  })

  it('uma sessão ruim isolada não derruba a tendência', () => {
    const t = strengthTrend(entriesFor(oneRm(SUPINO, [100, 101, 80, 103, 104]), 'supino'))!
    expect(t.pctPerMonth).toBeGreaterThan(3.5)
    expect(t.direction).toBe('up')
  })

  it('tudo igual = estável; caindo = negativo', () => {
    expect(strengthTrend(entriesFor(oneRm(SUPINO, [100, 100, 100, 100]), 'supino'))).toMatchObject({ pctPerMonth: 0, direction: 'flat' })
    expect(strengthTrend(entriesFor(oneRm(SUPINO, [104, 103, 102, 101]), 'supino'))!.direction).toBe('down')
  })

  it('mínimo de 4 sessões cobrindo 21 dias', () => {
    expect(strengthTrend(entriesFor(oneRm(SUPINO, [100, 101, 102]), 'supino'))).toBeNull()
    expect(strengthTrend(entriesFor(oneRm(SUPINO, [100, 101, 102, 103], 3), 'supino'))).toBeNull()
  })

  it('usa só as 8 últimas sessões', () => {
    const t = strengthTrend(entriesFor(oneRm(SUPINO, [50, 60, 70, 100, 100, 100, 100, 100, 100, 100, 100]), 'supino'))!
    expect(t.sessions).toBe(8)
    expect(t.direction).toBe('flat')
  })

  it('depois de uma pausa de 14+ dias, só as sessões desde a volta', () => {
    const before = oneRm(SUPINO, [120, 121, 122, 123])
    const after = oneRm(SUPINO, [100, 100, 100, 100], 7, T0 + 60 * DAY)
    const t = strengthTrend(entriesFor([...before, ...after], 'supino'))!
    expect(t.sessions).toBe(4)
    expect(t.direction).toBe('flat')
  })

  it('lesão registrada também recomeça a janela', () => {
    const s = oneRm(SUPINO, [120, 121, 122, 123, 100, 100, 100, 100])
    const injury: TimelineEvent = { id: 'l', date: T0 + 25 * DAY, title: 'Ombro', kind: 'injury' }
    expect(strengthTrend(entriesFor(s, 'supino'), [injury])!.sessions).toBe(4)
  })
})

describe('tendência do volume (carga × reps; halter conta em dobro)', () => {
  it('volume subindo; halter dobra o valor', () => {
    const rows: S[][] = [[[20, 8], [20, 8], [20, 8]], [[20, 9], [20, 9], [20, 9]], [[20, 10], [20, 10], [20, 10]], [[22, 10], [22, 10], [22, 10]]]
    const s = weekly(HALTER, rows)
    const t = volumeTrend(exerciseLogs(s, 'halter'), entriesFor(s, 'halter'), [], true)!
    expect(t.direction).toBe('up')
    expect(t.last).toBe(22 * 10 * 3 * 2)
    expect(volumeTrend(exerciseLogs(s, 'halter'), entriesFor(s, 'halter'), [], false)!.last).toBe(22 * 10 * 3)
  })
})

describe('volume por treino (gráfico)', () => {
  it('um ponto por treino, halter em dobro, só os mais recentes', () => {
    const s = weekly(HALTER, [[[20, 8], [20, 8]], [[20, 10], [20, 10]], [[22, 10]]])
    expect(volumeSeries(exerciseLogs(s, 'halter'), true)).toEqual([
      { ts: s[0].startedAt, v: 640 },
      { ts: s[1].startedAt, v: 800 },
      { ts: s[2].startedAt, v: 440 },
    ])
    expect(volumeSeries(exerciseLogs(s, 'halter'), false, 2).map((p) => p.v)).toEqual([400, 220])
  })
})

describe('alvo para sair do estagnado (regras de hoje, nada novo)', () => {
  it('a meta da ficha com a carga atual: tradicional = séries × topo da faixa', () => {
    expect(goalAt(SUPINO, 50)).toBe('3×10 com 50 kg')
    expect(goalAt(LEG, 150)).toBe('3× (2+2+2) com 150 kg e RIR ≥ 1')
    expect(goalAt(ELEV, 10)).toBe('15 + 4×4 com 10 kg')
    expect(goalAt(WALL, 0)).toBeNull()
  })

  it('estagnado: meta da ficha + a menor série que supera a melhor marca na mesma carga', () => {
    // melhor 1RM: 50 × 9 = 65 kg; depois 5 treinos sem superar
    const rows: S[][] = [[[50, 9], [50, 8], [50, 8]], ...Array.from({ length: 5 }, (): S[] => [[50, 8], [50, 8], [50, 7]])]
    const e = entriesFor(weekly(SUPINO, rows), 'supino')
    const t = stagnationTarget(SUPINO, e, [], 50)!
    expect(t.goal).toBe('3×10 com 50 kg')
    expect(t.best).toBe(65)
    expect(t.beat).toEqual({ load: 50, reps: 10 })
    expect(t.text).toBe('Para sair: 3×10 com 50 kg (a meta da ficha; aí o app sugere +2 kg). Uma série de 50 kg × 10 já supera a sua melhor marca (1RM est. 65 kg).')
  })

  it('não estagnado = sem alvo', () => {
    const e = entriesFor(oneRm(SUPINO, [100, 101, 102, 103, 104, 105]), 'supino')
    expect(stagnationTarget(SUPINO, e, [], 105)).toBeNull()
  })

  it('melhor marca longe demais para a carga atual (mais de 30 reps) = só a meta', () => {
    const rows: S[][] = [[[100, 10]], ...Array.from({ length: 5 }, (): S[] => [[20, 8]])]
    const t = stagnationTarget(SUPINO, entriesFor(weekly(SUPINO, rows), 'supino'), [], 20)!
    expect(t.beat).toBeNull()
    expect(t.text).toBe('Para sair: 3×10 com 20 kg (a meta da ficha; aí o app sugere +2 kg).')
  })
})

describe('sinais de fadiga (reps caindo com RIR baixo)', () => {
  it('reps caem da 1ª para a última série com RIR 0–1', () => {
    const e = entriesFor(weekly(SUPINO, [[[50, 10], [50, 9], [50, 7]]], { rir: [0] }), 'supino')
    expect(fatigueSignal(e)).toMatchObject({ kind: 'within', first: 10, last: 7, dropPct: 30, rir: 0 })
    expect(fatigueSignal(e)!.text).toBe('No último treino as reps caíram de 10 para 7 (−30%) da 1ª para a última série, com RIR 0.')
  })

  it('com RIR 2 ou mais não é sinal; sem RIR também não', () => {
    expect(fatigueSignal(entriesFor(weekly(SUPINO, [[[50, 10], [50, 9], [50, 7]]], { rir: [2] }), 'supino'))).toBeNull()
    expect(fatigueSignal(entriesFor(weekly(SUPINO, [[[50, 10], [50, 9], [50, 7]]]), 'supino'))).toBeNull()
  })

  it('queda igual ao seu normal não é sinal', () => {
    const rows: S[][] = Array.from({ length: 5 }, (): S[] => [[50, 10], [50, 9], [50, 7]])
    expect(fatigueSignal(entriesFor(weekly(SUPINO, rows, { rir: [1, 1, 1, 1, 1] }), 'supino'))).toBeNull()
  })

  it('cargas diferentes na mesma sessão: não compara reps', () => {
    expect(fatigueSignal(entriesFor(weekly(SUPINO, [[[50, 10], [45, 7]]], { rir: [0] }), 'supino'))).toBeNull()
  })

  it('na mesma carga, reps caindo 3 treinos seguidos com RIR baixo no último', () => {
    const rows: S[][] = [[[50, 9], [50, 9], [50, 9]], [[50, 9], [50, 8], [50, 8]], [[50, 8], [50, 8], [50, 7]]]
    const f = fatigueSignal(entriesFor(weekly(SUPINO, rows, { rir: [1, 1, 1] }), 'supino'))!
    expect(f.kind).toBe('across')
    expect(f.text).toBe('Com 50 kg, o total de reps caiu em 3 treinos seguidos (27 → 25 → 23), com RIR 1 no último.')
  })

  it('Cluster: miniblocos incompletos contam como reps a menos', () => {
    const e = entriesFor(weekly(LEG, [[[150, 6], [150, 6], [150, 4]]], { rir: [0] }), 'leg')
    expect(fatigueSignal(e)).toMatchObject({ kind: 'within', first: 6, last: 4 })
  })
})

describe('consistência (treinos por semana do exercício)', () => {
  it('treinos nas últimas 4 semanas, intervalo típico e séries feitas ÷ previstas', () => {
    const s = weekly(SUPINO, [[[50, 8], [50, 8], [50, 8]], [[50, 8], [50, 8], [50, 8]], [[50, 8], [50, 8]], [[50, 8], [50, 8], [50, 8]]])
    const now = T0 + 3 * 7 * DAY + DAY
    const c = exerciseConsistency(exerciseLogs(s, 'supino'), now)!
    expect(c.last4Weeks).toBe(4)
    expect(c.perWeek).toBe(1)
    expect(c.medianGapDays).toBe(7)
    expect(c.setsDone).toBe(11)
    expect(c.setsPlanned).toBe(12)
  })

  it('vale para isometria (que não tem 1RM)', () => {
    const s = weekly(WALL, [[[0, 0], [0, 0]], [[0, 0], [0, 0]]])
    const c = exerciseConsistency(exerciseLogs(s, 'wall'), T0 + 8 * DAY)!
    expect(c.last4Weeks).toBe(2)
    expect(c.setsDone).toBe(4)
  })

  it('exercício só no aquecimento (Wall Sit): o aquecimento conta', () => {
    const s = weekly(WALL, [[[0, 0], [0, 0]], [[0, 0], [0, 0]]]).map((x) => ({ ...x, blocks: x.blocks.map((b) => ({ ...b, warmup: true })) }))
    const c = exerciseConsistency(exerciseLogs(s, 'wall'), T0 + 8 * DAY)!
    expect(c).toMatchObject({ last4Weeks: 2, warmupOnly: true })
    const a = analyzeExercise({ sessions: s, events: [], exerciseId: 'wall', def: WALL, perSide: false, now: T0 + 8 * DAY })
    expect(a.status.text).toBe('Isometria progride por tempo: 2 treinos nas últimas 4 semanas (no aquecimento), 40 s × 2 séries.')
  })

  it('Myo: ativação + minis previstos', () => {
    const s = weekly(ELEV, [[[10, 15], [10, 4], [10, 4]]])
    const c = exerciseConsistency(exerciseLogs(s, 'elev'), T0 + DAY)!
    expect(c.setsDone).toBe(3)
    expect(c.setsPlanned).toBe(5)
  })
})

describe('"Como está": uma frase, com prioridade', () => {
  const base = (sessions: Session[], def: Exercise, over: Partial<Parameters<typeof analyzeExercise>[0]> = {}) =>
    analyzeExercise({ sessions, events: [], exerciseId: def.id, def, perSide: false, now: sessions[sessions.length - 1].startedAt + DAY, ...over })

  it('subindo', () => {
    const a = base(oneRm(SUPINO, [100, 101, 102, 103]), SUPINO)
    expect(a.status.kind).toBe('subindo')
    expect(a.status.text).toBe('Força +4,2% por mês nas últimas 4 sessões.')
  })

  it('estável e caindo', () => {
    expect(base(oneRm(SUPINO, [100, 100, 100, 100]), SUPINO).status.kind).toBe('estavel')
    expect(base(oneRm(SUPINO, [104, 103, 102, 101]), SUPINO).status.kind).toBe('caindo')
  })

  it('estagnado vence a tendência e traz o alvo', () => {
    const rows: S[][] = [[[50, 9], [50, 8], [50, 8]], ...Array.from({ length: 5 }, (): S[] => [[50, 8], [50, 8], [50, 7]])]
    const a = base(weekly(SUPINO, rows), SUPINO)
    expect(a.status.kind).toBe('estagnado')
    expect(a.status.text).toBe('5 treinos sem superar a sua melhor marca.')
    expect(a.target?.goal).toBe('3×10 com 50 kg')
  })

  it('voltando vence tudo', () => {
    const before = oneRm(SUPINO, [100, 100, 100, 100])
    const after = oneRm(SUPINO, [90, 92], 7, T0 + 60 * DAY)
    const a = base([...before, ...after], SUPINO)
    expect(a.status.kind).toBe('voltando')
    expect(a.status.text).toBe('Voltando de afastamento: já recuperou 92% do recorde em 2 treinos.')
  })

  it('poucos dados: diz quanto falta', () => {
    const a = base(oneRm(SUPINO, [100, 101]), SUPINO)
    expect(a.status.kind).toBe('poucos-dados')
    expect(a.status.text).toBe('Com mais 2 treinos o app mostra a sua tendência.')
  })

  it('isometria: sem carga, mostra a frequência', () => {
    const s = weekly(WALL, [[[0, 0], [0, 0]], [[0, 0], [0, 0]]])
    const a = base(s, WALL)
    expect(a.status.kind).toBe('sem-carga')
    expect(a.status.text).toBe('Isometria progride por tempo: 2 treinos nas últimas 4 semanas, 40 s × 2 séries.')
  })
})

describe('fatos do exercício para o Coach (contrato tipo "exercicio")', () => {
  const lib: LibraryExercise[] = [{ id: 'supino', name: 'Supino', equipment: 'barbell', muscle: 'chest', secondary: [], perSide: false }]
  const workouts: Workout[] = [{ id: 'w', name: 'Treino A', blocks: [{ id: 'b', rest: 120, exercises: [SUPINO, blankExercise({ id: 'remada', name: 'Remada' })] }] }]

  it('linhas no formato do contrato', () => {
    const rows: S[][] = [[[50, 9], [50, 8], [50, 8]], ...Array.from({ length: 5 }, (): S[] => [[50, 8], [50, 8], [50, 7]])]
    const sessions = weekly(SUPINO, rows, { rir: [1, 1, 1, 0, 0, 0] })
    const now = sessions[sessions.length - 1].startedAt + DAY
    const f = exerciseFacts({ sessions, library: lib, events: [], workouts }, 'supino', now)!
    expect(f.method).toBe('tradicional')
    expect(f.sessions).toBe(6)
    expect(f.sincePR).toBe(5)
    expect(f.stagnant).toBe(true)
    const lines = exerciseFactLines(f)
    expect(lines[0]).toBe('- Exercício: Supino (3× 8-10) · método: tradicional · músculo: Peito · ficha: Treino A · [Supersérie A] com Remada.')
    expect(lines[1]).toBe('- Registros: 6 sessões desde 05/01/2026; abaixo, as últimas 6.')
    expect(lines[2]).toBe('- Recorde: 50 kg × 9 em 05/01 (recorde nunca muda).')
    expect(lines[3]).toBe('- 1RM estimado (Epley, melhor série da sessão): 63,3 kg em 09/02 (último treino); 63,3 kg em 12/01 (4 semanas antes); 65 kg em 05/01 (5 semanas antes).')
    expect(lines[4]).toBe('- Sessões sem superar a melhor marca: 5 (estagnado).')
    expect(lines).toContain('- Como está (análise do app): estagnado; 5 treinos sem superar a sua melhor marca.')
    expect(lines).toContain('- Alvo para sair do estagnado: 3×10 com 50 kg (meta da ficha); 50 kg × 10 já supera a melhor marca (1RM est. 65 kg).')
    expect(lines).toContain('- RIR da última série (últimos 4): 1, 0, 0, 0; RPE médio 9,7; 3 sessões seguidas com RIR 0; com 50 kg, RIR de 1 para 0 em 6 treinos (mais difícil).')
    expect(lines).toContain('- Volume do exercício por treino: 0% por mês nas últimas 6 sessões.')
    expect(lines).toContain('- Frequência do exercício: 1 por semana nas últimas 4 semanas (4 treinos); intervalo típico de 7 dias; 18 de 18 séries previstas nos últimos 6 treinos.')
  })

  it('superou no último treino; sem registro = null', () => {
    const sessions = oneRm(SUPINO, [100, 101])
    const f = exerciseFacts({ sessions, library: lib, events: [], workouts }, 'supino', T0 + 10 * DAY)!
    expect(exerciseFactLines(f)).toContain('- Sessões sem superar a melhor marca: 0 (superou no último treino).')
    expect(exerciseFacts({ sessions: [], library: lib, events: [], workouts }, 'supino', T0)).toBeNull()
  })
})
