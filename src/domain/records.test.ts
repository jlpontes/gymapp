import { describe, expect, it } from 'vitest'
import { blankExercise } from '../data/seed'
import { e1rm, exerciseLogs, exerciseRecords, headlineEvents, logSetsText, recordChange, recordShort, recordText, recordsList, sessionRecord, type ExerciseRecords } from './records'
import { prEvents } from './signals'
import type { Exercise, ExerciseLog, LibraryExercise, Session, SetLog } from '../types'

const DAY = 86_400_000
const T0 = new Date(2026, 0, 5, 9).getTime()

const SUPINO = blankExercise({ id: 'supino', name: 'Supino', equipment: 'dumbbell' })
const LEG = blankExercise({ id: 'leg', name: 'Leg Press', equipment: 'legpress', type: 'cluster', miniBlocks: [3, 3, 3] })
const ELEV = blankExercise({ id: 'elev', name: 'Elevação Lateral', equipment: 'cable', type: 'myo', repMin: 12, repMax: 15 })
const BARRA = blankExercise({ id: 'barra', name: 'Barra Fixa', equipment: 'bodyweight', increment: 0 })
const WALL = blankExercise({ id: 'wall', name: 'Wall Sit', equipment: 'bodyweight', type: 'isometric', duration: 40, sets: 2 })

/** Série feita: [carga, reps]. Cluster: reps = soma dos miniblocos (blockReps). */
type S = [number | null, number]

function log(def: Exercise, sets: S[], over: Partial<ExerciseLog> = {}): ExerciseLog {
  const toSet = ([load, reps]: S): SetLog => {
    if (def.type === 'cluster') {
      // divide as reps nos miniblocos (ex.: 9 → 3+3+3; 8 → 3+3+2)
      const blockReps = def.miniBlocks.map((_, i) => Math.max(0, Math.min(def.miniBlocks[i], reps - def.miniBlocks.slice(0, i).reduce((a, x) => a + x, 0))))
      return { load, reps: null, done: true, blocks: def.miniBlocks.map(() => true), blockReps }
    }
    return { load, reps, done: true }
  }
  return { exerciseId: def.id, def, sets: sets.map(toSet), rir: null, ...over }
}

let n = 0
function session(ts: number, logs: ExerciseLog[], warmup: ExerciseLog[] = []): Session {
  n++
  return {
    id: `s${n}`,
    workoutId: 'w',
    workoutName: 'Treino',
    startedAt: ts,
    finishedAt: ts + 3600_000,
    blocks: [
      ...(warmup.length ? [{ blockId: 'aq', rest: 60, warmup: true, exercises: warmup }] : []),
      ...logs.map((l, i) => ({ blockId: `b${i}`, rest: 120, exercises: [l] })),
    ],
  }
}

/** Treinos semanais de um exercício, um por item de `days`. */
const weekly = (def: Exercise, days: S[][], start = T0) => days.map((sets, i) => session(start + i * 7 * DAY, [log(def, sets)]))
const kinds = (r: ExerciseRecords | null) => (r?.events ?? []).map((e) => `${e.kind}:${e.load ?? ''}x${e.kind === 'reps' ? e.value : (e.reps ?? '')}=${e.value}`)

describe('1RM estimado (Epley, a mesma de sempre)', () => {
  it('carga × (1 + reps ÷ 30); com 1 rep, a própria carga', () => {
    expect(e1rm(100, 1)).toBe(100)
    expect(e1rm(100, 0)).toBe(100)
    expect(e1rm(30, 5)).toBeCloseTo(35, 6)
    expect(e1rm(30, 10)).toBeCloseTo(40, 6)
    expect(e1rm(30, 15)).toBeCloseTo(45, 6)
  })
})

