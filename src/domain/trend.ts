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
