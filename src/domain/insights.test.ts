import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from './library'
import { adviceFor, comebacks, entriesFor, isStagnant, progressState, recordsOf, sessionsSincePR } from './signals'
import { buildReport, consistency, exerciseStatuses, monthlyReport, muscleAverage, weekStart, weeklyCounts, weeklyReport } from './analytics'
import { buildSession } from './session'
import { suggestContext } from './suggest'
import type { Session, TimelineEvent } from '../types'

const DAY = 86_400_000
const base = new Date(2026, 8, 7, 9).getTime() // segunda, 7/9/2026
const SUPINO = 'ex-supino-incl-halter'
const library = buildLibrary(seedWorkouts(), [])

/** Treino A com todas as séries feitas (mesma carga e reps em todos os exercícios). */
function sessionA(ts: number, load: number, reps: number): Session {
  const s = buildSession(seedWorkouts()[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${ts}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = load
        x.reps = reps
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

/** Uma sessão por semana nas cargas dadas, a partir de `start`. */
const weekly = (start: number, loads: number[], reps = 8) => loads.map((l, i) => sessionA(start + i * 7 * DAY, l, reps))

describe('volta de afastamento', () => {
  // 4 semanas evoluindo, recorde 24 kg; 4 semanas parado; volta com 20 kg
  const before = weekly(base, [20, 22, 24, 24])
  const backAt = base + 7 * 7 * DAY
  const after = weekly(backAt, [20, 20])

  it('pausa de 14+ dias sem o exercício marca a volta', () => {
    const entries = entriesFor([...before, ...after], SUPINO)
    const list = comebacks(entries)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ index: 4, ts: backAt, gapDays: 28 })
  })

  it('pausa curta não é afastamento', () => {
    const entries = entriesFor(weekly(base, [20, 20, 20]), SUPINO)
    expect(comebacks(entries)).toEqual([])
  })

  it('lesão da Jornada marca a volta mesmo sem pausa longa; a liberação vale como volta mais recente', () => {
    const list = weekly(base, [20, 22, 24, 24, 24, 24])
    const entries = entriesFor(list, SUPINO)
    const injury: TimelineEvent = { id: 'i', date: base + 1.5 * 7 * DAY, title: 'Dor no ombro', kind: 'injury', clearedAt: base + 3.5 * 7 * DAY }
    const plain: TimelineEvent = { id: 'p', date: base + 1.5 * 7 * DAY, title: 'Viagem' }
    expect(comebacks(entries, [plain])).toEqual([])
    const c = comebacks(entries, [injury])
    expect(c.map((x) => x.index)).toEqual([2, 4])
    expect(c[0].injury?.title).toBe('Dor no ombro')
  })

  it('sessões logo depois da volta não contam como estagnação; o recorde continua o mesmo', () => {
    const entries = entriesFor([...before, ...after], SUPINO)
    expect(sessionsSincePR(entries)).toBe(3) // contagem crua continua disponível
    const p = progressState(entries)
    expect(p.stagnant).toBe(false)
    expect(p.sincePR).toBe(1)
    expect(p.returning).toMatchObject({ sessions: 2, prLoad: 24 })
    expect(p.returning!.pct).toBe(Math.round((20 * (1 + 8 / 30)) / (24 * (1 + 8 / 30)) * 100))
    expect(recordsOf(entries).maxLoad?.value).toBe(24)
    expect(adviceFor(p)).toMatch(/Voltando de afastamento.*83% do recorde/)
  })

  it('a contagem antiga (sem pausa) ainda acusa estagnação', () => {
    const entries = entriesFor(weekly(base, [24, 22, 22, 22, 22, 22]), SUPINO)
    expect(isStagnant(entries)).toBe(true)
    expect(adviceFor(progressState(entries))).toMatch(/Sem melhorar há 5 sessões\./)
  })

  it('depois da volta, estagnar de novo é sem melhorar 4+ sessões desde a volta', () => {
    const entries = entriesFor([...before, ...weekly(backAt, [20, 20, 20, 20, 20])], SUPINO)
    const p = progressState(entries)
    expect(p.stagnant).toBe(true)
    expect(p.sincePR).toBe(4)
    expect(adviceFor(p)).toMatch(/desde a volta/)
  })

  it('melhorando depois da volta não é estagnação, mesmo abaixo do recorde', () => {
    const entries = entriesFor([...before, ...weekly(backAt, [18, 19, 20, 21, 22, 23])], SUPINO)
    const p = progressState(entries)
    expect(p.stagnant).toBe(false)
    expect(p.returning?.sessions).toBe(6)
  })

  it('"voltando" termina ao igualar o recorde ou depois de 8 sessões', () => {
    expect(progressState(entriesFor([...before, ...weekly(backAt, [20, 24])], SUPINO)).returning).toBeNull()
    expect(progressState(entriesFor([...before, ...weekly(backAt, [20, 20, 20, 20, 20, 20, 20, 20, 20])], SUPINO)).returning).toBeNull()
  })

  it('status dos exercícios: voltando, última sessão é a da volta', () => {
    const st = exerciseStatuses([...before, after[0]], library).find((s) => s.id === SUPINO)!
    expect(st.signal).toBe('down')
    expect(st.justBack).toBe(true)
    expect(st.returning?.sessions).toBe(1)
    expect(st.stagnant).toBe(false)
  })
})

describe('painel', () => {
  it('frequência conta só desde o primeiro treino', () => {
    const list = weekly(base, [20, 20, 20, 20]) // 4 treinos em 4 semanas
    const now = base + 27 * DAY
    const c = consistency(list, 1, 90, now)
    expect(c.clipped).toBe(true)
    expect(c.days).toBe(27)
    expect(c.planned).toBe(4)
    expect(c.pct).toBe(100)
    // janela menor que o histórico: não corta
    expect(consistency(list, 1, 14, now)).toMatchObject({ clipped: false, days: 14, done: 2, planned: 2 })
  })

  it('frequência informa os dias de afastamento dentro da janela', () => {
    const list = [...weekly(base, [20, 20]), sessionA(base + 7 * DAY + 20 * DAY, 20, 8)]
    expect(consistency(list, 3, 60, base + 30 * DAY).pausedDays).toBe(20)
  })

  it('média de séries por músculo ignora semanas sem treino', () => {
    const thisWeek = weekStart(base + 10 * 7 * DAY)
    // treinos nas semanas -1, -4, -5, -6 (semanas -2 e -3 paradas)
    const list = [1, 4, 5, 6].map((w) => sessionA(thisWeek - w * 7 * DAY + DAY, 20, 8))
    const m = muscleAverage(list, library, thisWeek)
    const one = muscleAverage([list[0]], library, thisWeek, 1)
    expect(m.weeks).toBe(4)
    expect(m.skipped).toBe(2)
    expect(m.avg.chest).toBe(one.avg.chest)
  })

  it('semanas paradas e semana atual ficam marcadas', () => {
    const list = [sessionA(base, 20, 8), sessionA(base + 4 * 7 * DAY, 20, 8)]
    const w = weeklyCounts(list, 6, base + 5 * 7 * DAY + DAY)
    expect(w.map((x) => x.count)).toEqual([1, 0, 0, 0, 1, 0])
    expect(w.map((x) => x.paused)).toEqual([false, true, true, true, false, false])
    expect(w.map((x) => x.current)).toEqual([false, false, false, false, false, true])
  })
})

describe('relatórios', () => {
  it('séries não contam aquecimento', () => {
    const s = sessionA(base, 20, 8)
    s.blocks[0].warmup = true
    const warm = s.blocks[0].exercises.reduce((a, e) => a + e.sets.length, 0)
    const all = s.blocks.reduce((a, b) => a + b.exercises.reduce((x, e) => x + e.sets.length, 0), 0)
    const r = buildReport([s], library, base - DAY, base + DAY, base - 2 * DAY)
    expect(r.sets).toBe(all - warm)
  })

  it('queda depois de afastamento vem marcada e com a pausa do período', () => {
    const before = weekly(base, [20, 22, 24, 24])
    const back = sessionA(base + 7 * 7 * DAY, 20, 8) // 4 semanas depois
    const now = back.startedAt + 8 * DAY
    const r = weeklyReport([...before, back], library, now)
    expect(r.period).toBe('week')
    expect(r.workouts).toBe(1)
    expect(r.worst).toMatchObject({ name: 'Supino Inclinado com Halteres', afterBreak: true })
    expect(r.breaks).toHaveLength(1)
    expect(r.breaks[0].days).toBe(28)
  })

  it('queda sem afastamento continua vermelha e tem prioridade', () => {
    const list = weekly(base, [24, 24, 22])
    const r = weeklyReport(list, library, list[2].startedAt + 7 * DAY)
    expect(r.worst?.afterBreak).toBeUndefined()
    expect(r.worst?.detail).toBe('24 → 22 kg')
    expect(r.breaks).toEqual([])
  })

  it('relatório do mês marca o período', () => {
    expect(monthlyReport([], library, base).period).toBe('month')
  })
})
