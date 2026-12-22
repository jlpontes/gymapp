import { useState } from 'react'
import type { Report } from '../domain/analytics'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { breakText, prText, reportCopyText, reportDeltaText, shortDate } from '../domain/reportText'
import { Button, Card } from './ui'
import { Explain } from './Explain'
import { num } from '../lib/format'

const fmt = shortDate

function explainText(r: Report) {
  const unit = r.period === 'week' ? 'a semana' : 'o mês'
  return {
    what: `Resumo dos treinos finalizados de ${fmt(r.from)} a ${fmt(r.to - 1)}, comparado com ${unit} anterior.`,
    how: (
      <ul className="list-disc space-y-1 pl-5">
        <li><b>Treinos</b>: quantos você finalizou no período.</li>
        <li><b>Séries e reps</b>: séries marcadas como feitas, sem aquecimento (cada mini-série do Myo-Reps conta uma). Isometria não soma reps.</li>
        <li><b>Por músculo</b>: cada série conta 1 para o músculo principal e 0,5 para os secundários; no Myo-Reps, ativação = 1 e cada 2 minis = 1.</li>
        <li><b>Recordes</b>: maior carga, mais reps com uma carga (recorde de reps) ou maior 1RM estimado já registrados no exercício; um por exercício em cada treino. Aquecimento não conta.</li>
        <li><b>▲ / ▼</b>: o exercício que mais subiu e o que mais caiu, comparando o último treino do período com o último antes dele (pelo 1RM estimado).</li>
      </ul>
    ),
    note: r.breaks.length
      ? 'Houve um afastamento (14 dias ou mais sem treinar) neste período. Queda de carga logo depois da volta é esperada: aparece em cinza, não em vermelho. Os recordes continuam valendo.'
      : undefined,
  }
}

/** Resumo curto de um período, com variação em relação ao período anterior. `onOpen` abre o relatório completo. */
export function ReportCard({ title, report, onDismiss, onOpen }: { title: string; report: Report; onDismiss?: () => void; onOpen?: () => void }) {
  const [copied, setCopied] = useState(false)
  const r = report
  const muscles = MUSCLES.filter((k) => r.muscles[k] > 0).sort((a, b) => r.muscles[b] - r.muscles[a])
  const delta = r.workouts - r.prevWorkouts
  // queda sem explicação: laranja (atenção); explicada por afastamento: cor neutra. Nunca vermelho (vermelho é só apagar e erro).
  const deltaTone = delta > 0 ? 'text-accent-fg' : delta < 0 && !r.breaks.length ? 'text-warning-fg' : 'text-muted'
  return (
    <Card className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        <span className="text-caption text-subtle">{fmt(r.from)}–{fmt(r.to - 1)}</span>
      </div>
      {r.workouts === 0 ? (
        <p className="text-footnote text-muted">Nenhum treino neste período.</p>
      ) : (
        <Explain title={`${title}: como ler`} text={explainText(r)} className="block w-full" icon={false}>
          <span className="block space-y-1.5 text-body">
            <span className="block">
              <b>{r.workouts}</b> treinos <span className={deltaTone}>· {reportDeltaText(r)}</span>
            </span>
            {r.breaks.map((b) => (
              <span key={b.from} className="block text-footnote text-info-fg"><span aria-hidden="true">⏸ </span>{breakText(b)}</span>
            ))}
            <span className="block"><b>{r.sets}</b> séries · <b>{r.reps}</b> reps</span>
            {muscles.length > 0 && (
              <span className="block text-footnote text-soft">
                Por músculo: {muscles.map((k) => `${MUSCLE_LABEL[k]} ${num(r.muscles[k])}`).join(' · ')}
              </span>
            )}
            {r.prs.length > 0 && <span className="block text-accent-fg">{prText(r.prs)}</span>}
            {r.best && <span className="block text-footnote">▲ {r.best.name}: {r.best.detail}</span>}
            {r.worst && (
              <span className={`block text-footnote ${r.worst.afterBreak ? 'text-muted' : 'text-warning-fg'}`}>
                {r.worst.afterBreak ? '▽' : '▼'} {r.worst.name}: {r.worst.detail}{r.worst.afterBreak && ' · depois da pausa'}
              </span>
            )}
            <span className="block text-caption text-subtle">Toque para ver como cada número é calculado</span>
          </span>
        </Explain>
      )}
      {onOpen && <Button className="w-full text-footnote" onClick={onOpen}>Ver relatório completo</Button>}
      <div className="flex gap-2">
        <Button
          className="flex-1 text-footnote"
          onClick={async () => {
            await navigator.clipboard.writeText(reportCopyText(title, r))
            setCopied(true)
          }}
        >
          {copied ? 'Copiado para o Claude' : '✳ Copiar para o Claude'}
        </Button>
        {onDismiss && <Button className="text-footnote" onClick={onDismiss}>Ok</Button>}
      </div>
    </Card>
  )
}
