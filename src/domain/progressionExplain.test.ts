import { describe, expect, it } from 'vitest'
import sampleText from '../../e2e/amostra/amostra-12-semanas.json?raw'
import { parseBackupText } from '../lib/backup'
import { emptySets, finishedSessions, metGoal } from '../lib/progress'
import { seedWorkouts } from '../data/seed'
import type { AppState, DayCheckIn, Exercise, ExerciseLog, Session } from '../types'
import { buildLibrary } from './library'
import { buildSession } from './session'
import { suggestContext, suggestLoad } from './suggest'
import { gapText, goalGap, goalShort, goalText, nextLabel, nextLoad, previewCounts, previewSummary, previewWorkout } from './progressionExplain'

/** 12 semanas de exemplo (as mesmas das capturas e do e2e): A/B/C, Cluster, Myo, isometria e pausa de 3 semanas. */
const sample: AppState = parseBackupText(sampleText).state
const defs: Exercise[] = sample.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises))
/** Datas em que o motor é consultado: o começo de cada treino do exemplo e o dia seguinte ao último. */
const chrono = [...finishedSessions(sample.sessions)].reverse()
const moments = [...chrono.map((s) => s.startedAt), new Date('2026-12-15T09:00:00-03:00').getTime()]
const ctxAt = (now: number) =>
  suggestContext({ ...sample, sessions: sample.sessions.filter((s) => s.finishedAt != null && s.startedAt < now) }, now)

describe('regra de ouro: as regras de progressão não mudaram', () => {
  it('o motor sugere exatamente as mesmas cargas de antes para as 12 semanas de exemplo', () => {
    // Uma linha por exercício: o que o motor sugeria no começo de cada treino (carga + origem; "·" = sem sugestão).
    // Se este teste quebrar, alguma regra de progressão mudou: isso é decisão do dono (docs/DECISOES.md).
    const lines = defs.map((def) => {
      const seq = moments.map((now) => {
        const s = suggestLoad(def, ctxAt(now))
        return s ? `${s.load}${s.source[0]}` : '·'
      })
      return `${def.id}: ${seq.join(' ')}`
    })
    expect(lines.join('\n')).toMatchInlineSnapshot(`
      "ex-desenv-halter: · 20p 20p 20p 22p 22p 22p 24p 24p 24p 26p 26p 26p · · · 26p 26p 20r 22r 22r 22r 22r 22r 22r
      ex-supino-incl-halter: · 24p 24p 24p 26p 26p 26p 28p 28p 28p · · · 28p 28p 28p 28p 28p 22r · · · 22r 22r 22r
      ex-puxada-pronada: · 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p · · · 52.5p 52.5p 45r 42.5r 42.5r 42.5r 42.5r 42.5r 42.5r
      ex-elev-lat-polia: · · · · · · · 10p 10p 10p 12.5p 12.5p 12.5p · · · 12.5p 12.5p 7.5r 12.5p 12.5p 12.5p · · ·
      ex-wall-sit: · · · · · · · · · · · · · · · · · · · · · · · · ·
      ex-leg-press: · · 205p 205p 205p 205p 205p 205p 205p 205p 205p 210p 210p 210p · · · · 190r 190r 205r 205r 205r 205r 205r
      ex-stiff: · · · · · 62p 62p 62p 62p 62p 62p 62p 62p 62p · · · 62p 54r 54r 51r 51r 51r 51r 51r
      ex-rosca-incl: · 6s 12p 12p 12p 14p 14p 14p · · · · · · · · · · 12r 12r · · · · ·
      ex-triceps-frances: · 16s · · · 16p 16p 16p · · · · · · · · · · 14r 14r · · · 14.5r 14.5r
      ex-remada-triangulo: · 42.5s 42.5s · · · · · · 57.5p 57.5p 57.5p 60p 60p 60p 62.5p 62.5p 62.5p 52.5r 52.5r 52.5r 50r 50r 50r 52.5r
      ex-supino-maquina: · 47.5s 47.5s 52.5p 52.5p 52.5p · · · 55p 55p 55p 57.5p 57.5p 57.5p 57.5p 57.5p 57.5p 52.5r 52.5r 52.5r 55r 55r 55r 57.5r
      ex-rosca-w: · 20s 20s · · · 28p 28p 28p · · · 28p 28p 28p · · · 22r 22r 22r · · · 22r
      ex-triceps-testa: · 20s 20s · · · · · · 26p 26p 26p 28p 28p 28p 30p 30p 30p 26r 26r 26r 27r 27r 27r ·
      ex-elev-lat-halter: · 6s 6s 10p 10p 10p · · · 12p 12p 12p · · · · · · 10r 10r 10r · · · 12r
      ex-crucifixo-inv: · 22.5s 22.5s 37.5p 37.5p 37.5p · · · · · · 37.5p 37.5p 37.5p 37.5p 37.5p 37.5p 32.5r 32.5r 32.5r · · · ·"
    `)
  })
})