describe('recorde de carga', () => {
  it('só quando supera (empate não conta) e o primeiro treino não conta', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8]], [[24, 8]], [[26, 6]], [[26, 6]]]), 'supino')!
    const loads = r.events.filter((e) => e.kind === 'carga')
    expect(loads).toHaveLength(1)
    expect(loads[0]).toMatchObject({ value: 26, prev: 24, reps: 6 })
    expect(r.maxLoad).toMatchObject({ value: 26, reps: 6 })
  })

  it('halter: o valor é o de 1 halter (não dobra)', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8]], [[26, 8]]]), 'supino')!
    expect(r.maxLoad?.value).toBe(26)
    expect(r.bestE1rm.normal?.value).toBe(32.9)
  })
})

describe('recorde de reps', () => {
  it('26×6 → 26×7 → 26×8 são três recordes depois do primeiro', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8]], [[26, 6]], [[26, 7]], [[26, 8]]]), 'supino')!
    const reps = r.events.filter((e) => e.kind === 'reps')
    expect(reps.map((e) => [e.load, e.value, e.prev])).toEqual([[26, 7, 6], [26, 8, 7]])
    // o 26×6 foi recorde de carga (prioridade), não de reps
    expect(r.events.filter((e) => e.kind === 'carga').map((e) => e.value)).toEqual([26])
  })

  it('24×9 depois de 26×8 é recorde (nunca fez 9 com ≥ 24); 24×8 não é', () => {
    const base: S[][] = [[[26, 8]]]
    const yes = exerciseRecords(weekly(SUPINO, [...base, [[24, 9]]]), 'supino')!
    expect(yes.events.filter((e) => e.kind === 'reps')).toEqual([expect.objectContaining({ load: 24, value: 9, prev: 8, prevLoad: 26 })])
    const no = exerciseRecords(weekly(SUPINO, [...base, [[24, 8]]]), 'supino')!
    expect(no.events).toEqual([])
  })

  it('empate não é recorde', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[26, 8]], [[26, 8], [26, 8]]]), 'supino')!
    expect(r.events).toEqual([])
  })

  it('várias candidatas no mesmo treino: fica a de maior carga', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[26, 7], [24, 9]], [[24, 10], [26, 8]]]), 'supino')!
    expect(r.events.filter((e) => e.kind === 'reps')).toEqual([expect.objectContaining({ load: 26, value: 8, prev: 7 })])
  })
})

describe('aquecimento não conta', () => {
  it('20 reps com 10 kg no aquecimento não vira recorde nem entra na tabela', () => {
    const list = [
      session(T0, [log(SUPINO, [[24, 8]])]),
      session(T0 + 7 * DAY, [log(SUPINO, [[24, 8]])], [log(SUPINO, [[10, 20], [30, 1]])]),
    ]
    const r = exerciseRecords(list, 'supino')!
    expect(r.events).toEqual([])
    expect(r.maxLoad?.value).toBe(24)
    expect(r.byLoad.normal).toEqual([expect.objectContaining({ load: 24, reps: 8 })])
  })

  it('exercício que só aparece no aquecimento: sem recordes, mas o histórico mostra os treinos', () => {
    const list = [0, 1, 2].map((i) => session(T0 + i * 7 * DAY, [], [log(WALL, [[null, 0], [null, 0]])]))
    const r = exerciseRecords(list, 'wall')
    expect(r?.longestHold).toBeUndefined()
    expect(r?.events ?? []).toEqual([])
    expect(exerciseLogs(list, 'wall').map((l) => l.warmup)).toEqual([true, true, true])
  })
})

describe('Myo-Reps: só a ativação', () => {
  it('mini-séries nunca geram recorde', () => {
    const r = exerciseRecords(weekly(ELEV, [[[10, 15], [10, 5], [10, 5]], [[10, 14], [10, 6], [10, 30]]]), 'elev')!
    expect(r.events).toEqual([])
    expect(r.mostReps).toMatchObject({ reps: 15, load: 10 })
    expect(r.byLoad.normal).toEqual([expect.objectContaining({ load: 10, reps: 15 })])
  })
})

