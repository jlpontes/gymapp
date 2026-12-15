import { useState } from 'react'
import type { Report } from '../domain/analytics'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { Button, Card } from './ui'
import { num } from '../lib/format'

const fmt = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

export function reportText(title: string, r: Report): string {
  const lines = [`# ${title} (${fmt(r.from)} a ${fmt(r.to - 1)})`]
  lines.push(`- Treinos: ${r.workouts} (período anterior: ${r.prevWorkouts})`)
  lines.push(`- Séries: ${r.sets} · Reps: ${r.reps}`)
  const m = MUSCLES.filter((k) => r.muscles[k] || r.prevMuscles[k])
    .map((k) => `${MUSCLE_LABEL[k]} ${num(r.muscles[k])} (antes ${num(r.prevMuscles[k])})`)
  if (m.length) lines.push(`- Séries por músculo: ${m.join(', ')}`)
  if (r.prs.length) lines.push(`- Recordes: ${r.prs.map((p) => `${p.name} ${p.kind} ${num(p.value)} kg`).join('; ')}`)
  if (r.best) lines.push(`- Melhor evolução: ${r.best.name} (${r.best.detail})`)
  if (r.worst) lines.push(`- Pior evolução: ${r.worst.name} (${r.worst.detail})`)
  return lines.join('\n')
}

/** Resumo curto de um período, com variação em relação ao período anterior. */
export function ReportCard({ title, report, onDismiss }: { title: string; report: Report; onDismiss?: () => void }) {
  const [copied, setCopied] = useState(false)
  const r = report
  const muscles = MUSCLES.filter((k) => r.muscles[k] > 0).sort((a, b) => r.muscles[b] - r.muscles[a])
  const delta = r.workouts - r.prevWorkouts
  return (
    <Card className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="font-bold">{title}</h2>
        <span className="text-xs text-neutral-500">{fmt(r.from)}–{fmt(r.to - 1)}</span>
      </div>
      {r.workouts === 0 ? (
        <p className="text-sm text-neutral-400">Nenhum treino neste período.</p>
      ) : (
        <ul className="space-y-1.5 text-[15px]">
          <li>
            <b>{r.workouts}</b> treinos{' '}
            <span className={delta > 0 ? 'text-emerald-400' : delta < 0 ? 'text-red-300' : 'text-neutral-500'}>
              ({delta > 0 ? '+' : ''}{delta} vs anterior)
            </span>
          </li>
          <li><b>{r.sets}</b> séries · <b>{r.reps}</b> reps</li>
          {muscles.length > 0 && (
            <li className="text-sm text-neutral-300">
              {muscles.map((k) => `${MUSCLE_LABEL[k]} ${num(r.muscles[k])}`).join(' · ')}
            </li>
          )}
          {r.prs.length > 0 && <li className="text-emerald-300">{r.prs.length} recorde{r.prs.length > 1 ? 's' : ''}: {[...new Set(r.prs.map((p) => p.name))].slice(0, 3).join(', ')}</li>}
          {r.best && <li className="text-sm">▲ {r.best.name}: {r.best.detail}</li>}
          {r.worst && <li className="text-sm text-red-300">▼ {r.worst.name}: {r.worst.detail}</li>}
        </ul>
      )}
      <div className="flex gap-2">
        <Button
          className="flex-1 text-sm"
          onClick={async () => {
            await navigator.clipboard.writeText(reportText(title, r))
            setCopied(true)
          }}
        >
          {copied ? 'Copiado para o Claude' : '✳ Copiar para o Claude'}
        </Button>
        {onDismiss && <Button className="text-sm" onClick={onDismiss}>Ok</Button>}
      </div>
    </Card>
  )
}
