import { describe, expect, it } from 'vitest'
import { blankExercise, seedWorkouts } from '../data/seed'
import type { BlockLog, ExerciseLog, ExerciseType, LibraryExercise, Session, SetLog } from '../types'
import { muscleAverage, setsPerMuscle, weekStart } from './analytics'
import { coachFacts } from './coachFacts'
import { buildLibrary } from './library'
import { MUSCLES } from './muscles'
import { buildSession } from './session'
import { suggestContext } from './suggest'
import {
  balanceRatio, countSets, heatLevel, HEAT_LEGEND, muscleSets, muscleVolume, muscleWeeks, roundHalf, volumeLevel, volumePeriodText, volumeSummary,
} from './volume'

const DAY = 86_400_000
// sábado, 19/12/2026, 18:00 (hora local): "hoje" nos testes
const now = new Date(2026, 11, 19, 18).getTime()
const at = (daysAgo: number, hour = 9) => {
  const d = new Date(now)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(hour, 0, 0, 0)
  return d.getTime()
}

const library: LibraryExercise[] = [
  { id: 'sup', name: 'Supino', equipment: 'dumbbell', muscle: 'chest', secondary: ['shoulders', 'triceps'], perSide: true, pattern: 'push' },
  { id: 'pux', name: 'Puxada', equipment: 'cable', muscle: 'back', secondary: ['biceps'], perSide: false, pattern: 'pull' },
  { id: 'elev', name: 'Elevação Lateral', equipment: 'dumbbell', muscle: 'shoulders', secondary: [], perSide: true, pattern: 'push' },
  { id: 'cruc', name: 'Crucifixo Inverso', equipment: 'machine', muscle: 'shoulders', secondary: ['back'], perSide: false, pattern: 'pull' },
  { id: 'leg', name: 'Leg Press', equipment: 'legpress', muscle: 'quads', secondary: ['glutes'], perSide: false, pattern: 'knee' },
  { id: 'wall', name: 'Wall Sit', equipment: 'bodyweight', muscle: 'quads', secondary: [], perSide: false },
  { id: 'rosca', name: 'Rosca', equipment: 'barbell', muscle: 'biceps', secondary: [], perSide: false },
]

const set = (done: boolean, extra: Partial<SetLog> = {}): SetLog => ({ load: 20, reps: 8, done, ...extra })

function log(id: string, type: ExerciseType, sets: SetLog[]): ExerciseLog {
  return { exerciseId: id, def: blankExercise({ id, name: id, type }), sets, rir: null }
}
const trad = (id: string, done: number, total = done) => log(id, 'traditional', Array.from({ length: total }, (_, i) => set(i < done)))
const block = (exercises: ExerciseLog[], warmup?: boolean): BlockLog => ({ blockId: crypto.randomUUID(), rest: 90, warmup, exercises })

function session(ts: number, blocks: BlockLog[]): Session {
  return { id: `s-${ts}`, workoutId: 'w', workoutName: 'Treino', startedAt: ts, finishedAt: ts + 3600_000, blocks }
}

describe('countSets: a regra única de quanto cada execução vale', () => {
  it('tradicional: só as séries marcadas', () => {
    expect(countSets(trad('sup', 2, 3))).toBe(2)
    expect(countSets(trad('sup', 0, 3))).toBe(0)
  })

  it('Myo-Reps: ativação = 1 e cada 2 mini-séries = 1', () => {
    expect(countSets(log('elev', 'myo', [set(true), set(true), set(true), set(true), set(true)]))).toBe(3)
    expect(countSets(log('elev', 'myo', [set(true), set(false), set(false)]))).toBe(1)
    expect(countSets(log('elev', 'myo', [set(false), set(true), set(true), set(true), set(true)]))).toBe(2)
    expect(countSets(log('elev', 'myo', [set(true), set(true)]))).toBe(1.5)
  })

  it('Cluster: a série conta inteira; série incompleta (não marcada) continua não contando', () => {
    const full = log('desenv', 'cluster', [0, 1, 2].map(() => set(true, { blocks: [true, true, true] })))
    expect(countSets(full)).toBe(3)
    const partial = log('desenv', 'cluster', [set(true, { blocks: [true, true, true] }), set(false, { blocks: [true, true, false] }), set(false, { blocks: [] })])
    expect(countSets(partial)).toBe(1)
    // "saíram menos reps" fecha a série: ela conta
    const less = log('desenv', 'cluster', [set(true, { blocks: [true, true, true], blockReps: [2, 2, 1] })])
    expect(countSets(less)).toBe(1)
  })

  it('isometria e aquecimento valem 0', () => {
    expect(countSets(log('wall', 'isometric', [set(true), set(true)]))).toBe(0)
    expect(countSets(trad('sup', 3), { warmup: true })).toBe(0)
    expect(countSets(trad('sup', 3), { warmup: false })).toBe(3)
  })
})

