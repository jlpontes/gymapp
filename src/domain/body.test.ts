import { describe, expect, it } from 'vitest'
import type { BodyEntry, BodyGoal } from '../types'
import {
  checkBodyValue,
  dailySeries,
  dayStart,
  goalStateLabel,
  goalStatus,
  latestWeight,
  measureChange,
  nudgeWeight,
  parseHealthWeight,
  periodStart,
  rateHint,
  refValues,
  sameDayEntry,
  seriesSummary,
  setDayWeight,
  weeklyRate,
  weeksToTarget,
  weightTrend,
} from './body'

const DAY = 86_400_000
const d0 = new Date(2026, 8, 1).getTime() // 01/09/2026, início do dia
const at = (day: number, hour = 0) => d0 + day * DAY + hour * 3600_000
let n = 0
const entry = (day: number, p: Partial<BodyEntry>): BodyEntry => ({ id: `b${++n}`, date: at(day), ...p })
const pts = (vals: [number, number][]) => vals.map(([day, v]) => ({ ts: at(day), v }))

describe('dailySeries', () => {
  it('um ponto por dia, em ordem de data, com a média de dois registros do mesmo dia', () => {
    const body = [entry(3, { weight: 81 }), entry(1, { weight: 80 }), entry(3, { weight: 82 }), { id: 'x', date: at(3, 20), weight: 84 }]
    expect(dailySeries(body, 'weight')).toEqual([{ ts: at(1), v: 80 }, { ts: at(3), v: 82.33333333333333 }])
  })

  it('ignora registros sem o campo, valores fora da faixa e o que não é número', () => {
    const body = [
      entry(1, { waist: 88 }),
      entry(2, { weight: 80 }),
      entry(3, { waist: 3 }),
      entry(4, { waist: '87' as unknown as number }),
      entry(5, { waist: Number.NaN }),
      entry(6, { waist: 87.5 }),
    ]
    expect(dailySeries(body, 'waist')).toEqual([{ ts: at(1), v: 88 }, { ts: at(6), v: 87.5 }])
  })

  it('% de gordura só de um método (sem método conta como "outro")', () => {
    const body = [
      entry(1, { bodyFat: 18, bodyFatMethod: 'bioimpedance' }),
      entry(2, { bodyFat: 14, bodyFatMethod: 'caliper' }),
      entry(3, { bodyFat: 17.5, bodyFatMethod: 'bioimpedance' }),
      entry(4, { bodyFat: 16 }),
    ]
    expect(dailySeries(body, 'bodyFat', { method: 'bioimpedance' }).map((p) => p.v)).toEqual([18, 17.5])
    expect(dailySeries(body, 'bodyFat', { method: 'other' }).map((p) => p.v)).toEqual([16])
  })
})

describe('weightTrend (média móvel exponencial que respeita o intervalo)', () => {
  it('um ponto: a tendência é o próprio ponto; série constante: tendência constante', () => {
    expect(weightTrend(pts([[0, 80]]))).toEqual(pts([[0, 80]]))
    expect(weightTrend(pts([[0, 80], [1, 80], [3, 80], [10, 80]])).map((p) => p.v)).toEqual([80, 80, 80, 80])
  })

  it('um salto isolado de +2 kg no dia seguinte move a tendência só 0,2 kg', () => {
    const t = weightTrend(pts([[0, 80], [1, 82]]))
    expect(t[1].v).toBeCloseTo(80.2, 10)
  })

  it('7 dias sem pesar: o peso novo pesa 1 − 0,9⁷ (≈ 52%)', () => {
    const t = weightTrend(pts([[0, 80], [7, 82]]))
    expect(t[1].v).toBeCloseTo(80 + 2 * (1 - 0.9 ** 7), 10)
    expect((t[1].v - 80) / 2).toBeCloseTo(0.522, 3)
  })

  it('60 dias sem pesar: a tendência praticamente vira o peso novo', () => {
    const t = weightTrend(pts([[0, 80], [60, 85]]))
    expect(t[1].v).toBeGreaterThan(84.99)
  })

  it('a mudança de horário de verão não muda o peso do dia (arredonda para dias inteiros)', () => {
    const a = weightTrend([{ ts: at(0), v: 80 }, { ts: at(1) + 3600_000, v: 82 }])
    expect(a[1].v).toBeCloseTo(80.2, 10)
  })
})