describe('Cluster: mesma conta de hoje, comparada só com Cluster', () => {
  it('reps somadas dos miniblocos (3+3+2 = 8)', () => {
    const r = exerciseRecords(weekly(LEG, [[[100, 9]], [[100, 8]]]), 'leg')!
    expect(r.bestE1rm.cluster).toMatchObject({ value: 130, load: 100, reps: 9 })
  })

  it('trocar Tradicional → Cluster não gera recorde falso de 1RM nem de reps', () => {
    const trad: Exercise = { ...LEG, type: 'traditional' }
    const list = [
      ...weekly(trad, [[[100, 6]], [[100, 6]]]),
      ...weekly(LEG, [[[100, 9]], [[100, 9]]], T0 + 14 * DAY),
    ]
    const r = exerciseRecords(list, 'leg')!
    expect(r.events).toEqual([])
    expect(r.bestE1rm.normal?.value).toBe(120)
    expect(r.bestE1rm.cluster?.value).toBe(130)
    // e o próximo Cluster melhor é recorde, comparado com o Cluster anterior
    const more = exerciseRecords([...list, ...weekly(LEG, [[[105, 9]]], T0 + 28 * DAY)], 'leg')!
    expect(more.events.map((e) => e.kind)).toEqual(['carga', '1RM'])
    expect(more.events[1]).toMatchObject({ prev: 130, value: 136.5, family: 'cluster' })
  })

  it('série de Cluster não concluída não conta', () => {
    const l = log(LEG, [[120, 9]])
    l.sets[0].done = false
    const r = exerciseRecords([...weekly(LEG, [[[100, 9]]]), session(T0 + 7 * DAY, [l])], 'leg')!
    expect(r.maxLoad?.value).toBe(100)
  })
})

describe('peso do corpo', () => {
  it('sem carga: recorde de reps, sem 1RM', () => {
    const r = exerciseRecords(weekly(BARRA, [[[null, 8], [null, 7]], [[null, 9]], [[null, 9]]]), 'barra')!
    expect(r.events).toEqual([expect.objectContaining({ kind: 'reps', load: 0, value: 9, prev: 8 })])
    expect(r.bestE1rm).toEqual({})
    expect(r.maxLoad).toBeUndefined()
    expect(r.mostReps).toMatchObject({ reps: 9, load: 0 })
    expect(recordText(r.events[0])).toBe('Recorde de reps: 9 reps (antes 8)')
  })

  it('com lastro: vale como carga', () => {
    const r = exerciseRecords(weekly(BARRA, [[[null, 10]], [[5, 6]], [[7.5, 5]]]), 'barra')!
    expect(kinds(r)).toEqual(['carga:x6=5', 'carga:x5=7.5'])
    expect(r.bestE1rm).toEqual({})
  })

  it('aparece no histórico do exercício (antes ficava "Ainda sem registros")', () => {
    const list = weekly(BARRA, [[[null, 8]], [[null, 9]]])
    expect(exerciseLogs(list, 'barra')).toHaveLength(2)
  })
})

describe('isometria', () => {
  it('maior duração completada (a da ficha), sem comemoração', () => {
    const list = [
      session(T0, [log(WALL, [[null, 0], [null, 0]])]),
      session(T0 + 7 * DAY, [log({ ...WALL, duration: 45 }, [[null, 0]])]),
    ]
    const r = exerciseRecords(list, 'wall')!
    expect(r.longestHold).toMatchObject({ value: 45, ts: T0 + 7 * DAY })
    expect(r.events).toEqual([expect.objectContaining({ kind: 'duracao', value: 45, prev: 40 })])
    expect(headlineEvents(r.events)).toEqual([])
    expect(prEvents(list, 'wall', 'Wall Sit')).toEqual([])
    expect(exerciseLogs(list, 'wall')).toHaveLength(2)
  })
})

