import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { useNow } from '../lib/useNow'
import { Card } from './ui'
import { Explain } from './Explain'
import { RECORD_NEW_DAYS, recordShort, recordsList, type RecordsListItem } from '../domain/records'
import { kg, num } from '../lib/format'

const short = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const VISIBLE = 6

/** O recorde principal do exercício numa linha: carga e 1RM, ou reps (peso do corpo), ou duração (isometria). */
function mainText(i: RecordsListItem): string {
  const r = i.records
  if (i.maxLoad) {
    const rm = i.bestE1rm && !r.bodyweight ? ` · 1RM est. ${kg(i.bestE1rm.value)}` : ''
    return `${num(i.maxLoad.value)} kg × ${i.maxLoad.reps}${rm}`
  }
  if (r.mostReps) return `${r.mostReps.reps} reps`
  if (r.longestHold) return `${r.longestHold.value} s`
  return ''
}

/** Progresso › Exercícios: lista de recordes, o mais recente primeiro. Toque abre o exercício. */
export function RecordsPanel() {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const [all, setAll] = useState(false)
  const items = useMemo(() => recordsList(state.sessions, state.library, now), [state.sessions, state.library, now])
  if (!items.length) return null
  const shown = all ? items : items.slice(0, VISIBLE)

  return (
    <Card className="space-y-1 !px-0 !pb-2">
      <div className="px-4">
        <Explain
          heading
          title="Recordes"
          className="-mt-2 font-bold"
          text={{
            what: 'O recorde de cada exercício: maior carga (com as reps feitas com ela) e melhor 1RM estimado. No peso do corpo, mais reps numa série; na isometria, a maior duração completada.',
            how: `Ordem: o recorde mais recente primeiro. O ★ e a palavra "novo" marcam recordes dos últimos ${RECORD_NEW_DAYS} dias. Só séries feitas contam; aquecimento não conta. Exercícios arquivados ficam no fim: o recorde continua existindo.`,
            period: 'Todo o histórico.',
          }}
        >
          Recordes
        </Explain>
      </div>
      <ul className="divide-y divide-line">
        {shown.map((i) => (
          <li key={i.id}>
            <button onClick={() => nav.openExercise(i.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-white/5">
              <span className="min-w-0 flex-1">
                <span className={`block truncate font-semibold ${i.archived ? 'text-muted' : ''}`}>
                  {i.name}
                  {i.archived && <span className="font-normal text-subtle"> · arquivado</span>}
                </span>
                <span className="block text-caption tabular-nums text-soft">{mainText(i)}</span>
              </span>
              <span className="shrink-0 text-right text-caption tabular-nums">
                {i.isNew && (
                  <span className="block font-semibold text-fg">
                    <span aria-hidden="true">★ </span>Recorde novo
                  </span>
                )}
                {i.last && (
                  <span className="block text-subtle">
                    {recordShort(i.last)} · {short(i.last.ts)}
                  </span>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {items.length > VISIBLE && (
        <div className="px-4 pt-1">
          <button
            aria-expanded={all}
            onClick={() => setAll((v) => !v)}
            className="min-h-11 w-full rounded-control text-footnote font-semibold text-soft ring-1 ring-line-strong active:bg-white/5"
          >
            {all ? 'Mostrar menos' : `Ver todos (${items.length})`}
          </button>
        </div>
      )}
    </Card>
  )
}
