import { num } from '../lib/format'
import type { BandPoint, TrendPoint } from '../domain/trend'

/**
 * Gráfico no tempo (eixo X proporcional às datas) para peso e medidas.
 * - `points`: registros (pontos); com `connect`, ligados por linha reta (medidas: cada registro é um evento).
 * - `line`: tendência (linha cheia, cor de destaque); os pontos ficam discretos.
 * - `band`: faixa de variação normal em volta da tendência (área clara).
 * O desenho é escondido do VoiceOver: quem lê é `label` (resumo em texto calculado no domínio).
 */
export function TrendChart({
  points,
  line,
  band,
  unit = 'kg',
  label,
  connect = false,
}: {
  points: TrendPoint[]
  line?: TrendPoint[]
  band?: BandPoint[]
  unit?: string
  label: string
  connect?: boolean
}) {
  if (!points.length) return null
  const W = 360
  const H = 200
  const pad = { l: 36, r: 58, t: 12, b: 26 }
  const vals = [...points.map((p) => p.v), ...(band ?? []).flatMap((b) => [b.lo, b.hi])]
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
  const main = line?.length ? line : points
  const last = main[main.length - 1]
  const path = (ps: TrendPoint[]) => ps.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  const bandPath =
    band && band.length > 1
      ? `${band.map((b, i) => `${i ? 'L' : 'M'}${x(b.ts).toFixed(1)},${y(b.hi).toFixed(1)}`).join(' ')} ${[...band]
          .reverse()
          .map((b) => `L${x(b.ts).toFixed(1)},${y(b.lo).toFixed(1)}`)
          .join(' ')} Z`
      : null

  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="var(--color-chart-grid)" />
            <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-chart-axis)">{num(Math.round(t * 10) / 10)}</text>
          </g>
        ))}
        <text x={pad.l} y={H - 6} fontSize="11" fill="var(--color-chart-axis)">{fmt(t0)}</text>
        {t1 !== t0 && <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize="11" fill="var(--color-chart-axis)">{fmt(t1)}</text>}
        {bandPath && <path d={bandPath} fill="var(--color-chart-band)" />}
        {connect && points.length > 1 && <path d={path(points)} fill="none" stroke="var(--color-chart-series-1)" strokeWidth="2.5" strokeLinejoin="round" />}
        {points.map((p, i) => (
          <circle key={i} cx={x(p.ts)} cy={y(p.v)} r={line ? 2.5 : 3.5} fill={line ? 'var(--color-chart-axis)' : 'var(--color-chart-series-1)'} />
        ))}
        {line && line.length > 1 && <path d={path(line)} fill="none" stroke="var(--color-chart-series-1)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />}
        <circle cx={x(last.ts)} cy={y(last.v)} r="5" fill="var(--color-surface)" stroke="var(--color-chart-series-1)" strokeWidth="2.5" />
        <text
          x={x(last.ts) + 9}
          y={y(last.v) + 4}
          fontSize="12"
          fontWeight="700"
          fill="var(--color-accent-fg)"
          stroke="var(--color-surface)"
          strokeWidth="3"
          paintOrder="stroke"
        >
          {num(Math.round(last.v * 10) / 10)} {unit}
        </text>
      </svg>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  )
}