describe('volume do exercício (só na tela do exercício)', () => {
  it('carga × reps de todas as séries do treino; o halter dobra na tela', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8], [24, 8]], [[26, 6]]]), 'supino')!
    expect(r.volume).toMatchObject({ value: 384, ts: T0 })
    expect(r.events.some((e) => e.kind === ('volume' as never))).toBe(false)
  })
})

describe('prioridade e textos', () => {
  it('um recorde por exercício no treino: carga > reps > 1RM', () => {
    // 2º treino: carga nova (28) e também reps (26×9) e 1RM
    const list = weekly(SUPINO, [[[26, 8]], [[28, 5], [26, 9]]])
    const r = exerciseRecords(list, 'supino')!
    expect(r.events.map((e) => e.kind)).toEqual(['carga', 'reps', '1RM'])
    expect(headlineEvents(r.events).map((e) => e.kind)).toEqual(['carga'])
    expect(sessionRecord(list, list[1].id, 'supino')?.kind).toBe('carga')
    expect(sessionRecord(list, list[0].id, 'supino')).toBeUndefined()
    // reps e 1RM no mesmo dia: fica o de reps
    const list2 = weekly(SUPINO, [[[26, 8]], [[26, 9]]])
    expect(headlineEvents(exerciseRecords(list2, 'supino')!.events).map((e) => e.kind)).toEqual(['reps'])
  })

  it('textos do resumo do treino', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8]], [[26, 7]], [[26, 8]], [[26, 8], [25, 10]]]), 'supino')!
    const carga = r.events.find((e) => e.kind === 'carga')!
    const [reps, other] = r.events.filter((e) => e.kind === 'reps')
    expect(recordText(carga)).toBe('Recorde de carga: 26 kg (antes 24 kg)')
    expect(recordText(carga, { spoken: true })).toBe('Recorde de carga: 26 quilos, antes 24')
    expect(recordText(reps)).toBe('Recorde de reps: 26 kg × 8 (antes × 7)')
    expect(recordText(other)).toBe('Recorde de reps: 25 kg × 10 (antes × 8 com 26 kg)')
    const rm = r.events.find((e) => e.kind === '1RM')!
    expect(recordText(rm)).toMatch(/^Recorde de 1RM est\.: \d+(,\d)? kg \(antes \d+(,\d)? kg\)$/)
  })

  it('prEvents (Linha do tempo e relatórios) usa as mesmas regras', () => {
    const list = weekly(SUPINO, [[[24, 8]], [[26, 6]], [[26, 7]]])
    expect(prEvents(list, 'supino', 'Supino').map((p) => [p.kind, p.value])).toEqual([['carga', 26], ['reps', 7]])
  })
})

describe('histórico de recordes (tela do exercício)', () => {
  it('uma linha por recorde: antes → depois', () => {
    const r = exerciseRecords(weekly(SUPINO, [[[24, 8]], [[26, 7]], [[26, 8]]]), 'supino')!
    expect(r.events.map(recordChange)).toEqual(['Carga 24 → 26 kg', '1RM est. 30,4 → 32,1 kg', 'Reps com 26 kg: 7 → 8', '1RM est. 32,1 → 32,9 kg'])
    const b = exerciseRecords(weekly(BARRA, [[[null, 8]], [[null, 9]], [[5, 6]]]), 'barra')!
    expect(b.events.map(recordChange)).toEqual(['Reps: 8 → 9', 'Carga peso do corpo → 5 kg'])
    expect(recordShort(b.events[0])).toBe('9 reps')
    const leg = exerciseRecords(weekly(LEG, [[[100, 9]], [[100, 9], [105, 9]]]), 'leg')!
    expect(leg.events.map(recordChange)).toEqual(['Carga 100 → 105 kg', '1RM est. 130 → 136,5 kg (Cluster)'])
  })

  it('séries de cada treino, também sem carga e na isometria', () => {
    expect(logSetsText(log(SUPINO, [[24, 8], [24, 7]]))).toBe('24 kg × 8, 7')
    expect(logSetsText(log(SUPINO, [[24, 8], [22, 9]]))).toBe('24×8, 22×9')
    expect(logSetsText(log(BARRA, [[null, 8], [null, 7]]))).toBe('8, 7 reps')
    expect(logSetsText(log(WALL, [[null, 0], [null, 0]]))).toBe('40 s × 2')
    expect(logSetsText(log(LEG, [[100, 9], [100, 8]]))).toBe('100 kg × 9, 8')
  })
})

