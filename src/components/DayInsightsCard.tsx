import { useMemo } from 'react'
import { useStore } from '../store'
import { dayInsights, MIN_SAMPLE } from '../domain/dayInsights'
import { dayKeyShort } from '../domain/dayState'
import { Card } from './ui'

/**
 * "O que afeta o seu treino": compara os dias com cada item do check-in com os dias em que você
 * estava bem (src/domain/dayInsights.ts). Diz quando ainda não há dados suficientes.
 */
export function DayInsightsCard() {
  const { state } = useStore()
  const r = useMemo(() => dayInsights(state.sessions), [state.sessions])
  const known = r.insights.filter((i) => i.enough)
  const waiting = r.insights.filter((i) => !i.enough)

  return (
    <Card>
      <h2 className="text-lg font-bold">O que afeta o seu treino</h2>
      {r.checkins === 0 ? (
        <p className="mt-1 text-sm text-neutral-400">
          Antes de cada treino o app pergunta como você está. Depois de algumas semanas, aparece aqui o que de fato muda o
          seu desempenho — e o ajuste das cargas passa a usar os seus números.
        </p>
      ) : (
        <>
          <p className="mt-1 text-sm text-neutral-400">
            Desempenho = força estimada do dia comparada com o seu normal, em relação aos dias em que estava bem.
          </p>
          {known.length > 0 && (
            <ul className="mt-3 space-y-2">
              {known.map((i) => {
                const v = Math.round(Math.abs(i.diff!) * 100)
                const tone = i.diff! <= -0.01 ? 'text-amber-300' : 'text-neutral-300'
                const what = v === 0 ? 'praticamente igual' : `${v}% ${i.diff! < 0 ? 'menor' : 'maior'}`
                return (
                  <li key={i.key} className="text-sm">
                    Nos dias de <b className="text-white">{dayKeyShort(i.key)}</b>, seu desempenho foi <b className={tone}>{what}</b>
                    <span className="text-neutral-500"> ({i.n} treinos)</span>
                  </li>
                )
              })}
            </ul>
          )}
          {waiting.length > 0 && (
            <p className="mt-3 text-sm text-neutral-400">
              Ainda sem dados suficientes ({MIN_SAMPLE} treinos de cada lado):{' '}
              {waiting.map((i) => `${dayKeyShort(i.key)} ${i.n}/${MIN_SAMPLE}`).join(', ')}
              {r.control < MIN_SAMPLE ? `; dias bem ${r.control}/${MIN_SAMPLE}` : ''}. Até lá o ajuste usa a estimativa inicial.
            </p>
          )}
        </>
      )}
    </Card>
  )
}