describe('weeklyRate (ritmo por semana, regressão das pesagens dos últimos 28 dias)', () => {
  it('reta exata de +0,1 kg/dia dá +0,7 kg/semana e % sobre o peso do fim da reta', () => {
    const p = Array.from({ length: 15 }, (_, i) => ({ ts: at(i * 2), v: 80 + i * 0.2 }))
    const r = weeklyRate(p, at(28))!
    expect(r.kgPerWeek).toBeCloseTo(0.7, 10)
    expect(r.pctPerWeek).toBeCloseTo((0.7 / 82.8) * 100, 10)
    expect(r.n).toBe(15)
    expect(r.spanDays).toBe(28)
  })

  it('menos de 4 pesagens: sem ritmo', () => {
    expect(weeklyRate(pts([[0, 80], [10, 80.5], [20, 81]]), at(20))).toBeNull()
  })

  it('4 ou mais pesagens que cobrem menos de 10 dias: sem ritmo', () => {
    expect(weeklyRate(pts([[0, 80], [2, 80.1], [4, 80.2], [6, 80.1], [8, 80.3]]), at(8))).toBeNull()
  })

  it('só usa as pesagens da janela (as antigas não entram) e nada depois de "agora"', () => {
    const p = pts([[0, 70], [1, 70], [40, 80], [44, 80], [48, 80], [52, 80], [56, 80], [70, 90]])
    const r = weeklyRate(p, at(60))!
    expect(r.kgPerWeek).toBeCloseTo(0, 10)
    expect(r.n).toBe(5)
  })
})

describe('goalStatus', () => {
  const gain: BodyGoal = { kind: 'gain', ratePct: 0.25, since: d0 }
  const lose: BodyGoal = { kind: 'lose', ratePct: 0.5, since: d0 }
  const keep: BodyGoal = { kind: 'maintain', ratePct: 0, since: d0 }
  const r = (pctPerWeek: number) => ({ kgPerWeek: pctPerWeek * 0.8, pctPerWeek, n: 8, spanDays: 28 })

  it('ganhar 0,25%/sem: 0,3 no ritmo; 0,6 rápido; 0,05 devagar; −0,2 ao contrário; sem dados', () => {
    expect(goalStatus(gain, r(0.3)).state).toBe('on')
    expect(goalStatus(gain, r(0.6)).state).toBe('fast')
    expect(goalStatus(gain, r(0.05)).state).toBe('slow')
    expect(goalStatus(gain, r(-0.2)).state).toBe('wrongWay')
    expect(goalStatus(gain, null).state).toBe('noData')
    expect(goalStatus(gain, r(0.3)).band).toEqual([0.125, 0.375])
  })

  it('perder 0,5%/sem: a faixa é negativa', () => {
    expect(goalStatus(lose, r(-0.5)).state).toBe('on')
    expect(goalStatus(lose, r(-1)).state).toBe('fast')
    expect(goalStatus(lose, r(-0.1)).state).toBe('slow')
    expect(goalStatus(lose, r(0.3)).state).toBe('wrongWay')
    expect(goalStatus(lose, r(0)).band).toEqual([-0.75, -0.25])
  })

  it('manter: ±0,2%/sem está na faixa; fora dela, diz para que lado', () => {
    expect(goalStatus(keep, r(0.1)).state).toBe('on')
    expect(goalStatus(keep, r(-0.2)).state).toBe('on')
    expect(goalStatus(keep, r(0.4))).toEqual({ state: 'fast', band: [-0.2, 0.2], direction: 'up' })
    expect(goalStatus(keep, r(-0.4)).direction).toBe('down')
  })
})

describe('weeksToTarget', () => {
  const goal: BodyGoal = { kind: 'gain', ratePct: 0.25, targetWeight: 84, since: d0 }
  it('semanas no ritmo atual; nada se não tem alvo, se está parado ou indo para o outro lado', () => {
    expect(weeksToTarget(goal, 82, 0.25)).toBeCloseTo(8, 10)
    expect(weeksToTarget({ ...goal, targetWeight: undefined }, 82, 0.25)).toBeNull()
    expect(weeksToTarget(goal, 82, 0)).toBeNull()
    expect(weeksToTarget(goal, 82, -0.2)).toBeNull()
    expect(weeksToTarget(goal, 84.05, 0.2)).toBe(0)
  })
})

