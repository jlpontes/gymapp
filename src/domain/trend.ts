const DAY = 86_400_000

export interface TrendPoint {
  ts: number
  v: number
}

/** Média móvel por tempo (janela em dias, inclusive o próprio dia). */
export function movingAverage(points: TrendPoint[], days = 7): TrendPoint[] {
  return points.map((p) => {
    const win = points.filter((q) => q.ts <= p.ts && q.ts > p.ts - days * DAY)
    return { ts: p.ts, v: Math.round((win.reduce((a, q) => a + q.v, 0) / win.length) * 10) / 10 }
  })
}

export interface BandPoint {
  ts: number
  lo: number
  hi: number
}

/**
 * Faixa de variação normal em volta da tendência (gráfico do peso): tendência ± a variação típica
 * (raiz da média dos desvios ao quadrado) das pesagens dos últimos `days` dias. Mostra o "sobe e desce"
 * de água e sal. Pontos com menos de `minPoints` pesagens na janela ficam sem faixa.
 * `trend` tem os mesmos instantes de `raw` (ver weightTrend em body.ts).
 */
export function trendBand(raw: TrendPoint[], trend: TrendPoint[], days = 14, minPoints = 3): BandPoint[] {
  const at = new Map(trend.map((p) => [p.ts, p.v]))
  const res = raw.filter((p) => at.has(p.ts)).map((p) => ({ ts: p.ts, r: p.v - at.get(p.ts)! }))
  const out: BandPoint[] = []
  let start = 0
  let sum = 0
  let end = 0
  for (const t of trend) {
    // janela deslizante (raw e trend em ordem de data): O(n)
    while (end < res.length && res[end].ts <= t.ts) sum += res[end++].r ** 2
    while (start < end && res[start].ts <= t.ts - days * DAY) sum -= res[start++].r ** 2
    const n = end - start
    if (n < minPoints) continue
    const sd = Math.sqrt(Math.max(0, sum) / n)
    out.push({ ts: t.ts, lo: t.v - sd, hi: t.v + sd })
  }
  return out
}
