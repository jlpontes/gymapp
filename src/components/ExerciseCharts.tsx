import { num } from '../lib/format'
import { rirLabel, rpeLabel, type EffortPoint } from '../domain/effort'

/*
 * Gráficos pequenos da tela do exercício, na linguagem D4 ("placas com fresta"): barras com cantos levemente
 * arredondados e uma fresta entre elas, cores só dos tokens `chart-*`. Feitos em HTML (não SVG) para o texto
 * acompanhar o Tamanho do Texto do iPhone. O desenho é escondido do VoiceOver: quem lê é `label`.
 */

const ddmm = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** Altura da placa (pt) por RIR: quanto mais perto do limite, mais alta. RIR 3+ = a menor. */
const EFFORT_HEIGHT = [56, 42, 28, 16]

/** Um treino por coluna: RIR em cima, placa no meio (altura = perto do limite), RPE embaixo. */
export function EffortStrip({ points, label }: { points: EffortPoint[]; label: string }) {
  if (!points.length) return null
  return (
    <figure className="m-0">
      <div aria-hidden="true">
        <div className="flex items-end gap-1">
          {points.map((p) => (
            <div key={p.sessionId} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="font-display text-footnote font-extrabold tabular-nums text-fg">{rirLabel(p.rir)}</span>
              {p.rir == null ? (
                <span className="block h-1.5 w-full rounded-[5px] border border-dashed border-line-strong" />
              ) : (
                <span className="block w-full rounded-[5px] bg-chart-series-1" style={{ height: EFFORT_HEIGHT[Math.min(3, Math.max(0, p.rir))] }} />
              )}
              <span className="text-caption tabular-nums text-subtle">{rpeLabel(p.rir)}</span>
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between gap-2 border-t border-chart-grid pt-1 text-caption tabular-nums text-subtle">
          <span>{ddmm(points[0].ts)}</span>
          <span className="text-center">em cima RIR · embaixo RPE</span>
          <span>{ddmm(points[points.length - 1].ts)}</span>
        </div>
      </div>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  )
}

/** Volume de cada treino como placas, a partir do zero (volume é quantidade: começar do zero não engana). */
export function VolumeBars({ points, label }: { points: { ts: number; v: number }[]; label: string }) {
  if (!points.length) return null
  const max = Math.max(...points.map((p) => p.v))
  const last = points[points.length - 1]
  return (
    <figure className="m-0">
      <div aria-hidden="true">
        <p className="mb-2 text-footnote text-soft tabular-nums">
          Último <b className="font-display text-fg">{num(last.v)} kg</b> · maior <span className="text-fg">{num(max)} kg</span>
        </p>
        <div className="flex h-32 items-end gap-1 border-b border-chart-grid">
          {points.map((p, i) => (
            <span
              key={p.ts}
              className={`block min-w-0 flex-1 rounded-t-[5px] ${i === points.length - 1 ? 'bg-chart-series-1' : 'bg-chart-series-1/45'}`}
              style={{ height: `${Math.max(4, (p.v / max) * 100)}%` }}
            />
          ))}
        </div>
        <div className="mt-1 flex justify-between text-caption tabular-nums text-subtle">
          <span>{ddmm(points[0].ts)}</span>
          {points.length > 1 && <span>{ddmm(last.ts)}</span>}
        </div>
      </div>
      <figcaption className="sr-only">{label}</figcaption>
    </figure>
  )
}
