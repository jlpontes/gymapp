import { useState } from 'react'
import type { Report } from '../domain/analytics'
import type { TrainingBreak } from '../domain/breaks'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { Button, Card } from './ui'
import { Explain } from './Explain'
import { num } from '../lib/format'
import { recordShort } from '../domain/records'
import { periodCoachContext } from '../domain/coachAnalyses'
import { useStore } from '../store'
import { CoachButton } from './CoachButton'

const fmt = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** "24 dias sem treinar (06/11–30/11)". Se ainda não voltou, o fim é hoje. */
function breakText(b: TrainingBreak): string {
  return `${b.days} dias sem treinar (${fmt(b.from)}–${fmt(b.to)})`
}

/** Variação de treinos em palavras: "igual à semana anterior", "+2 vs mês anterior", "9 a menos que no mês anterior". */
function deltaText(r: Report): string {
  const prev = r.period === 'week' ? 'semana anterior' : 'mês anterior'
  const d = r.workouts - r.prevWorkouts
  if (d === 0) return `igual ${r.period === 'week' ? 'à' : 'ao'} ${prev}`
  if (d > 0) return `+${d} vs ${prev} (${r.prevWorkouts})`
  return `${-d} a menos que ${r.period === 'week' ? 'na' : 'no'} ${prev} (${r.prevWorkouts})`
}

function prText(r: Report): string {
  const names = [...new Set(r.prs.map((p) => p.name))]
  const list = names.slice(0, 3).join(', ') + (names.length > 3 ? ` e mais ${names.length - 3}` : '')
  if (r.prs.length === 1) return `1 recorde: ${list}`
  if (names.length === 1) return `${r.prs.length} recordes em ${list}`
  return `${r.prs.length} recordes em ${names.length} exercícios: ${list}`
}

function reportText(title: string, r: Report): string {
  const lines = [`# ${title} (${fmt(r.from)} a ${fmt(r.to - 1)})`]
  lines.push(`- Treinos: ${r.workouts} (período anterior: ${r.prevWorkouts})`)
  for (const b of r.breaks) lines.push(`- Afastamento: ${breakText(b)}`)
  lines.push(`- Séries (sem aquecimento): ${r.sets} · Reps: ${r.reps}`)
  const m = MUSCLES.filter((k) => r.muscles[k] || r.prevMuscles[k])
    .map((k) => `${MUSCLE_LABEL[k]} ${num(r.muscles[k])} (antes ${num(r.prevMuscles[k])})`)
  if (m.length) lines.push(`- Séries por músculo: ${m.join(', ')}`)
  if (r.prs.length) lines.push(`- Recordes: ${r.prs.map((p) => `${p.name} ${recordShort(p)}`).join('; ')}`)
  if (r.best) lines.push(`- Melhor evolução: ${r.best.name} (${r.best.detail})`)
  if (r.worst) lines.push(`- ${r.worst.afterBreak ? 'Queda depois do afastamento' : 'Pior evolução'}: ${r.worst.name} (${r.worst.detail})`)
  return lines.join('\n')
}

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

/**
 * Resumo curto de um período, com variação em relação ao período anterior.
 * `analyze` (Progresso): o "Copiar para o Claude" copia o texto completo da análise do período e aparece o
 * "Analisar com o Coach" (tipo "periodo"), os dois com o mesmo texto, montado no toque.
 */
export function ReportCard({ title, report, onDismiss, analyze }: { title: string; report: Report; onDismiss?: () => void; analyze?: boolean }) {
  const { state } = useStore()
  const [copied, setCopied] = useState(false)
  const r = report
  const muscles = MUSCLES.filter((k) => r.muscles[k] > 0).sort((a, b) => r.muscles[b] - r.muscles[a])
  const delta = r.workouts - r.prevWorkouts
  // queda de frequência explicada por afastamento: cor neutra
  const deltaTone = delta > 0 ? 'text-accent-fg' : delta < 0 && !r.breaks.length ? 'text-danger-fg' : 'text-muted'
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
              <b>{r.workouts}</b> treinos <span className={deltaTone}>· {deltaText(r)}</span>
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
            {r.prs.length > 0 && <span className="block text-accent-fg">{prText(r)}</span>}
            {r.best && <span className="block text-footnote">▲ {r.best.name}: {r.best.detail}</span>}
            {r.worst && (
              <span className={`block text-footnote ${r.worst.afterBreak ? 'text-muted' : 'text-danger-fg'}`}>
                {r.worst.afterBreak ? '▽' : '▼'} {r.worst.name}: {r.worst.detail}{r.worst.afterBreak && ' · depois da pausa'}
              </span>
            )}
            <span className="block text-caption text-subtle">Toque para ver como cada número é calculado</span>
          </span>
        </Explain>
      )}
      <div className="flex gap-2">
        <Button
          className="flex-1 text-footnote"
          onClick={async () => {
            await navigator.clipboard.writeText((analyze && periodCoachContext(state, r, Date.now())) || reportText(title, r))
            setCopied(true)
          }}
        >
          {copied ? 'Copiado para o Claude' : '✳ Copiar para o Claude'}
        </Button>
        {onDismiss && <Button className="text-footnote" onClick={onDismiss}>Ok</Button>}
      </div>
      {analyze && r.workouts > 0 && (
        <CoachButton
          kind="periodo"
          label={r.period === 'week' ? 'Analisar a semana com o Coach' : 'Analisar o mês com o Coach'}
          reading={r.period === 'week' ? 'sua semana' : 'seu mês'}
          build={(t) => periodCoachContext(state, r, t)}
        />
      )}
    </Card>
  )
}
