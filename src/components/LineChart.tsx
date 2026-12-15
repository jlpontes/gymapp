import { num } from '../lib/format'

const fmtDate = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/**
 * Gráfico de linhas em SVG: carga máxima e 1RM estimado ao longo do tempo.
 * O eixo do tempo é proporcional às datas, então uma pausa aparece como um vão;
 * pausas (faixa cinza), lesões (linha vermelha) e o recorde de carga (linha tracejada) ficam marcados.
 */
export function LineChart({
  points,
  breaks = [],
  markers = [],
  record,
  label = 'Evolução de carga',
}: {
  points: { ts: number; maxLoad: number; e1rm: number }[]
  /** Pausas: de (último treino antes) até (treino da volta) */
  breaks?: { from: number; to: number; label: string }[]
  /** Marcos com data (ex: lesão) */
  markers?: { ts: number; label: string }[]
  /** Recorde de carga, como linha de referência */
  record?: number
  /** Descrição para o VoiceOver */
  label?: string
}) {
  const W = 360
  const H = 220
  const pad = { l: 36, r: 56, t: 14, b: 26 }
  const values = points.flatMap((p) => [p.maxLoad, p.e1rm])
  if (record != null) values.push(record)
  let min = Math.min(...values)
  let max = Math.max(...values)
  if (min === max) { min -= 5; max += 5 }
  const span = max - min
  min = Math.max(0, Math.floor(min - span * 0.1))
  max = Math.ceil(max + span * 0.12)
  const t0 = points[0].ts
  const t1 = points[points.length - 1].ts
  const x = (ts: number) => pad.l + (t1 === t0 ? (W - pad.l - pad.r) / 2 : ((ts - t0) / (t1 - t0)) * (W - pad.l - pad.r))
  const y = (v: number) => pad.t + (1 - (v - min) / (max - min)) * (H - pad.t - pad.b)
  // a linha é interrompida na pausa (um traço fraco liga os dois lados): a queda não parece uma descida contínua
  const gapBefore = (i: number) => i > 0 && breaks.some((b) => b.from <= points[i - 1].ts && b.to >= points[i].ts)
  const path = (key: 'maxLoad' | 'e1rm') => points.map((p, i) => `${i && !gapBefore(i) ? 'L' : 'M'}${x(p.ts)},${y(p[key])}`).join(' ')
  const bridges = points.flatMap((p, i) => (gapBefore(i) ? [[points[i - 1], p]] : []))
  const ticks = [min, (min + max) / 2, max]
  const last = points[points.length - 1]
  const labelTs = points.length <= 3 ? points.map((p) => p.ts) : [t0, t0 + (t1 - t0) / 2, t1]
  const inRange = (ts: number) => ts >= t0 && ts <= t1
  // rótulos da última carga e do 1RM não se sobrepõem
  const yLoad = y(last.maxLoad) + 4
  const yRm = Math.abs(y(last.e1rm) - y(last.maxLoad)) < 14 ? yLoad - 14 : y(last.e1rm) + 4

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
      {breaks.filter((b) => b.to > t0 && b.from < t1).map((b) => {
        const x0 = x(Math.max(b.from, t0)) + 4
        const x1 = x(Math.min(b.to, t1)) - 4
        return (
          <g key={b.from}>
            <rect x={x0} y={pad.t} width={Math.max(0, x1 - x0)} height={H - pad.t - pad.b} rx="4" fill="#ffffff0f" />
            <text x={(x0 + x1) / 2} y={H - pad.b - 6} textAnchor="middle" fontSize="10" fill="#a3a3a3">{b.label}</text>
          </g>
        )
      })}
      {ticks.map((t) => (
        <g key={t}>
          <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#262626" />
          <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--color-subtle)">{Math.round(t)}</text>
        </g>
      ))}
      {labelTs.map((ts, i) => (
        <text key={i} x={x(ts)} y={H - 6} textAnchor={i === 0 && labelTs.length > 1 ? 'start' : i === labelTs.length - 1 && labelTs.length > 1 ? 'end' : 'middle'} fontSize="11" fill="var(--color-subtle)">
          {fmtDate(ts)}
        </text>
      ))}
      {record != null && (
        <g>
          <line x1={pad.l} x2={W - pad.r} y1={y(record)} y2={y(record)} stroke="#e5e5e5" strokeOpacity="0.55" strokeDasharray="2 4" />
          <text x={pad.l + 4} y={y(record) - 4} fontSize="10" fill="#d4d4d4">recorde {num(record)}</text>
        </g>
      )}
      {markers.filter((m) => inRange(m.ts)).map((m) => (
        <g key={m.ts}>
          <line x1={x(m.ts)} x2={x(m.ts)} y1={pad.t} y2={H - pad.b} stroke="#f87171" strokeDasharray="3 3" />
          <text x={x(m.ts) + 3} y={pad.t + 9} fontSize="10" fill="#fca5a5">{m.label}</text>
        </g>
      ))}
      {bridges.map(([a, b]) => (
        <g key={a.ts} stroke="var(--color-subtle)" strokeWidth="1.5" strokeDasharray="1 4">
          <line x1={x(a.ts)} y1={y(a.maxLoad)} x2={x(b.ts)} y2={y(b.maxLoad)} />
          <line x1={x(a.ts)} y1={y(a.e1rm)} x2={x(b.ts)} y2={y(b.e1rm)} />
        </g>
      ))}
      <path d={path('e1rm')} fill="none" stroke="var(--color-warning)" strokeWidth="2" strokeDasharray="5 4" />
      <path d={path('maxLoad')} fill="none" stroke="var(--color-accent)" strokeWidth="2.5" />
      {points.map((p) => (
        <circle key={p.ts} cx={x(p.ts)} cy={y(p.maxLoad)} r="3.5" fill="var(--color-accent)" />
      ))}
      <text x={x(last.ts) + 8} y={yLoad} fontSize="12" fontWeight="700" fill="var(--color-accent-fg)">{num(last.maxLoad)}</text>
      <text x={x(last.ts) + 8} y={yRm} fontSize="12" fontWeight="700" fill="var(--color-warning)">{num(last.e1rm)}</text>
    </svg>
  )
}