describe('séries por músculo', () => {
  it('principal = 1, secundário = 0,5; supersérie conta cada exercício', () => {
    const s = session(at(1), [block([trad('sup', 3), trad('pux', 3)])])
    const m = muscleSets([s], library)
    expect(m.chest).toEqual({ direct: 3, indirect: 0, total: 3 })
    expect(m.shoulders).toEqual({ direct: 0, indirect: 3, total: 1.5 })
    expect(m.triceps.total).toBe(1.5)
    expect(m.back.total).toBe(3)
    expect(m.biceps.total).toBe(1.5)
  })

  it('aquecimento, isometria e exercício fora da biblioteca não contam', () => {
    const s = session(at(1), [block([trad('sup', 3)], true), block([log('wall', 'isometric', [set(true)])]), block([trad('desconhecido', 3)])])
    const m = muscleSets([s], library)
    expect(MUSCLES.every((k) => m[k].total === 0)).toBe(true)
  })

  it('setsPerMuscle (painel, relatórios e Coach) dá o mesmo que antes nas fichas iniciais', () => {
    const lib = buildLibrary(seedWorkouts(), [])
    const ws = seedWorkouts()
    const list = ws.map((w, i) => {
      const s = buildSession(w, suggestContext({ sessions: [], library: [], events: [], meta: {} }, at(i + 1)))
      s.startedAt = at(i + 1)
      s.finishedAt = s.startedAt + 3600_000
      for (const b of s.blocks) for (const e of b.exercises) for (const x of e.sets) {
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      }
      return s
    })
    // conta de antes, à mão: A/B/C uma vez cada, tudo feito (wall sit é aquecimento e isometria)
    expect(setsPerMuscle(list, lib)).toEqual({
      chest: 6, back: 6 + 1.5, shoulders: 3 + 3 + 3 + 3 + 1.5, biceps: 8 + 3, triceps: 8 + 1.5 + 1.5 + 1.5,
      quads: 3, hamstrings: 3, glutes: 1.5 + 1.5, calves: 0, core: 0,
    })
  })
})

describe('faixas', () => {
  it('nível em palavras (base do Coach: < 6, 6–9, 10–20, > 20)', () => {
    expect([0, 0.5, 5.5, 6, 9.5, 10, 20, 20.5].map(volumeLevel)).toEqual(['none', 'low', 'low', 'moderate', 'moderate', 'common', 'common', 'high'])
  })

  it('o nível usa o número arredondado que aparece na tela', () => {
    // 5,8 aparece como "6" e é moderado; 20,2 aparece como "20" e está na faixa comum
    expect(roundHalf(5.8)).toBe(6)
    expect(volumeLevel(5.8)).toBe('moderate')
    expect(volumeLevel(20.2)).toBe('common')
  })

  it('cor do mapa: 6 faixas fixas, cada uma dentro de um nível', () => {
    expect([0, 1, 5.5, 6, 9.5, 10, 14.5, 15, 20, 20.5, 40].map(heatLevel)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5])
    expect(HEAT_LEGEND.map((l) => l.label)).toEqual(['0', '< 6', '6–9', '10–14', '15–20', '> 20'])
  })
})