describe('lista de recordes', () => {
  const lib = (e: Exercise, archived = false): LibraryExercise => ({ id: e.id, name: e.name, equipment: e.equipment, muscle: 'chest', secondary: [], perSide: e.equipment === 'dumbbell', archived })

  it('mais recente primeiro, arquivados no fim, "novo" nos últimos 30 dias', () => {
    const list = [
      ...weekly(SUPINO, [[[24, 8]], [[26, 8]]]),
      ...weekly(BARRA, [[[null, 8]], [[null, 10]]], T0 + 60 * DAY),
      ...weekly(LEG, [[[100, 9]], [[110, 9]]], T0 + 90 * DAY),
    ]
    const now = T0 + 100 * DAY
    const items = recordsList(list, [lib(SUPINO), lib(BARRA), lib(LEG, true)], now)
    expect(items.map((i) => [i.id, i.isNew, i.archived])).toEqual([
      ['barra', false, false],
      ['supino', false, false],
      ['leg', true, true],
    ])
    expect(items[1].maxLoad?.value).toBe(26)
  })

  it('exercício sem nenhum treino não aparece', () => {
    expect(recordsList([], [lib(SUPINO)], T0)).toEqual([])
  })
})

/* ---------- propriedade: acrescentar um treino nunca diminui um recorde ---------- */

/** Gerador pseudoaleatório com semente (resultado repetível). */
function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

const DEFS = [SUPINO, LEG, ELEV, BARRA, WALL, { ...LEG, type: 'traditional' as const }, { ...WALL, duration: 50 }]

function randomSession(rand: () => number, ts: number): Session {
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)]
  const logs = Array.from({ length: 1 + Math.floor(rand() * 4) }, () => {
    const def = pick(DEFS)
    const sets: S[] = Array.from({ length: 1 + Math.floor(rand() * 4) }, () => [
      def.equipment === 'bodyweight' && rand() < 0.6 ? null : Math.round(rand() * 40) * 2.5,
      Math.floor(rand() * 16),
    ])
    const l = log(def, sets)
    // algumas séries não marcadas, pausas, trocas de exercício só no dia
    for (const x of l.sets) if (rand() < 0.15) x.done = false
    if (rand() < 0.1) l.substitutedFrom = { id: 'x', name: 'Outro' }
    return l
  })
  const warm = rand() < 0.3 ? [log(pick(DEFS), [[Math.round(rand() * 60), Math.floor(rand() * 25)]])] : []
  return session(ts, logs, warm)
}

/** Todos os valores "recorde" de um exercício, para comparar antes e depois. */
function snapshot(r: ExerciseRecords | null) {
  if (!r) return null
  const byLoad = (f: 'normal' | 'cluster') => new Map((r.byLoad[f] ?? []).map((b) => [b.load, b.reps]))
  return {
    maxLoad: r.maxLoad?.value ?? -Infinity,
    normal: r.bestE1rm.normal?.value ?? -Infinity,
    cluster: r.bestE1rm.cluster?.value ?? -Infinity,
    reps: r.mostReps?.reps ?? -Infinity,
    volume: r.volume?.value ?? -Infinity,
    hold: r.longestHold?.value ?? -Infinity,
    byLoad: { normal: byLoad('normal'), cluster: byLoad('cluster') },
  }
}

