/** Marca de uma barra: semana em andamento ou semana parada (afastamento). */
type Mark = 'current' | 'paused' | undefined

/**
 * Barras verticais simples (ex: treinos por semana).
 * Cores só dos tokens chart-* (src/index.css). Semanas paradas aparecem como uma faixa tracejada "parado"; a semana atual, com contorno tracejado até a meta.
 */
export function Bars({
  values,
  labels,
  goal,
  height = 120,
  marks = [],
  label = 'Gráfico de barras',
}: {
  values: number[]
  labels: string[]
  goal?: number
  height?: number
  marks?: Mark[]
  /** Descrição para o VoiceOver (os valores, em texto) */
  label?: string
}) {
  const W = 360
  const H = height
  const pad = { t: 16, b: 20, l: 4, r: 4 }
  const max = Math.max(1, goal ?? 0, ...values)
  const bw = (W - pad.l - pad.r) / values.length
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b)
  const base = H - pad.b
  const ref = goal ?? max
  // trechos seguidos de semanas paradas, para um único rótulo "parado"
  const runs: { from: number; to: number }[] = []
  marks.forEach((m, i) => {
    if (m !== 'paused') return
    const last = runs[runs.length - 1]
    if (last && last.to === i - 1) last.to = i
    else runs.push({ from: i, to: i })
  })
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
      {runs.map((r) => {
        const x0 = pad.l + r.from * bw + bw * 0.08
        const x1 = pad.l + (r.to + 1) * bw - bw * 0.08
        return (
          <g key={r.from}>
            <rect x={x0} y={y(ref)} width={x1 - x0} height={base - y(ref)} rx="4" fill="var(--color-line)" stroke="var(--color-chart-pause-hatch)" strokeDasharray="2 3" />
            <text x={(x0 + x1) / 2} y={(y(ref) + base) / 2 + 4} textAnchor="middle" fontSize="11" fill="var(--color-chart-axis)">
              {r.to > r.from ? 'parado' : 'pausa'}
            </text>
          </g>
        )
      })}
      {goal != null && (
        <>
          <line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} stroke="var(--color-chart-axis)" strokeDasharray="4 4" strokeWidth="1" />
          <text x={W - pad.r} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--color-chart-axis)">meta {goal}</text>
        </>
      )}
      {values.map((v, i) => {
        const cx = pad.l + i * bw + bw / 2
        const current = marks[i] === 'current'
        return (
          <g key={i}>
            {current && (
              <rect x={pad.l + i * bw + bw * 0.18} y={y(ref)} width={bw * 0.64} height={base - y(ref)} rx="3" fill="none" stroke="var(--color-chart-series-1)" strokeOpacity={0.6} strokeDasharray="3 3" />
            )}
            <rect
              x={pad.l + i * bw + bw * 0.18}
              y={y(v)}
              width={bw * 0.64}
              height={Math.max(0, base - y(v))}
              rx="3"
              /* semanas passadas: a mesma cor, 60% opaca ("var(...)99" não é cor válida e o SVG pintava de preto) */
              fill="var(--color-chart-series-1)"
              fillOpacity={current ? 1 : 0.6}
            />
            {marks[i] !== 'paused' && (
              <text x={cx} y={y(v) - 3} textAnchor="middle" fontSize="10" fill="var(--color-chart-axis)">{v}</text>
            )}
            {labels[i] && (
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill={current ? 'var(--color-accent-fg)' : 'var(--color-chart-axis)'}>{labels[i]}</text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
