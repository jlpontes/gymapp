import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { Button, Segmented, Sheet } from './ui'
import { offLabel, returnStatus } from '../domain/retorno'
import { BODY_PART_ARTICLE, BODY_PART_SHORT } from '../domain/bodyParts'
import type { TimelineEvent } from '../types'

const DAY = 86_400_000
const shortDate = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const WEEK_OPTIONS = [2, 3, 4, 6, 8].map((w) => ({ value: w, label: `${w} sem` }))

function injuryLine(ev: TimelineEvent, now: number) {
  const part = BODY_PART_SHORT[ev.bodyPart!]
  const when =
    ev.clearedAt == null ? 'sem data de liberação'
    : ev.clearedAt > now ? `liberação prevista ${shortDate(ev.clearedAt)}`
    : `liberada em ${shortDate(ev.clearedAt)}`
  return `Lesão: ${part}${ev.immobilized ? ' (imobilizada)' : ''}, ${when}. Exercícios que usam ${BODY_PART_ARTICLE[ev.bodyPart!]} começam mais leves e com aviso.`
}

/**
 * Aviso da volta de afastamento na tela Hoje (o líder encaixa em screens/Home.tsx).
 * Some sozinho quando você está treinando em dia e sem lesão recente. Nunca aparece no treino.
 */
export function ReturnBanner() {
  const { state } = useStore()
  const now = useNow()
  const [open, setOpen] = useState(false)
  const status = useMemo(
    () => returnStatus({ sessions: state.sessions, events: state.events, meta: state.meta, now }),
    [state.sessions, state.events, state.meta, now],
  )
  if (!status || state.active) return null
  const { phase, offDays, discount, endsAt, injuries, plan } = status
  const main =
    phase === 'break' ? `Você ficou ${offLabel(offDays)} sem treinar. Hoje as cargas sugeridas estão reduzidas em cerca de −${Math.round(discount * 100)}%, arredondadas para baixo em cada exercício (alguns ficam um pouco mais leves).${offDays > 112 ? ' Na 1ª semana, faça 1 série a menos.' : ''}`
    : phase === 'ramp' ? `Voltando de ${offLabel(offDays)} parado: a carga sugerida sobe a cada treino bom até a de antes${endsAt ? ` (por volta de ${shortDate(endsAt)}; cada exercício no seu ritmo)` : ''}.`
    : phase === 'plan' ? `Modo retorno ligado: cargas reduzidas subindo até o normal${endsAt ? ` em ${shortDate(endsAt)}` : ''}.`
    : null
  return (
    <section aria-label="Volta do afastamento" className="mb-3 space-y-2 rounded-card bg-info/10 p-4 text-footnote ring-1 ring-info/40">
      <p className="font-bold text-info-fg">{phase === 'injury' ? 'Lesão recente' : 'Volta do afastamento'}</p>
      {main && <p className="text-neutral-200">{main}</p>}
      {injuries.map((ev) => (
        <p key={ev.id} className="text-neutral-200">{injuryLine(ev, now)}</p>
      ))}
      <p className="text-caption text-muted">Seus recordes continuam guardados: são a meta da volta, não uma cobrança.</p>
      <button onClick={() => setOpen(true)} className="-mb-2 min-h-11 pr-4 text-footnote font-semibold text-info-fg">
        {plan ? `Modo retorno: ${plan.weeks} semanas` : 'Modo retorno…'}
      </button>
      {open && <ReturnPlanSheet onClose={() => setOpen(false)} />}
    </section>
  )
}

/** Ligar/desligar o modo retorno manual e escolher em quantas semanas voltar ao normal. */
export function ReturnPlanSheet({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore()
  const plan = state.meta.returnPlan
  const now = useNow()
  const active = !!plan && now < plan.startedAt + plan.weeks * 7 * DAY
  const [weeks, setWeeks] = useState(plan?.weeks ?? 4)
  return (
    <Sheet title="Modo retorno" onClose={onClose}>
      <div className="space-y-4 text-footnote">
        <p className="text-soft">
          Para quando você volta de pausa, lesão ou doença e quer subir aos poucos. As cargas sugeridas partem do que
          você fez por último e sobem a cada treino bom até a carga de antes, no prazo escolhido.
        </p>
        <p className="text-muted">
          Pausas de mais de 2 semanas já são percebidas sozinhas; use isto para escolher o prazo ou quando treinou leve
          sem parar de vez. Seus recordes não mudam.
        </p>
        <div>
          <p className="mb-1 font-medium text-muted">Voltar ao normal em</p>
          <Segmented options={WEEK_OPTIONS} value={weeks} onChange={setWeeks} />
        </div>
        <Button
          variant="primary"
          className="w-full text-lg"
          onClick={() => {
            const startedAt = active && plan ? plan.startedAt : Date.now()
            update((d) => { d.meta.returnPlan = { startedAt, weeks } })
            onClose()
          }}
        >
          {active ? 'Salvar prazo' : 'Ligar modo retorno'}
        </Button>
        {active && (
          <Button
            className="w-full"
            onClick={() => {
              update((d) => { delete d.meta.returnPlan })
              onClose()
            }}
          >
            Desligar modo retorno
          </Button>
        )}
      </div>
    </Sheet>
  )
}