describe('checkBodyValue', () => {
  it('peso: 8,2 com tendência 82,4 pede "Confere?"; 82,9 passa; 0 e 500 são erro', () => {
    expect(checkBodyValue('weight', 8.2, 82.4)).toMatchObject({ ok: false })
    expect(checkBodyValue('weight', 28.4, 82.4)).toEqual({ ok: true, suspect: true })
    expect(checkBodyValue('weight', 82.9, 82.4)).toEqual({ ok: true, suspect: false })
    expect(checkBodyValue('weight', 0)).toMatchObject({ ok: false, error: 'Use de 20 a 400 kg' })
    expect(checkBodyValue('weight', 500)).toMatchObject({ ok: false })
    expect(checkBodyValue('weight', 85, 82.4)).toEqual({ ok: true, suspect: true })
  })

  it('medidas: fora da faixa é erro; mais de 5% da última medida pede "Confere?"', () => {
    expect(checkBodyValue('waist', 8.7, 87)).toMatchObject({ ok: false, error: 'Use de 40 a 200 cm' })
    expect(checkBodyValue('waist', 92, 87)).toEqual({ ok: true, suspect: true })
    expect(checkBodyValue('waist', 88, 87)).toEqual({ ok: true, suspect: false })
    expect(checkBodyValue('neck', 38)).toEqual({ ok: true, suspect: false })
  })

  it('% de gordura: de 2 a 70; mais de 5 pontos da última pede "Confere?"', () => {
    expect(checkBodyValue('bodyFat', 80)).toMatchObject({ ok: false })
    expect(checkBodyValue('bodyFat', 24, 18)).toEqual({ ok: true, suspect: true })
    expect(checkBodyValue('bodyFat', 17, 18)).toEqual({ ok: true, suspect: false })
  })
})

describe('measureChange', () => {
  const body = [entry(0, { waist: 88 }), entry(28, { waist: 87.6 }), entry(56, { waist: 87 }), entry(60, { weight: 80 })]
  it('última medida menos a mais próxima de N dias antes', () => {
    expect(measureChange(body, 'waist', at(60), 56)).toEqual({ last: 87, lastDate: at(56), prev: 88, prevDate: at(0), diff: -1, same: false })
    expect(measureChange(body, 'waist', at(60), 28)).toMatchObject({ prev: 87.6, diff: -0.6, same: false })
  })
  it('menos de 0,5 cm é ruído de fita: "igual"', () => {
    const b = [entry(0, { arm: 38 }), entry(14, { arm: 38.3 })]
    expect(measureChange(b, 'arm', at(14), 14)).toMatchObject({ diff: 0.3, same: true })
  })
  it('uma medida só: sem comparação; nenhuma: null', () => {
    expect(measureChange([entry(0, { calf: 38 })], 'calf', at(1), 56)).toEqual({ last: 38, lastDate: at(0) })
    expect(measureChange(body, 'calf', at(60), 56)).toBeNull()
  })
  it('"desde o início" (days = Infinity) compara com a primeira', () => {
    expect(measureChange(body, 'waist', at(60), Infinity)).toMatchObject({ prev: 88, diff: -1 })
  })
})

describe('parseHealthWeight ("Colar do Saúde")', () => {
  it('ignora datas e horas e acha o peso', () => {
    expect(parseHealthWeight('Peso 82,4 kg 20/12/2026 07:30')).toBe(82.4)
    expect(parseHealthWeight('20/12/2026 07:30 — 82,4 kg')).toBe(82.4)
    expect(parseHealthWeight('20/12 82,4')).toBe(82.4)
    expect(parseHealthWeight('2026-12-20T07:30:00 82.4 kg')).toBe(82.4)
    expect(parseHealthWeight('20 de dez. de 2026 às 07:30, 82,4 kg')).toBe(82.4)
  })
  it('número sozinho com ponto ou vírgula; arredonda para 0,1', () => {
    expect(parseHealthWeight('82.45')).toBe(82.5)
    expect(parseHealthWeight('82,4')).toBe(82.4)
    expect(parseHealthWeight(' 105 ')).toBe(105)
  })
  it('só data, texto sem número ou fora da faixa: nada', () => {
    expect(parseHealthWeight('20/12')).toBeNull()
    expect(parseHealthWeight('07:30')).toBeNull()
    expect(parseHealthWeight('oi')).toBeNull()
    expect(parseHealthWeight('8,2 kg')).toBeNull()
    expect(parseHealthWeight('')).toBeNull()
  })
})

