import type { EvolutionPoint } from '../lib/progress'
import { num } from '../lib/format'

/** Gráfico de linhas simples em SVG: carga máxima e 1RM estimado. */
export function LineChart({ points }: { points: EvolutionPoint[] }) {
  const W = 360
  const H = 220
  const pad = { l: 36, r: 56, t: 12, b: 26 }
  const values = points.flatMap((p) => [p.maxLoad, p.e1rm])
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) { min -= 5; max += 5 }
  const span = max - min
  min = Math.max(0, Math.floor(min - span * 0.1))
  max = Math.ceil(max + span * 0.1)
  const x = (i: number) => pad.l + (points.length === 1 ? (W - pad.l - pad.r) / 2 : (i / (points.length - 1)) * (W - pad.l - pad.r))
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b)
  const path = (key: 'maxLoad' | 'e1rm') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p[key])}`).join(' ')
  const ticks = [min, (min + max) / 2, max]
  const last = points[points.length - 1]
  const fmtDate = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
  const labelIdx = points.length <= 4 ? points.map((_, i) => i) : [0, Math.floor((points.length - 1) / 2), points.length - 1]

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Evolução de carga">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#262626" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#737373">{Math.round(t)}</text>
        </g>
      ))}
      {labelIdx.map((i) => (
        <text key={i} x={x(i)} y={H - 6} textAnchor="middle" fontSize="11" fill="#737373">{fmtDate(points[i].ts)}</text>
      ))}
      <path d={path('e1rm')} fill="none" stroke="#fbbf24" strokeWidth="2" strokeDasharray="5 4" />
      <path d={path('maxLoad')} fill="none" stroke="#10b981" strokeWidth="2.5" />
      {points.map((p, i) => (
        <circle key={i} cx={x(i)} cy={y(p.maxLoad)} r="3.5" fill="#10b981" />
      ))}
      <text x={x(points.length - 1) + 8} y={y(last.maxLoad) + 4} fontSize="12" fontWeight="700" fill="#34d399">{num(last.maxLoad)}</text>
      <text x={x(points.length - 1) + 8} y={y(last.e1rm) + 4} fontSize="12" fontWeight="700" fill="#fbbf24">{num(last.e1rm)}</text>
    </svg>
  )
}
