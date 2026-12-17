import { useId, useState } from 'react'
import { useStore } from '../store'
import { CoachError, coachContext, gymcoachProvider, type CoachAction, type CoachAnalysis } from '../lib/coach'
import { useCoachConfig } from '../lib/useCoachConfig'
import type { Session } from '../types'
import { Badge, Button } from './ui'

const ACTION: Record<CoachAction, { label: string; icon: string; tone: 'green' | 'gray' | 'amber' }> = {
  subir: { label: 'Subir', icon: '▲', tone: 'green' },
  manter: { label: 'Manter', icon: '=', tone: 'gray' },
  reduzir: { label: 'Reduzir', icon: '▼', tone: 'amber' },
}

type Status = { kind: 'idle' } | { kind: 'loading' } | { kind: 'done'; analysis: CoachAnalysis } | { kind: 'error'; message: string }

/**
 * "Analisar com o Coach": envia o mesmo texto do "Analisar com Claude" para a API do Coach (gymcoach)
 * e mostra a resposta. Só aparece se o Coach estiver configurado em Ajustes e nunca durante o treino.
 * A resposta só aconselha: nada no app muda (carga, sugestão e recorde ficam como estão).
 */
export function CoachButton({ focus }: { focus?: Session }) {
  const { state } = useStore()
  const config = useCoachConfig()
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const titleId = useId()

  if (!config || state.active) return null

  const run = async () => {
    setStatus({ kind: 'loading' })
    try {
      const analysis = await gymcoachProvider(config).analyze(coachContext(state, focus, Date.now()))
      setStatus({ kind: 'done', analysis })
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof CoachError ? e.message : 'Algo deu errado ao falar com o Coach. Tente de novo.' })
    }
  }

  const loading = status.kind === 'loading'
  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={run} disabled={loading} aria-busy={loading}>
        {loading ? 'Analisando…' : status.kind === 'done' ? 'Analisar de novo com o Coach' : 'Analisar com o Coach'}
      </Button>

      <div role="status" aria-live="polite">
        {loading && <p className="text-center text-footnote text-muted">O Coach está lendo seus treinos. Pode levar até 30 segundos.</p>}
      </div>

      {status.kind === 'error' && (
        <p role="alert" className="rounded-control bg-danger/15 p-3 text-footnote text-danger-fg ring-1 ring-danger/40">
          {status.message}
        </p>
      )}

      {status.kind === 'done' && (
        <section aria-labelledby={titleId} className="space-y-3 rounded-card bg-surface p-4 ring-1 ring-info/40">
          <h3 id={titleId} className="font-bold">Análise do Coach</h3>
          <p className="text-footnote text-soft">{status.analysis.resumo}</p>

          {status.analysis.exercicios.length > 0 && (
            <ul className="divide-y divide-line rounded-control bg-surface-2/60" aria-label="Ação por exercício">
              {status.analysis.exercicios.map((e) => {
                const a = ACTION[e.acao]
                return (
                  <li key={e.nome} className="px-3 py-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <p className="min-w-0 font-semibold leading-snug">{e.nome}</p>
                      <Badge tone={a.tone}>
                        <span aria-hidden>{a.icon}</span>
                        {a.label}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-caption text-muted">{e.motivo}</p>
                  </li>
                )
              })}
            </ul>
          )}

          {status.analysis.alertas.length > 0 && (
            <div className="rounded-control bg-warning/10 p-3 ring-1 ring-warning/35">
              <h4 className="text-footnote font-bold text-warning-fg">Alertas</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-footnote text-soft">
                {status.analysis.alertas.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          )}

          <p className="text-caption text-subtle">Só um conselho: nada foi mudado no app. A carga quem decide é você, no dia.</p>
        </section>
      )}
    </div>
  )
}