describe('entrada do peso de hoje', () => {
  it('latestWeight: a última pesagem (antes ou em "agora")', () => {
    const body = [entry(1, { weight: 80 }), entry(3, { waist: 88 }), entry(2, { weight: 81 }), entry(9, { weight: 70 })]
    expect(latestWeight(body, at(5))).toEqual({ ts: at(2), v: 81 })
    expect(latestWeight([], at(5))).toBeNull()
  })

  it('nudgeWeight: −0,1/+0,1 a partir do valor digitado ou, vazio, da última pesagem', () => {
    expect(nudgeWeight(null, 82.4, -0.1)).toBe(82.3)
    expect(nudgeWeight(82.3, 82.4, 0.1)).toBe(82.4)
    expect(nudgeWeight(null, undefined, 0.1)).toBeNull()
    expect(nudgeWeight(80.16, 82.4, 0.1)).toBe(80.3)
  })

  it('setDayWeight: troca o peso do registro do dia ou cria um novo', () => {
    const body = [entry(1, { weight: 80, waist: 88 })]
    setDayWeight(body, at(1, 15), 80.4, () => 'novo')
    expect(body).toEqual([{ id: body[0].id, date: at(1), weight: 80.4, waist: 88 }])
    setDayWeight(body, at(2, 7), 80.6, () => 'novo')
    expect(body[1]).toEqual({ id: 'novo', date: at(2), weight: 80.6 })
  })

  it('sameDayEntry: acha outro registro no mesmo dia', () => {
    const a = entry(1, { weight: 80 })
    const b = entry(2, { waist: 88 })
    expect(sameDayEntry([a, b], at(1, 12))).toBe(a)
    expect(sameDayEntry([a, b], at(1), a.id)).toBeUndefined()
  })

  it('dayStart: início do dia na hora local', () => {
    expect(dayStart(at(3, 17))).toBe(at(3))
  })
})

describe('rateHint (o que falta para calcular o ritmo)', () => {
  it('conta as pesagens que faltam nos últimos 28 dias', () => {
    expect(rateHint(pts([[20, 80], [22, 80]]), at(22))).toBe('pese mais 2 vezes para calcular')
    expect(rateHint(pts([[21, 80], [22, 80], [23, 80]]), at(23))).toBe('pese mais 1 vez para calcular')
    expect(rateHint([], at(23))).toBe('pese pelo menos 4 vezes em 10 dias para calcular')
  })
  it('com pesagens suficientes mas juntas demais, pede mais dias', () => {
    expect(rateHint(pts([[20, 80], [21, 80], [22, 80], [23, 80]]), at(23))).toBe('as pesagens precisam cobrir 10 dias (faltam 7)')
  })
  it('com ritmo calculável: nada', () => {
    expect(rateHint(pts([[0, 80], [4, 80], [8, 80], [12, 80]]), at(12))).toBeNull()
  })
})

describe('refValues (referência do "Confere?" no formulário)', () => {
  it('peso = tendência; medidas e gordura = último valor; sem contar o próprio registro', () => {
    const body = [
      entry(0, { weight: 80, waist: 88 }),
      entry(1, { weight: 80, bodyFat: 18 }),
      { id: 'eu', date: at(2), weight: 90, waist: 95 },
    ]
    expect(refValues(body, 'eu')).toEqual({ weight: 80, waist: 88, bodyFat: 18 })
  })
})

describe('período e resumo', () => {
  it('periodStart: 3 meses, 6 meses, 1 ano e tudo', () => {
    const now = new Date(2026, 11, 20, 10).getTime()
    expect(periodStart(now, '3m')).toBe(new Date(2026, 8, 20).getTime())
    expect(periodStart(now, '6m')).toBe(new Date(2026, 5, 20).getTime())
    expect(periodStart(now, '1y')).toBe(new Date(2025, 11, 20).getTime())
    expect(periodStart(now, 'all')).toBe(-Infinity)
  })

  it('seriesSummary: texto para o VoiceOver', () => {
    const s = seriesSummary('Cintura', pts([[0, 88], [28, 87.5], [56, 87]]), 'cm')
    expect(s).toBe('Cintura: de 88 cm em 01/09 a 87 cm em 27/10; 3 registros.')
    expect(seriesSummary('Peso', [], 'kg')).toBe('Peso: sem registros no período.')
  })
})

describe('desempenho', () => {
  it('5 anos de pesagens diárias: tendência e ritmo em poucos milissegundos', () => {
    const p = Array.from({ length: 1825 }, (_, i) => ({ ts: at(i), v: 80 + Math.sin(i / 9) }))
    const t0 = performance.now()
    weightTrend(p)
    weeklyRate(p, at(1824))
    expect(performance.now() - t0).toBeLessThan(150) // folga para o CI
  })
})

describe('goalStateLabel', () => {
  it('rótulos em português', () => {
    expect(goalStateLabel('gain', { state: 'on' })).toBe('No ritmo')
    expect(goalStateLabel('gain', { state: 'wrongWay' })).toBe('Ao contrário da meta')
    expect(goalStateLabel('lose', { state: 'fast' })).toBe('Rápido demais')
    expect(goalStateLabel('maintain', { state: 'fast', direction: 'down' })).toBe('Fora da faixa: descendo')
    expect(goalStateLabel('maintain', { state: 'noData' })).toBe('Sem ritmo ainda')
  })
})