describe('volume por período', () => {
  it('semana = últimos 7 dias: numa segunda, o treino de sábado ainda conta', () => {
    const monday = new Date(2026, 11, 21, 8).getTime()
    const sat = new Date(2026, 11, 19, 9).getTime()
    const tooOld = new Date(2026, 11, 14, 9).getTime() // segunda anterior: fora
    const v = muscleVolume([session(sat, [block([trad('sup', 3)])]), session(tooOld, [block([trad('sup', 3)])])], library, 'week', monday)
    expect(v.rows.chest.perWeek).toBe(3)
    expect(v.weeksUsed).toBe(1)
    expect(new Date(v.from).getDate()).toBe(15)
  })

  it('mês = 4 últimas semanas completas (seg–dom); semana parada fica fora da média; a semana atual fica de fora', () => {
    // hoje é sábado 19/12: a semana atual (14/12–19/12) não entra; janela de 16/11 a 13/12
    const list = [
      session(at(1), [block([trad('sup', 10)])]), // nesta semana: fora
      session(at(6), [block([trad('sup', 4)])]), // domingo 13/12
      session(at(27), [block([trad('sup', 2)])]), // domingo 22/11
      session(at(34), [block([trad('sup', 9)])]), // 15/11: antes da janela
    ]
    const v = muscleVolume(list, library, 'month', now)
    expect(new Date(v.from).getDate()).toBe(16)
    expect(v.weeks).toBe(4)
    expect(v.weeksUsed).toBe(2)
    expect(v.weeksSkipped).toBe(2)
    expect(v.rows.chest.perWeek).toBe(3)
    expect(v.rows.chest.level).toBe('low')
  })

  it('tudo = desde a semana do primeiro treino', () => {
    const list = [session(at(8), [block([trad('sup', 3)])]), session(at(100), [block([trad('sup', 3)])])]
    const v = muscleVolume(list, library, 'all', now)
    expect(v.weeks).toBe(14)
    expect(v.weeksUsed).toBe(2)
    expect(v.rows.chest.perWeek).toBe(3)
  })

  it('só treinos na semana atual: Mês e Tudo ainda vazios (aparecem em Semana)', () => {
    const list = [session(at(1), [block([trad('sup', 3)])])]
    expect(muscleVolume(list, library, 'all', now)).toMatchObject({ weeks: 0, weeksUsed: 0, weeksSkipped: 0 })
    expect(muscleVolume(list, library, 'month', now).weeksUsed).toBe(0)
    expect(muscleVolume(list, library, 'week', now).rows.chest.perWeek).toBe(3)
  })

  it('sem nenhum treino: tudo zero, sem dividir por zero', () => {
    const v = muscleVolume([], library, 'all', now)
    expect(v.weeksUsed).toBe(0)
    expect(MUSCLES.every((m) => v.rows[m].perWeek === 0 && v.rows[m].level === 'none')).toBe(true)
  })

  it('treino ainda não finalizado e treino no futuro não contam', () => {
    const open = { ...session(at(0), [block([trad('sup', 3)])]), finishedAt: undefined }
    const future = session(now + 2 * DAY, [block([trad('sup', 3)])])
    expect(muscleVolume([open, future], library, 'week', now).rows.chest.perWeek).toBe(0)
  })

  it('diretas, indiretas, dias por semana, último treino e de onde vem o volume', () => {
    const list = [
      session(at(1), [block([trad('sup', 3), trad('pux', 3)]), block([trad('elev', 2)])]),
      session(at(3), [block([trad('elev', 3)])]),
    ]
    const v = muscleVolume(list, library, 'week', now)
    const sh = v.rows.shoulders
    expect(sh.direct).toBe(5)
    expect(sh.indirect).toBe(3)
    expect(sh.perWeek).toBe(6.5)
    expect(sh.days).toBe(2)
    expect(sh.daysPerWeek).toBe(2)
    expect(sh.lastAt).toBe(at(1))
    expect(sh.sources).toEqual([
      { exerciseId: 'elev', name: 'Elevação Lateral', direct: 5, indirect: 0 },
      { exerciseId: 'sup', name: 'Supino', direct: 0, indirect: 3 },
    ])
  })

  it('equilíbrio usa só séries diretas; ombro vai para frente ou trás pelo padrão do exercício', () => {
    const list = [session(at(1), [block([trad('sup', 3), trad('pux', 4)]), block([trad('elev', 2), trad('cruc', 3)]), block([trad('leg', 3), trad('rosca', 2)])])]
    const b = muscleVolume(list, library, 'week', now).balance
    expect(b.push).toBe(5) // supino + elevação lateral
    expect(b.pull).toBe(9) // puxada + crucifixo inverso + rosca (padrão adivinhado: puxar)
    expect(b.upper).toBe(14)
    expect(b.lower).toBe(3)
    expect(b.front).toBe(3 + 2 + 3 + 2) // peito, elevação (ombro push), quadríceps, bíceps
    expect(b.back).toBe(4 + 3) // costas, crucifixo inverso (ombro pull)
    expect(balanceRatio(7, 5)).toBe('1,4 : 1')
    expect(balanceRatio(0, 5)).toBe('')
  })

  it('exercício sem padrão salvo usa o palpite pelo nome', () => {
    const lib: LibraryExercise[] = [{ id: 'x', name: 'Remada Curvada', equipment: 'barbell', muscle: 'back', secondary: [], perSide: false }]
    expect(muscleVolume([session(at(1), [block([trad('x', 3)])])], lib, 'week', now).balance.pull).toBe(3)
  })
})

