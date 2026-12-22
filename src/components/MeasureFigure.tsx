import { BodyMap } from './BodyMap'
import { BODY_MEASURE_LINES } from '../domain/bodyMap'
import type { MeasureKey } from '../domain/body'

/**
 * Corpo de frente, neutro, com a fita desenhada onde cada medida é tirada (Progresso › Corpo).
 * Linha cheia em giz = medida registrada; pontilhada e apagada = ainda sem medida (mostra onde medir).
 * A forma do corpo nunca muda com os números (seria precisão falsa): a evolução visual de verdade é a das fotos.
 * O desenho é só complemento: a lista ao lado tem os números e é o que o VoiceOver lê (`label` resume).
 */
export function MeasureFigure({ measured, label }: { measured: Set<MeasureKey>; label: string }) {
  return (
    <BodyMap
      views={['front']}
      label={label}
      overlay={() =>
        (Object.keys(BODY_MEASURE_LINES) as MeasureKey[]).map((k) => {
          const { y, x1, x2 } = BODY_MEASURE_LINES[k]
          const on = measured.has(k)
          const stroke = on ? 'var(--color-measure)' : 'var(--color-subtle)'
          return (
            <g key={k} data-measure={k} opacity={on ? 1 : 0.45} pointerEvents="none">
              <line x1={x1} x2={x2} y1={y} y2={y} stroke={stroke} strokeWidth={on ? 2 : 1.4} strokeDasharray={on ? '4 3' : '1.5 3'} strokeLinecap="round" />
              {on && (
                <>
                  <line x1={x1} x2={x1} y1={y - 4} y2={y + 4} stroke={stroke} strokeWidth="2" />
                  <line x1={x2} x2={x2} y1={y - 4} y2={y + 4} stroke={stroke} strokeWidth="2" />
                </>
              )}
            </g>
          )
        })
      }
    />
  )
}