// ---------------------------------------------------------------------------------------------
// Explicação: o que faltou para a meta, e o que o app vai sugerir na próxima vez (e por quê)

const DAY = 86_400_000
const T0 = new Date(2026, 0, 5, 9).getTime()
const [A, B] = seedWorkouts()
const SUPINO = A.blocks[1].exercises[0] // halter, +2 kg, 3 × 6–8 (tradicional)
const ELEV_POLIA = A.blocks[2].exercises[0] // polia, Myo
const DESENV = A.blocks[0].exercises[0] // Cluster 2+2+2, RIR ≥ 1
const WALL = B.blocks[0].exercises[0] // isometria
const library = buildLibrary(seedWorkouts(), [])

const trad = (def: Exercise, load: number, reps: (number | null)[], rir: number | null = 2): ExerciseLog => ({
  exerciseId: def.id,
  def,
  rir,
  sets: reps.map((r) => ({ load, reps: r, done: r != null })),
})

let seq = 0
const sessionOf = (ts: number, ...logs: ExerciseLog[]): Session => ({
  id: `s${seq++}`, workoutId: 'w', workoutName: 'Treino', startedAt: ts, finishedAt: ts + 3600_000,
  blocks: [{ blockId: 'b', rest: 90, exercises: logs }],
})
const ctxOf = (sessions: Session[], now: number, checkin?: DayCheckIn) =>
  suggestContext({ sessions, library, events: [], meta: {} }, now, checkin)

