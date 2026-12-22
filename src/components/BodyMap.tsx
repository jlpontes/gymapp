import { useId, type ReactNode } from 'react'
import type { Muscle } from '../types'
import { BODY_DETAILS, BODY_PLATES, BODY_VIEW_SIZE, type BodyView } from '../domain/bodyMap'
import type { HeatLevel } from '../domain/volume'

const GAP = 20
const MARGIN = 10

/**
 * Mapa do corpo (frente e costas) em placas geométricas. Componente único do app:
 * - modo volume (Progresso › Músculos): `levels` pinta cada músculo com os tokens heat-0…5 (faixas fixas);
 *   o nível 5 ("acima da faixa comum") ganha listras, para não depender só da cor;
 * - base para o modo medidas (frente Corpo): sem `levels` o corpo fica neutro; `views={['front']}` mostra só a frente
 *   e `overlay` desenha por cima de cada vista, nas coordenadas dela (200 × 440, eixo do corpo em x = 100).
 *
 * Nunca é a única fonte da informação: a tela que usa o mapa mostra a lista com os números ao lado.
 * Para o VoiceOver o mapa é uma imagem com `label` (resumo em texto); as placas não recebem foco.
 * Toque numa placa chama `onSelect` (placas pequenas, por isso `data-small-target-ok`: a lista é o alvo principal).
 */
export function BodyMap({
  levels,
  selected = null,
  onSelect,
  views = ['front', 'back'],
  overlay,
  label,
  className = '',
}: {
  /** Nível de cor (0–5) de cada músculo. Sem `levels`: corpo neutro. */
  levels?: Partial<Record<Muscle, HeatLevel>>
  /** Músculo destacado (contorno claro) */
  selected?: Muscle | null
  onSelect?: (m: Muscle) => void
  views?: BodyView[]
  /** Desenho extra por cima de cada vista (ex.: linhas das medidas) */
  overlay?: (view: BodyView) => ReactNode
  /** Resumo em texto para o VoiceOver */
  label: string
  className?: string
}) {
  const hatch = `hatch-${useId().replace(/:/g, '')}`
  const width = MARGIN * 2 + views.length * BODY_VIEW_SIZE.width + (views.length - 1) * GAP
  const neutral = 'color-mix(in srgb, var(--color-heat-0) 55%, var(--color-surface))'
  return (
    <svg
      viewBox={`0 0 ${width} ${BODY_VIEW_SIZE.height}`}
      className={`block w-full ${className}`}
      role="img"
      aria-label={label}
      data-small-target-ok
    >
      <defs>
        <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-surface)" strokeOpacity="0.55" strokeWidth="2" />
        </pattern>
      </defs>
      {views.map((view, vi) => {
        const plates = BODY_PLATES.filter((p) => p.view === view)
        const x = MARGIN + vi * (BODY_VIEW_SIZE.width + GAP)
        return (
          <g key={view} transform={`translate(${x} 0)`} data-view={view}>
            {plates.map((p) => {
              const level = p.muscle && levels ? (levels[p.muscle] ?? 0) : undefined
              const fill = level == null ? (p.muscle && !levels ? 'var(--color-heat-0)' : neutral) : `var(--color-heat-${level})`
              const tap = p.muscle && onSelect ? () => onSelect(p.muscle!) : undefined
              return (
                <g key={p.id} onClick={tap} className={tap ? 'cursor-pointer' : undefined}>
                  <path
                    d={p.d}
                    data-muscle={p.muscle}
                    data-level={level}
                    fill={fill}
                    stroke="var(--color-surface)"
                    strokeWidth="2.4"
                    strokeLinejoin="round"
                    style={{ transition: 'fill 200ms ease-out' }}
                  />
                  {level === 5 && <path d={p.d} fill={`url(#${hatch})`} pointerEvents="none" />}
                </g>
              )
            })}
            {BODY_DETAILS[view].map((d) => (
              <path key={d} d={d} fill="none" stroke="var(--color-surface)" strokeOpacity="0.55" strokeWidth="1.2" strokeLinecap="round" pointerEvents="none" />
            ))}
            {selected &&
              plates
                .filter((p) => p.muscle === selected)
                .map((p) => (
                  <path key={`sel-${p.id}`} d={p.d} fill="none" stroke="var(--color-fg)" strokeWidth="2" strokeLinejoin="round" pointerEvents="none" />
                ))}
            {overlay?.(view)}
          </g>
        )
      })}
    </svg>
  )
}