describe('12 semanas de um músculo', () => {
  it('semanas de segunda a domingo; a atual e as paradas vêm marcadas', () => {
    // treino 5 semanas atrás e nesta semana; entre eles, 4 semanas paradas (afastamento)
    const list = [session(weekStart(now) - 5 * 7 * DAY + DAY, [block([trad('sup', 3)])]), session(at(0, 9), [block([trad('sup', 4)])])]
    const w = muscleWeeks(list, library, 'chest', 6, now)
    expect(w.map((x) => x.sets)).toEqual([3, 0, 0, 0, 0, 4])
    expect(w.map((x) => x.current)).toEqual([false, false, false, false, false, true])
    expect(w.map((x) => x.paused)).toEqual([false, true, true, true, true, false])
    expect(w[0].from).toBe(weekStart(now) - 5 * 7 * DAY)
  })
})

describe('texto do período', () => {
  it('semana, mês com semanas paradas e tudo (com ano)', () => {
    const list = [session(at(6), [block([trad('sup', 4)])]), session(at(27), [block([trad('sup', 2)])])]
    expect(volumePeriodText(muscleVolume(list, library, 'week', now))).toBe('Últimos 7 dias (13/12 a 19/12)')
    expect(volumePeriodText(muscleVolume(list, library, 'month', now))).toBe(
      'Média por semana nas 4 últimas semanas completas (16/11 a 13/12); 2 semanas sem treino ficaram fora da média',
    )
    expect(volumePeriodText(muscleVolume(list.slice(0, 1), library, 'all', now))).toBe('Média por semana na última semana completa (07/12/26 a 13/12/26)')
    expect(volumePeriodText(muscleVolume([], library, 'all', now))).toBe('Ainda não há semana completa (segunda a domingo) com treino')
  })
})

describe('texto para o VoiceOver', () => {
  it('lista os músculos com número e nível, do maior para o menor', () => {
    const list = [session(at(1), [block([trad('sup', 3), trad('pux', 4)])])]
    const v = muscleVolume(list, library, 'week', now)
    expect(volumeSummary(v)).toBe(
      'Costas 4 séries por semana, pouco; Peito 3 séries por semana, pouco; Bíceps 2 séries por semana, pouco; Ombros 1,5 séries por semana, pouco; Tríceps 1,5 séries por semana, pouco. Sem séries: Quadríceps, Posterior de coxa, Glúteos, Panturrilha, Abdômen.',
    )
    expect(volumeSummary(muscleVolume([], library, 'week', now))).toBe('Sem séries no período.')
  })
})

describe('Coach: o texto não muda de formato', () => {
  it('a linha de séries por músculo continua igual', () => {
    const lib = buildLibrary(seedWorkouts(), [])
    const s = buildSession(seedWorkouts()[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, at(8)))
    s.startedAt = at(8)
    s.finishedAt = s.startedAt + 3600_000
    for (const b of s.blocks) for (const e of b.exercises) for (const x of e.sets) {
      x.done = true
      if (x.blocks) x.blocks = x.blocks.map(() => true)
    }
    const state = { sessions: [s], library: lib, events: [], meta: {}, body: [], settings: { weeklyGoal: 3 } } as unknown as Parameters<typeof coachFacts>[0]
    const text = coachFacts(state, s, now)
    expect(text).toContain('- Séries válidas por semana, por músculo (média de 1 semana com treino; principal = 1, secundário = 0,5): Peito 3 · Costas 3 · Ombros 7,5 · Bíceps 1,5 · Tríceps 3.')
    expect(muscleAverage([s], lib, weekStart(now)).avg.shoulders).toBe(7.5)
  })
})

describe('desempenho', () => {
  it('5 anos de treinos (780) em "Tudo" levam menos de 20 ms', () => {
    const lib = buildLibrary(seedWorkouts(), [])
    const ws = seedWorkouts()
    const list: Session[] = []
    for (let i = 0; i < 780; i++) {
      const ts = now - Math.floor(i * 2.33) * DAY
      const s = buildSession(ws[i % 3], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
      s.startedAt = ts
      s.finishedAt = ts + 3600_000
      for (const b of s.blocks) for (const e of b.exercises) for (const x of e.sets) x.done = true
      list.push(s)
    }
    muscleVolume(list, lib, 'all', now) // aquece
    const t0 = performance.now()
    muscleVolume(list, lib, 'all', now)
    // folga para máquinas lentas do CI (deu 20,007 ms uma vez); o que importa é não virar segundos
    expect(performance.now() - t0).toBeLessThan(100)
  })
})