describe('goalGap: o que faltou para a meta (mesma regra de metGoal)', () => {
  it('tradicional: faltou 1 rep na 3ª série', () => {
    const gap = goalGap(trad(SUPINO, 24, [8, 8, 7]))
    expect(gap.met).toBe(false)
    expect(gapText(gap)).toBe('faltou 1 rep na 3ª série')
  })

  it('tradicional: todas no topo da faixa → meta batida, nada faltando', () => {
    const gap = goalGap(trad(SUPINO, 24, [8, 8, 8]))
    expect(gap).toEqual({ met: true, items: [] })
  })

  it('tradicional: série não feita e várias séries curtas', () => {
    expect(gapText(goalGap(trad(SUPINO, 24, [8, 8, null])))).toBe('a 3ª série não foi feita')
    expect(gapText(goalGap(trad(SUPINO, 24, [8, 6, 7])))).toBe('faltaram 2 reps na 2ª série e 1 na 3ª')
    expect(gapText(goalGap(trad(SUPINO, 24, [6, 6, 7])))).toBe('faltaram 5 reps em 3 séries')
  })

  it('Cluster sem RIR anotado: a carga não sobe, e o motivo é dito', () => {
    const log: ExerciseLog = {
      exerciseId: DESENV.id, def: DESENV, rir: null,
      sets: emptySets(DESENV).map((s) => ({ ...s, load: 20, done: true, blocks: [true, true, true] })),
    }
    expect(metGoal(log)).toBe(false)
    expect(gapText(goalGap(log))).toBe('faltou anotar o RIR (sem ele o Cluster não sobe)')
    expect(gapText(goalGap({ ...log, rir: 0 }))).toBe('RIR 0 (precisa de 1 ou mais)')
    expect(goalGap({ ...log, rir: 1 }).met).toBe(true)
  })

  it('Cluster: minibloco com rep a menos e minibloco não feito', () => {
    const sets = emptySets(DESENV).map((s) => ({ ...s, load: 20, done: true, blocks: [true, true, true] }))
    sets[1] = { ...sets[1], blockReps: [2, 2, 1] }
    expect(gapText(goalGap({ exerciseId: DESENV.id, def: DESENV, rir: 2, sets }))).toBe('faltou 1 rep no 3º minibloco da 2ª série')
    sets[1] = { ...sets[1], blockReps: undefined, blocks: [true, false, true] }
    expect(gapText(goalGap({ exerciseId: DESENV.id, def: DESENV, rir: 2, sets }))).toBe('o 2º minibloco da 2ª série não foi feito')
  })

  it('Myo-Reps: ativação curta e mini com menos reps', () => {
    const myo = (act: number, minis: (number | null)[]): ExerciseLog => ({
      exerciseId: ELEV_POLIA.id, def: ELEV_POLIA, rir: 2,
      sets: [{ load: 10, reps: act, done: true }, ...minis.map((r) => ({ load: 10, reps: r, done: r != null }))],
    })
    expect(gapText(goalGap(myo(13, [4, 4, 4, 4])))).toBe('ativação com 13 de 15 reps')
    expect(gapText(goalGap(myo(15, [4, 4, 4, 3])))).toBe('4ª mini com 3 de 4 reps')
    expect(gapText(goalGap(myo(15, [4, 4, null, null])))).toBe('a 3ª e a 4ª minis não foram feitas')
    expect(goalGap(myo(15, [4, 4, 4, 4])).met).toBe(true)
  })

  it('isometria nunca bate meta de carga (progride por tempo)', () => {
    const log: ExerciseLog = { exerciseId: WALL.id, def: WALL, rir: null, sets: [{ load: null, reps: 40, done: true }] }
    expect(goalGap(log).met).toBe(false)
    expect(gapText(goalGap(log))).toBe('isometria progride pelo tempo')
  })

  it('coerência: goalGap(log).met é sempre igual a metGoal(log) (exemplo de 12 semanas e backups antigos)', () => {
    const fixtures = Object.values(import.meta.glob<string>('../db/fixtures/*.json', { query: '?raw', import: 'default', eager: true }))
    const all = [sample, ...fixtures.map((t) => parseBackupText(t).state)]
    let n = 0
    for (const st of all)
      for (const s of st.sessions)
        for (const b of s.blocks)
          for (const log of b.exercises) {
            n++
            const gap = goalGap(log)
            expect(gap.met, `${s.id} ${log.exerciseId}`).toBe(metGoal(log))
            if (!gap.met) expect(gapText(gap)).not.toBe('')
          }
    expect(n).toBeGreaterThan(100)
  })
})

describe('goalText e goalShort: a meta em palavras', () => {
  it('tradicional, Cluster e Myo', () => {
    expect(goalText(SUPINO)).toBe('8 reps em todas as 3 séries')
    expect(goalShort(SUPINO)).toBe('3×8')
    expect(goalText(DESENV)).toBe('todos os miniblocos (2+2+2) nas 3 séries, com RIR ≥ 1')
    expect(goalShort(DESENV)).toBe('2+2+2 nas 3 séries com RIR ≥ 1')
    expect(goalText(ELEV_POLIA)).toBe('15 reps na ativação + 4 minis de 4')
    expect(goalShort(ELEV_POLIA)).toBe('15 + 4×4')
  })
})

