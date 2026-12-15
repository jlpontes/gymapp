import { num } from '../lib/format'
import type { TrendPoint } from '../domain/trend'

/** Pontos diários com a linha da média (eixo X proporcional ao tempo). */
export function TrendChart({ points, avg, unit = 'kg' }: { points: TrendPoint[]; avg?: TrendPoint[]; unit?: string }) {
  if (!points.length) return null
  const W = 360
  const H = 200
  const pad = { l: 36, r: 52, t: 12, b: 26 }
  const vals = points.map((p) => p.v)
  let min = Math.min(...vals)
  let max = Math.max(...vals)
  if (max - min < 2) { min -= 1; max += 1 }
  const span = max - min
  min = Math.floor((min - span * 0.1) * 2) / 2
  max = Math.ceil((max + span * 0.1) * 2) / 2
  const t0 = points[0].ts
  const t1 = points[points.length - 1].ts
  const x = (ts: number) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((ts - t0) / (t1 - t0)) * (W - pad.l - pad.r))
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b)
  const ticks = [min, (min + max) / 2, max]
  const fmt = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const last = (avg ?? points)[(avg ?? points).length - 1]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de tendência">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#262626" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-subtle)">{num(Math.round(t * 10) / 10)}</text>
        </g>
      ))}
      <text x={pad.l} y={H - 6} fontSize="11" fill="var(--color-subtle)">{fmt(t0)}</text>
      {t1 !== t0 && <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="11" fill="var(--color-subtle)">{fmt(t1)}</text>}
      {points.map((p, i) => (
        <circle key={i} cx={x(p.ts)} cy={y(p.v)} r="3" fill={avg ? '#525252' : 'var(--color-accent)'} />
      ))}
      {avg && avg.length > 1 && (
        <path d={avg.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts)},${y(p.v)}`).join(' ')} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
      )}
      <text x={x(last.ts) + 8} y={y(last.v) + 4} fontSize="12" fontWeight="700" fill="var(--color-accent-fg)">{num(last.v)} {unit}</text>
    </svg>
  )
}
