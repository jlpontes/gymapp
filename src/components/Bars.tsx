/** Barras verticais simples (ex: treinos por semana), com rótulo no topo da última barra. */
export function Bars({ values, labels, goal, height = 120 }: { values: number[]; labels: string[]; goal?: number; height?: number }) {
  const W = 360
  const H = height
  const pad = { t: 16, b: 20, l: 4, r: 4 }
  const max = Math.max(1, goal ?? 0, ...values)
  const bw = (W - pad.l - pad.r) / values.length
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gráfico de barras">
      {goal != null && (
        <>
          <line x1={pad.l} x2={W - pad.r} y1={y(goal)} y2={y(goal)} stroke="#fbbf24" strokeDasharray="4 4" strokeWidth="1" />
          <text x={W - pad.r} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="#fbbf24">meta {goal}</text>
        </>
      )}
      {values.map((v, i) => (
        <g key={i}>
          <rect
            x={pad.l + i * bw + bw * 0.18}
            y={y(v)}
            width={bw * 0.64}
            height={Math.max(0, H - pad.b - y(v))}
            rx="3"
            fill={i === values.length - 1 ? '#10b981' : '#10b98199'}
          />
          {v > 0 && (
            <text x={pad.l + i * bw + bw / 2} y={y(v) - 3} textAnchor="middle" fontSize="10" fill="#a3a3a3">{v}</text>
          )}
          {labels[i] && (
            <text x={pad.l + i * bw + bw / 2} y={H - 6} textAnchor="middle" fontSize="10" fill="#737373">{labels[i]}</text>
          )}
        </g>
      ))}
    </svg>
  )
}