describe('nextLoad: o que o app vai sugerir na próxima vez, com o porquê', () => {
  it('bateu 3×8: sobe 2 kg (a mesma carga do motor)', () => {
    const sessions = [sessionOf(T0, trad(SUPINO, 24, [8, 8, 8]))]
    const ctx = ctxOf(sessions, T0 + 2 * DAY)
    const n = nextLoad(SUPINO, ctx)
    expect(n).toMatchObject({ kind: 'up', load: 26, from: 24, source: 'progress' })
    expect(n.load).toBe(suggestLoad(SUPINO, ctx)!.load)
    expect(n.why).toBe('Bateu 3×8 com 24 kg.')
    expect(n.short).toBe('bateu 3×8')
    expect(nextLabel(n)).toEqual({ symbol: '▲', spoken: 'sobe para', text: '26 kg' })
  })

  it('faltou 1 rep na 3ª série: repete a carga, sem botão de sugestão', () => {
    const sessions = [sessionOf(T0, trad(SUPINO, 24, [8, 8, 7]))]
    const ctx = ctxOf(sessions, T0 + 2 * DAY)
    expect(suggestLoad(SUPINO, ctx)).toBeNull()
    const n = nextLoad(SUPINO, ctx)
    expect(n).toMatchObject({ kind: 'same', load: 24, from: 24, source: null, suggestion: null })
    expect(n.why).toBe('Faltou 1 rep na 3ª série para subir.')
    expect(n.short).toBe('faltou 1 rep na 3ª série')
    expect(nextLabel(n)).toEqual({ symbol: '=', spoken: 'repete', text: '24 kg' })
  })

  it('série não feita ou RIR esquecido: "Não sobe: …" com o motivo', () => {
    const at = (log: ExerciseLog) => nextLoad(log.def, ctxOf([sessionOf(T0, log)], T0 + 2 * DAY))
    expect(at(trad(SUPINO, 24, [8, null, null])).why).toBe('Não sobe: a 2ª e a 3ª séries não foram feitas.')
    const cluster = (rir: number | null): ExerciseLog => ({
      exerciseId: DESENV.id, def: DESENV, rir,
      sets: emptySets(DESENV).map((s) => ({ ...s, load: 20, done: true, blocks: [true, true, true] })),
    })
    expect(at(cluster(null)).why).toBe('Faltou anotar o RIR: sem ele o Cluster não sobe.')
    expect(at(cluster(0)).why).toBe('Não sobe: RIR 0 (precisa de 1 ou mais).')
  })

  it('meta batida mas exercício sem incremento: diz por que não sobe', () => {
    const def = { ...SUPINO, increment: 0 }
    const n = nextLoad(def, ctxOf([sessionOf(T0, trad(def, 24, [8, 8, 8]))], T0 + 2 * DAY))
    expect(n.kind).toBe('same')
    expect(n.why).toBe('Meta batida, mas o exercício está sem incremento de carga na ficha.')
  })

  it('volta de pausa: carga com desconto e o motivo do motor, palavra por palavra', () => {
    const sessions = [0, 7, 14, 21].map((d) => sessionOf(T0 + d * DAY, trad(SUPINO, 26, [8, 8, 8])))
    const ctx = ctxOf(sessions, T0 + 21 * DAY + 35 * DAY) // 5 semanas parado
    const s = suggestLoad(SUPINO, ctx)!
    expect(s.source).toBe('return')
    const n = nextLoad(SUPINO, ctx)
    expect(n).toMatchObject({ kind: 'down', load: s.load, from: 26, source: 'return' })
    expect(n.why).toBe(`${s.reason}.`)
    expect(n.short).toBe('volta de pausa')
    expect(nextLabel(n).spoken).toBe('volta com')
  })

  it('dia ruim no check-in: −5% por cima, com o motivo do motor', () => {
    const sessions = [sessionOf(T0, trad(SUPINO, 24, [8, 8, 7]))]
    const ctx = ctxOf(sessions, T0 + 2 * DAY, { at: T0 + 2 * DAY, items: ['poorSleep', 'heat'] })
    const s = suggestLoad(SUPINO, ctx)!
    const n = nextLoad(SUPINO, ctx)
    expect(n).toMatchObject({ kind: 'down', load: s.load, source: 'day' })
    expect(n.short).toBe('check-in de hoje: −10%')
    expect(n.why).toBe(s.reason)
  })

  it('exercício novo: estimativa do motor (carga inicial)', () => {
    const sessions = [sessionOf(T0, trad(SUPINO, 24, [8, 8, 8]))]
    const novo = A.blocks[1].exercises[1]
    const ctx = ctxOf(sessions, T0 + 2 * DAY)
    const s = suggestLoad(novo, ctx)
    const n = nextLoad(novo, ctx)
    if (s) {
      expect(n).toMatchObject({ kind: 'start', load: s.load, from: null })
      expect(nextLabel(n).symbol).toBe('≈')
    } else expect(n).toMatchObject({ kind: 'none', load: null })
  })

  it('isometria e peso do corpo: sem carga', () => {
    const n = nextLoad(WALL, ctxOf([], T0))
    expect(n).toMatchObject({ kind: 'none', load: null, why: 'Isometria: progride pelo tempo, sem sugestão de carga.' })
  })

  it('coerência com o motor nas 12 semanas: a carga explicada é sempre a que o treino traria', () => {
    for (const now of moments) {
      const ctx = ctxAt(now)
      for (const w of sample.workouts) {
        const session = buildSession(w, ctx)
        const preview = previewWorkout(w, ctx)
        session.blocks.forEach((b, bi) =>
          b.exercises.forEach((log, ei) => {
            const p = preview[bi][ei]
            const filled = log.sets.map((x) => x.load).filter((x): x is number => x != null)
            // a prévia mostra a sugestão (botão) ou, sem ela, a carga já preenchida da última vez
            expect(p.load, `${log.exerciseId} em ${new Date(now).toISOString()}`).toBe(log.suggestion?.load ?? (filled.length ? Math.max(...filled) : null))
            expect(p.suggestion ?? undefined).toEqual(log.suggestion)
            if (p.kind === 'up') expect(p.load!).toBeGreaterThan(p.from!)
            if (p.kind === 'same' && p.from != null) expect(p.load).toBe(p.from)
          }),
        )
      }
    }
  })

  it('resumo da prévia: quantos sobem, repetem, voltam', () => {
    const ctx = ctxAt(moments.at(-1)!)
    const w = sample.workouts[0]
    const p = previewWorkout(w, ctx)
    const c = previewCounts(p)
    expect(c.up + c.same + c.down + c.start + c.none).toBe(w.blocks.reduce((n, b) => n + b.exercises.length, 0))
    expect(previewSummary({ up: 2, same: 3, down: 1, start: 0, none: 1 })).toBe('2 sobem · 3 repetem · 1 com carga menor')
    expect(previewSummary({ up: 1, same: 1, down: 0, start: 1, none: 0 })).toBe('1 sobe · 1 repete · 1 novo')
  })
})

describe('desempenho', () => {
  it('5 anos (780 treinos): prévia de uma ficha e "Próxima vez" de um treino inteiro em poucos ms', () => {
    const list: Session[] = []
    const w = seedWorkouts()
    for (let i = 0; i < 780; i++) {
      const wk = w[i % 3]
      list.push(sessionOf(T0 + i * 2.3 * DAY, ...wk.blocks.flatMap((b) => b.exercises).map((def) => trad(def, 20 + (i % 10), Array(3).fill(i % 2 ? 8 : 7)))))
    }
    const ctx = ctxOf(list, T0 + 780 * 2.3 * DAY)
    previewWorkout(w[0], ctx) // aquece o cache dos recordes, como no app
    const t0 = performance.now()
    for (const wk of w) previewWorkout(wk, ctx)
    const ms = (performance.now() - t0) / 3
    // ~1 ms no Mac; folga para máquinas lentas do CI. Roda fora do treino (tela Hoje e resumo), nunca durante a série
    expect(ms).toBeLessThan(150)
  })
})
