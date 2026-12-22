import { useId, useState } from 'react'
import { useStore } from '../store'
import { CoachError, gymcoachProvider, type CoachAction, type CoachAnalysis } from '../lib/coach'
import { useCoachConfig } from '../lib/useCoachConfig'
import { loadSaved, savedWhen, storeSaved } from '../lib/coachSaved'
import type { CoachKind } from '../domain/coachAnalyses'
import { Badge, Button } from './ui'

const ACTION: Record<CoachAction, { label: string; icon: string; tone: 'green' | 'gray' | 'amber' }> = {
  subir: { label: 'Subir', icon: '▲', tone: 'green' },
  manter: { label: 'Manter', icon: '=', tone: 'gray' },
  reduzir: { label: 'Reduzir', icon: '▼', tone: 'amber' },
}

/** Como cada tipo mostra a lista `exercicios` (gymcoach/docs/CONTRATO-TIPOS.md). Corpo: nunca tem lista. */
const LIST: Record<CoachKind, { label: string; heading?: string } | null> = {
  treino: { label: 'Ação por exercício' },
  exercicio: { label: 'Próximo treino deste exercício' },
  periodo: { label: 'Destaques do período', heading: 'Destaques' },
  corpo: null,
}

type Done = { analysis: CoachAnalysis; at: number }
type Status = { kind: 'idle' } | { kind: 'loading' } | ({ kind: 'done' } & Done) | { kind: 'error'; message: string }

export interface CoachButtonProps {
  /** Qual análise (sem = treino, o pedido de sempre) */
  kind?: CoachKind
  /** Monta o texto NO TOQUE (nunca no render). null = ainda sem dados para esta análise. */
  build: (now: number) => string | null
  /** Texto do botão (padrão: "Analisar com o Coach") */
  label?: string
  /** O que o Coach está lendo, no "carregando" (padrão: "seus treinos") */
  reading?: string
  /** Onde guardar a última análise deste lugar (ex.: "corpo", "exercicio:<id>"); reabre sem gastar a cota. */
  saveKey?: string
}

/**
 * "Analisar com o Coach": envia o mesmo texto do "Analisar com Claude" para a API do Coach (gymcoach)
 * e mostra a resposta. Só aparece se o Coach estiver configurado em Ajustes e nunca durante o treino.
 * Só chama a API quando você toca. A resposta só aconselha: nada no app muda (carga, sugestão e recorde ficam como estão).
 */
export function CoachButton(props: CoachButtonProps) {
  // lugar novo (outro exercício, outro período) = começa do zero, com a análise guardada daquele lugar
  return <CoachButtonFor key={props.saveKey ?? ''} {...props} />
}

function CoachButtonFor({ kind = 'treino', build, label = 'Analisar com o Coach', reading = 'seus treinos', saveKey }: CoachButtonProps) {
  const { state } = useStore()
  const config = useCoachConfig()
  const [status, setStatus] = useState<Status>(() => {
    const saved = saveKey ? loadSaved(saveKey) : null
    return saved ? { kind: 'done', ...saved } : { kind: 'idle' }
  })
  // a última resposta boa continua na tela se a nova der erro
  const [last, setLast] = useState<Done | null>(() => (status.kind === 'done' ? status : null))
  const titleId = useId()

  if (!config || state.active) return null

  const run = async () => {
    const context = build(Date.now())
    if (!context) {
      setStatus({ kind: 'error', message: 'Ainda não há dados suficientes para esta análise.' })
      return
    }
    setStatus({ kind: 'loading' })
    try {
      const analysis = await gymcoachProvider(config).analyze(context, kind)
      const done = { analysis, at: Date.now() }
      if (saveKey) storeSaved(saveKey, done)
      setLast(done)
      setStatus({ kind: 'done', ...done })
    } catch (e) {
      setStatus({ kind: 'error', message: e instanceof CoachError ? e.message : 'Algo deu errado ao falar com o Coach. Tente de novo.' })
    }
  }

  const loading = status.kind === 'loading'
  const list = LIST[kind]
  const shown = status.kind === 'done' ? status : status.kind === 'error' ? last : null
  const items = shown && list ? shown.analysis.exercicios : []
  const again = label.replace(/^Analisar/, 'Analisar de novo')
  return (
    <div className="space-y-2">
      <Button className="w-full" onClick={run} disabled={loading} aria-busy={loading}>
        {loading ? 'Analisando…' : shown ? again : label}
      </Button>

      <div role="status" aria-live="polite">
        {loading ? (
          <p className="text-center text-footnote text-muted">O Coach está lendo {reading}. Pode levar até 30 segundos.</p>
        ) : (
          <p className="text-center text-caption text-subtle">Cada toque usa 1 das 20 análises do dia do Coach.</p>
        )}
      </div>

      {status.kind === 'error' && (
        <p role="alert" className="rounded-control bg-danger/15 p-3 text-footnote text-danger-fg ring-1 ring-danger/40">
          {status.message}
        </p>
      )}

      {shown && !loading && (
        <section aria-labelledby={titleId} className="space-y-3 rounded-card bg-surface p-4 ring-1 ring-info/40">
          <div>
            <h3 id={titleId} className="font-bold">Análise do Coach</h3>
            <p className="text-caption text-subtle">
              De {savedWhen(shown.at)}.{saveKey && ' Fica guardada neste iPhone: ver de novo não gasta análise.'}
            </p>
          </div>
          <p className="text-footnote text-soft">{shown.analysis.resumo}</p>

          {list && items.length > 0 && (
            <div className="space-y-1">
              {list.heading && <h4 className="text-footnote font-bold text-muted">{list.heading}</h4>}
              <ul className="divide-y divide-line rounded-control bg-surface-2/60" aria-label={list.label}>
                {items.map((e) => {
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
            </div>
          )}

          {shown.analysis.alertas.length > 0 && (
            <div className="rounded-control bg-warning/10 p-3 ring-1 ring-warning/35">
              <h4 className="text-footnote font-bold text-warning-fg">Alertas</h4>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-footnote text-soft">
                {shown.analysis.alertas.map((t, i) => <li key={i}>{t}</li>)}
              </ul>
            </div>
          )}

          <p className="text-caption text-subtle">
            {kind === 'corpo' ? 'Só um conselho: nada foi mudado no app.' : 'Só um conselho: nada foi mudado no app. A carga quem decide é você, no dia.'}
          </p>
        </section>
      )}
    </div>
  )
}