describe('propriedade: acrescentar um treino nunca diminui um recorde', () => {
  it('300 históricos aleatórios (pausas, aquecimento, séries não feitas, troca de tipo)', () => {
    for (let seed = 1; seed <= 300; seed++) {
      const rand = rng(seed)
      const list: Session[] = []
      let ts = T0
      for (let i = 0; i < 25; i++) {
        ts += (rand() < 0.1 ? 20 + rand() * 40 : 1 + rand() * 6) * DAY // às vezes uma pausa longa
        list.push(randomSession(rand, ts))
      }
      // treino novo no fim, ou um treino antigo que faltava (no meio)
      const extra = randomSession(rand, rand() < 0.5 ? ts + 3 * DAY : T0 + rand() * (ts - T0))
      const after = [...list, extra]
      for (const def of DEFS) {
        const a = snapshot(exerciseRecords(list, def.id))
        const b = snapshot(exerciseRecords(after, def.id))
        if (!a) continue
        expect(b).not.toBeNull()
        for (const k of ['maxLoad', 'normal', 'cluster', 'reps', 'volume', 'hold'] as const) expect(b![k]).toBeGreaterThanOrEqual(a[k])
        // a fronteira de reps: para cada carga, o melhor nunca cai (ou passa a ser dominado por uma carga maior)
        for (const f of ['normal', 'cluster'] as const)
          for (const [load, reps] of a.byLoad[f]) {
            const best = Math.max(...[...b!.byLoad[f]].filter(([l]) => l >= load).map(([, r]) => r))
            expect(best).toBeGreaterThanOrEqual(reps)
          }
        // e todo evento de recorde supera o anterior
        for (const e of exerciseRecords(after, def.id)!.events) expect(e.value).toBeGreaterThan(e.prev)
      }
    }
  })

  it('caso fixo: 26×8, pausa de 5 semanas, volta com 20×8 → recorde continua 26×8', () => {
    const list = [...weekly(SUPINO, [[[24, 8]], [[26, 8]]]), session(T0 + 7 * DAY + 35 * DAY, [log(SUPINO, [[20, 8]])])]
    const r = exerciseRecords(list, 'supino')!
    expect(r.maxLoad).toMatchObject({ value: 26, reps: 8 })
    expect(r.events.every((e) => e.ts <= T0 + 7 * DAY)).toBe(true)
  })
})

describe('desempenho', () => {
  it('5 anos (≈ 780 treinos, ≈ 19 mil séries): todos os recordes de uma vez, e depois do cache, na hora', () => {
    const rand = rng(42)
    const defs = Array.from({ length: 24 }, (_, i) => blankExercise({ id: `ex${i}`, name: `Ex ${i}`, type: i % 6 === 0 ? 'cluster' : 'traditional' }))
    const list: Session[] = []
    for (let i = 0; i < 780; i++) {
      const day = defs.slice((i % 4) * 6, (i % 4) * 6 + 6)
      list.push(session(T0 + i * 2.3 * DAY, day.map((d) => log(d, Array.from({ length: 4 }, () => [20 + Math.round(rand() * 40), 4 + Math.floor(rand() * 9)] as S)))))
    }
    const sets = list.reduce((a, s) => a + s.blocks.reduce((b, x) => b + x.exercises.reduce((c, e) => c + e.sets.length, 0), 0), 0)
    expect(sets).toBeGreaterThan(18_000)
    const t0 = performance.now()
    const all = defs.map((d) => exerciseRecords(list, d.id))
    const first = performance.now() - t0
    const t1 = performance.now()
    defs.forEach((d) => exerciseRecords(list, d.id))
    const cached = performance.now() - t1
    expect(all.every((r) => r && r.maxLoad)).toBe(true)
    expect(all.reduce((a, r) => a + r!.events.length, 0)).toBeGreaterThan(100)
    // folga para máquinas lentas do CI; no Mac fica bem abaixo
    expect(first).toBeLessThan(250)
    expect(cached).toBeLessThan(25)
  })
})
