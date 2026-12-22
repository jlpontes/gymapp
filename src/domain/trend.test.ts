import { describe, expect, it } from 'vitest'
import { movingAverage, trendBand } from './trend'

const DAY = 86_400_000
const t0 = new Date(2026, 8, 1).getTime()
const pts = (vals: number[], step = 1) => vals.map((v, i) => ({ ts: t0 + i * step * DAY, v }))

describe('movingAverage (média por tempo, janela em dias)', () => {
  it('média dos pontos da janela, inclusive o próprio dia, arredondada a 0,1', () => {
    expect(movingAverage(pts([80, 81, 82, 83]), 2).map((p) => p.v)).toEqual([80, 80.5, 81.5, 82.5])
  })
  it('a janela é por tempo: pesagens esparsas ficam sozinhas', () => {
    expect(movingAverage(pts([80, 84], 10), 7).map((p) => p.v)).toEqual([80, 84])
  })
  it('lista vazia: vazia', () => {
    expect(movingAverage([], 7)).toEqual([])
  })
})

describe('trendBand (faixa de variação normal em volta da tendência)', () => {
  it('sem variação, a faixa colapsa na tendência', () => {
    const p = pts([80, 80, 80, 80])
    expect(trendBand(p, p)).toEqual(p.slice(2).map((x) => ({ ts: x.ts, lo: 80, hi: 80 })))
  })

  it('largura = variação típica (raiz da média dos desvios ao quadrado) das pesagens dos últimos 14 dias', () => {
    const raw = pts([81, 79, 81, 79])
    const trend = pts([80, 80, 80, 80])
    const band = trendBand(raw, trend)
    expect(band.at(-1)).toEqual({ ts: raw[3].ts, lo: 79, hi: 81 })
  })

  it('menos de 3 pesagens na janela: sem faixa naquele ponto', () => {
    const raw = pts([80, 81, 82], 10)
    expect(trendBand(raw, raw)).toEqual([])
  })

  it('pesagens fora da janela de 14 dias não contam', () => {
    const raw = [...pts([90, 70, 90]), ...pts([80, 80, 80]).map((p) => ({ ...p, ts: p.ts + 30 * DAY }))]
    const trend = raw.map((p) => ({ ...p, v: 80 }))
    expect(trendBand(raw, trend).at(-1)).toMatchObject({ lo: 80, hi: 80 })
  })
})
