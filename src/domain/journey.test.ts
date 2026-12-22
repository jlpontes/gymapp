import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from './library'
import { buildSession } from './session'
import { suggestContext } from './suggest'
import {
  buildJourney, groupJourney, inFilter, isCountMilestone, journeyHeadline, loadStep, milestones, photoBefore, photoCompareRows,
  RECORDS_SHOWN, weightNear, type JourneyInput, type PhotoDay,
} from './journey'
import type { Session, TimelineEvent } from '../types'

const DAY = 86_400_000
const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime()
const library = buildLibrary(seedWorkouts(), [])
const SUPINO = 'ex-supino-incl-halter' // halteres: degrau de 5 kg

/** Treino A com todas as séries feitas; `supino` muda só a carga do supino. */
function sessionA(ts: number, load = 20, supino = load, done = true): Session {
  const s = buildSession(seedWorkouts()[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${ts}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = e.exerciseId === SUPINO ? supino : load
        x.reps = 8
        x.done = done
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}
const input = (sessions: Session[], extra: Partial<JourneyInput> = {}): JourneyInput => ({
  sessions, library, events: [], routines: [], meta: {}, body: [], photoDays: [], ...extra,
})
const mon = at(2026, 9, 7)

describe('marcos automáticos', () => {
  it('nº de treinos: 10, 25, 50, 100 e a cada 50', () => {
    expect([1, 9, 10, 25, 50, 75, 100, 149, 150, 200].filter(isCountMilestone)).toEqual([10, 25, 50, 100, 150, 200])
  })

  it('o 10º treino cai exatamente no 10º treino finalizado; treino em andamento não conta', () => {
    const list = Array.from({ length: 10 }, (_, i) => sessionA(mon + i * 2 * DAY))
    const active = sessionA(mon + 30 * DAY)
    delete active.finishedAt
    const m = milestones(input([...list, active]), mon + 40 * DAY).filter((x) => x.milestone === 'count')
    expect(m).toHaveLength(1)
    expect(m[0]).toMatchObject({ text: '10º treino', ts: list[9].startedAt })
  })

  it('aniversário: 6 meses e 1 ano, só depois que a data chega', () => {
    const list = [sessionA(at(2025, 12, 1))]
    const texts = milestones(input(list), at(2026, 12, 22)).filter((x) => x.milestone === 'anniversary').map((x) => x.text)
    expect(texts).toEqual(['6 meses de GymApp', '1 ano de GymApp'])
    expect(milestones(input(list), at(2026, 5, 1)).filter((x) => x.milestone === 'anniversary')).toEqual([])
  })

  it('"primeira vez com 30 kg": 28 → 30 gera; pausa e volta a 30 não gera de novo; série não feita não gera', () => {
    const list = [sessionA(mon, 20, 26), sessionA(mon + 7 * DAY, 20, 28), sessionA(mon + 14 * DAY, 20, 30), sessionA(mon + 60 * DAY, 20, 26), sessionA(mon + 67 * DAY, 20, 30)]
    const loads = milestones(input(list), mon + 80 * DAY).filter((x) => x.milestone === 'load' && x.exerciseId === SUPINO)
    expect(loads.map((x) => x.text)).toEqual(['Primeira vez com 30 kg: Supino Inclinado com Halteres'])
    expect(loads[0].ts).toBe(list[2].startedAt)
    const notDone = [sessionA(mon, 20, 28), sessionA(mon + 7 * DAY, 20, 30, false)]
    expect(milestones(input(notDone), mon + 20 * DAY).filter((x) => x.milestone === 'load' && x.exerciseId === SUPINO)).toEqual([])
  })

  it('degraus: halteres 5, leg press 50, máquina/barra/polia 10, peso do corpo nenhum', () => {
    expect([loadStep('dumbbell'), loadStep('legpress'), loadStep('machine'), loadStep('barbell'), loadStep('cable'), loadStep('bodyweight')]).toEqual([5, 50, 10, 10, 10, null])
  })

  it('o primeiro treino nunca é "primeira vez com X kg" (não há de onde subir)', () => {
    expect(milestones(input([sessionA(mon, 40, 40)]), mon + DAY).filter((x) => x.milestone === 'load')).toEqual([])
  })

  it('"voltou ao nível de antes" depois de uma pausa', () => {
    const list = [sessionA(mon, 20, 24), sessionA(mon + 7 * DAY, 20, 26), sessionA(mon + 40 * DAY, 20, 22), sessionA(mon + 47 * DAY, 20, 26)]
    const back = milestones(input(list), mon + 60 * DAY).filter((x) => x.milestone === 'comeback' && x.exerciseId === SUPINO)
    expect(back).toHaveLength(1)
    expect(back[0].ts).toBe(list[3].startedAt)
  })
})

describe('linha do tempo', () => {
  it('pausa de 13 dias não aparece; de 14 aparece; a em andamento usa "agora"', () => {
    const list = [sessionA(mon), sessionA(mon + 13 * DAY), sessionA(mon + 27 * DAY)]
    const items = buildJourney(input(list), mon + 30 * DAY)
    expect(items.filter((i) => i.kind === 'break').map((i) => i.text)).toEqual([`Pausa de 14 dias (${new Date(mon + 13 * DAY).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} a ${new Date(mon + 27 * DAY).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })})`])
    const later = buildJourney(input(list), mon + 50 * DAY).filter((i) => i.kind === 'break')
    expect(later[0].text).toMatch(/^Sem treinar há 23 dias/)
  })

  it('pausa diz o que aconteceu durante ela', () => {
    const list = [sessionA(mon), sessionA(mon + 30 * DAY)]
    const ev: TimelineEvent = { id: 'e', date: mon + 5 * DAY, title: 'Quebrei o dedo' }
    const b = buildJourney(input(list, { events: [ev] }), mon + 31 * DAY).find((i) => i.kind === 'break')!
    expect(b.detail).toBe('durante: Quebrei o dedo')
  })

  it('lesão com liberação gera dois itens; sem liberação, um', () => {
    const inj: TimelineEvent = { id: 'l', date: mon + DAY, title: 'Dor no ombro', kind: 'injury', bodyPart: 'shoulder', clearedAt: mon + 10 * DAY }
    const items = buildJourney(input([sessionA(mon)], { events: [inj] }), mon + 20 * DAY)
    expect(items.filter((i) => i.kind === 'injury' || i.kind === 'cleared').map((i) => i.text)).toEqual(['Liberado para treinar (ombro)', 'Dor no ombro'])
    const open = buildJourney(input([sessionA(mon)], { events: [{ ...inj, clearedAt: undefined }] }), mon + 20 * DAY)
    expect(open.filter((i) => i.kind === 'injury' || i.kind === 'cleared')).toHaveLength(1)
  })

  it('o marco de carga substitui o recorde do mesmo exercício no mesmo treino (uma linha só)', () => {
    const list = [sessionA(mon, 20, 28), sessionA(mon + 7 * DAY, 20, 30)]
    const items = buildJourney(input(list), mon + 8 * DAY).filter((i) => i.exerciseId === SUPINO && i.ts === list[1].startedAt)
    expect(items.map((i) => i.kind)).toEqual(['milestone'])
  })

  it('fichas: começou e encerrou com treinos e recordes; fotos com peso perto; medidas', () => {
    const list = Array.from({ length: 6 }, (_, i) => sessionA(mon + i * 7 * DAY, 20 + i))
    const routines = [{ id: 'r1', name: 'Ficha 1', startedAt: mon, endedAt: mon + 21 * DAY, workouts: [] }]
    const body = [{ id: 'b', date: mon + 21 * DAY, weight: 82, waist: 88, arm: 37.5 }]
    const photoDays: PhotoDay[] = [{ day: mon + 22 * DAY - 9 * 3600_000, poses: ['front', 'side'] }]
    const items = buildJourney(input(list, { routines, meta: { routineName: 'Ficha 2', routineStartedAt: mon + 21 * DAY }, body, photoDays }), mon + 50 * DAY)
    expect(items.find((i) => i.id === 'r-end-r1')).toMatchObject({ text: 'Encerrou “Ficha 1”' })
    expect(items.find((i) => i.id === 'r-end-r1')!.detail).toMatch(/^3 treinos · \d+ recordes · 3 semanas$/)
    expect(items.find((i) => i.id === 'r-start-current')!.text).toBe('Começou “Ficha 2”')
    expect(items.find((i) => i.kind === 'photo')).toMatchObject({ text: 'Fotos de progresso · frente, lado', detail: 'peso 82 kg · cintura 88 cm' })
    expect(items.find((i) => i.kind === 'measure')!.text).toBe('Medidas: cintura 88 · braço 37,5 cm')
  })

  it('ids estáveis: mesma entrada, mesmos ids', () => {
    const list = Array.from({ length: 12 }, (_, i) => sessionA(mon + i * 3 * DAY, 20 + i))
    const a = buildJourney(input(list), mon + 60 * DAY).map((i) => i.id)
    const b = buildJourney(input([...list]), mon + 60 * DAY).map((i) => i.id)
    expect(a).toEqual(b)
    expect(new Set(a).size).toBe(a.length)
  })
})

describe('grupos e filtros', () => {
  it('no máximo 4 recordes à vista por mês, os que mais importam; nenhum some (vão para "ver todos")', () => {
    const list = Array.from({ length: 8 }, (_, i) => sessionA(mon + i * 3 * DAY, 20 + i))
    const inp = input(list)
    const items = buildJourney(inp, mon + 30 * DAY)
    const groups = groupJourney(items, inp, 'month', 'all', mon + 30 * DAY)
    for (const g of groups) {
      const shown = g.items.filter((i) => i.kind === 'pr' || i.milestone === 'load')
      expect(shown.length).toBeLessThanOrEqual(RECORDS_SHOWN)
      expect(shown.length + g.moreRecords.length).toBe(g.records)
    }
    const total = groups.reduce((a, g) => a + g.records, 0)
    expect(total).toBe(items.filter((i) => i.kind === 'pr' || i.milestone === 'load').length)
  })

  it('resumo do mês: treinos, peso médio e variação, cintura', () => {
    const list = [sessionA(at(2026, 10, 5)), sessionA(at(2026, 11, 3)), sessionA(at(2026, 11, 5))]
    const body = [
      { id: 'a', date: at(2026, 10, 6, 0), weight: 83, waist: 90 },
      { id: 'b', date: at(2026, 11, 4, 0), weight: 82 },
      { id: 'c', date: at(2026, 11, 20, 0), weight: 81, waist: 88.5 },
    ]
    const inp = input(list, { body })
    const g = groupJourney(buildJourney(inp, at(2026, 12, 1)), inp, 'month', 'all', at(2026, 12, 1))
    const nov = g.find((x) => x.title === 'Novembro de 2026')!
    expect(nov).toMatchObject({ workouts: 2, weight: 81.5, weightDelta: -1.5, waist: 88.5, waistDelta: -1.5 })
  })

  it('por ficha: treino no dia da troca vai para a ficha nova; sem versões tudo cai na atual', () => {
    const list = [sessionA(mon), sessionA(mon + 21 * DAY)]
    const routines = [{ id: 'r1', name: 'Ficha 1', startedAt: mon, endedAt: mon + 21 * DAY - 9 * 3600_000, workouts: [] }]
    const inp = input(list, { routines, meta: { routineName: 'Ficha 2', routineStartedAt: mon + 21 * DAY - 9 * 3600_000 } })
    const g = groupJourney(buildJourney(inp, mon + 30 * DAY), inp, 'routine', 'all', mon + 30 * DAY)
    expect(g.map((x) => [x.title, x.workouts])).toEqual([['Ficha 2', 1], ['Ficha 1', 1]])
    const solo = input(list)
    expect(groupJourney(buildJourney(solo, mon + 30 * DAY), solo, 'routine', 'all', mon + 30 * DAY).map((x) => x.title)).toEqual(['Ficha 1'])
  })

  it('filtro "Pausas e lesões" mostra só pausas, lesões e liberações; grupos vazios somem', () => {
    const list = [sessionA(mon), sessionA(mon + 30 * DAY), sessionA(mon + 90 * DAY)]
    const inp = input(list)
    const items = buildJourney(inp, mon + 91 * DAY)
    const g = groupJourney(items, inp, 'month', 'breaks', mon + 91 * DAY)
    expect(g.flatMap((x) => x.items).every((i) => inFilter(i, 'breaks'))).toBe(true)
    expect(g.every((x) => x.items.length > 0)).toBe(true)
  })

  it('cabeçalho "Sua história até aqui"', () => {
    const list = Array.from({ length: 4 }, (_, i) => sessionA(mon + i * 7 * DAY, 20 + i))
    const body = [{ id: 'a', date: mon, weight: 83.6, waist: 90 }, { id: 'b', date: mon + 21 * DAY, weight: 82, waist: 89 }]
    const inp = input(list, { body })
    const h = journeyHeadline(inp, buildJourney(inp, mon + 22 * DAY), mon + 22 * DAY)!
    expect(h).toMatch(/^Desde 07\/09\/2026: 4 treinos · 1 ficha · \d+ recordes · peso 83,6 → \d+(,\d)? kg · cintura 90 → 89 cm$/)
    expect(journeyHeadline(input([]), [], mon)).toBeNull()
  })
})

describe('antes e depois', () => {
  const days: PhotoDay[] = [
    { day: at(2026, 6, 1, 0), poses: ['front', 'side', 'back'] },
    { day: at(2026, 8, 30, 0), poses: ['front'] },
    { day: at(2026, 9, 28, 0), poses: ['front', 'back'] },
    { day: at(2026, 11, 30, 0), poses: ['front', 'back'] },
  ]
  it('anterior da mesma pose, há 3 meses e a primeira', () => {
    const after = at(2026, 11, 30, 0)
    expect(photoBefore(days, after, 'front', 'prev')).toBe(at(2026, 9, 28, 0))
    expect(photoBefore(days, after, 'front', '3m')).toBe(at(2026, 8, 30, 0))
    expect(photoBefore(days, after, 'front', 'first')).toBe(at(2026, 6, 1, 0))
    expect(photoBefore(days, after, 'side', 'prev')).toBe(at(2026, 6, 1, 0))
    expect(photoBefore(days, at(2026, 6, 1, 0), 'front', 'prev')).toBeNull()
  })

  it('peso é a média de 7 dias em volta; medida sem registro em ±7 dias vira "—"', () => {
    const body = [
      { id: '1', date: at(2026, 9, 26, 0), weight: 83 },
      { id: '2', date: at(2026, 9, 29, 0), weight: 84, waist: 90 },
      { id: '3', date: at(2026, 11, 30, 0), weight: 81 },
    ]
    expect(weightNear(body, at(2026, 9, 28, 0))).toBe(83.5)
    const rows = photoCompareRows(input([], { body }), [], at(2026, 9, 28, 0), at(2026, 11, 30, 0))
    expect(rows.find((r) => r.label.startsWith('Peso'))).toMatchObject({ before: '83,5 kg', after: '81 kg', change: '−2,5 kg' })
    expect(rows.find((r) => r.label === 'Cintura')).toMatchObject({ before: '90 cm', after: '—', change: '—' })
    expect(rows[0].change).toBe('63 dias')
  })
})

describe('desempenho', () => {
  it('5 anos (780 treinos, 60 medidas, 180 dias de foto) montam a Jornada rápido', () => {
    const list = Array.from({ length: 780 }, (_, i) => sessionA(at(2022, 1, 3) + Math.floor(i / 3) * 7 * DAY + (i % 3) * 2 * DAY, 20 + Math.floor(i / 30)))
    const body = Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, date: at(2022, 1, 3, 0) + i * 30 * DAY, weight: 83 - i * 0.05, waist: 90 - i * 0.02 }))
    const photoDays: PhotoDay[] = Array.from({ length: 180 }, (_, i) => ({ day: at(2022, 1, 3, 0) + i * 10 * DAY, poses: ['front', 'side', 'back'] }))
    const inp = input(list, { body, photoDays })
    const now = at(2026, 12, 22)
    buildJourney(inp, now)
    const t = performance.now()
    const items = buildJourney(inp, now)
    groupJourney(items, inp, 'month', 'all', now)
    expect(performance.now() - t).toBeLessThan(300)
  })
})
