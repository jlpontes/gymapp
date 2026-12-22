import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { Button, Card, Segmented, Sheet, Switch } from './ui'
import { Explain } from './Explain'
import {
  buildPeriodReport, defaultPeriod, periodOf, shiftPeriod, stepPeriod, weekStreak, type Period, type PeriodReport, type ReportInput, type ReportKind,
  type WeekMark,
} from '../domain/reports'
import {
  bodyLine, compareCaption, compareRows, contextNotes, highlightText, monthName, muscleLines, musclesTitle, periodReportText, periodSubtitle,
  periodTitle, prLine, shortDate, startedNote, streakText, summaryLine, type DeltaTone,
} from '../domain/reportText'
import { imageFileName, renderReportImage, reportImageModel, shareImage } from '../lib/reportImage'
import { num } from '../lib/format'
import { periodCoachContext } from '../domain/coachAnalyses'
import { AnalysisButtons } from './ClaudeButton'

const KINDS: { value: ReportKind; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
  { value: 'year', label: 'Ano' },
  { value: 'routine', label: 'Ficha' },
]

const STEP_LABEL: Record<ReportKind, [string, string]> = {
  week: ['Semana anterior', 'Próxima semana'],
  month: ['Mês anterior', 'Próximo mês'],
  year: ['Ano anterior', 'Próximo ano'],
  routine: ['Ficha anterior', 'Próxima ficha'],
}

/** Cor da diferença: subiu = lima; caiu sem pausa = laranja (atenção, com ▼); caiu com pausa ou lesão = neutro (▽). */
const TONE: Record<DeltaTone, string> = { up: 'text-accent-fg', down: 'text-warning-fg', paused: 'text-muted', same: 'text-muted' }

function useReportInput(): ReportInput {
  const { state } = useStore()
  return useMemo(
    () => ({
      sessions: state.sessions, library: state.library, events: state.events, body: state.body,
      goal: state.settings.weeklyGoal, routines: state.routines, meta: state.meta,
    }),
    [state.sessions, state.library, state.events, state.body, state.settings.weeklyGoal, state.routines, state.meta],
  )
}

/** Progresso › Painel: sequência de semanas na meta e os botões dos relatórios. */
export function ReportsCard() {
  const input = useReportInput()
  const now = useNow()
  const [open, setOpen] = useState<ReportKind | null>(null)
  const streak = useMemo(() => weekStreak(input.sessions, input.goal, now, input.events), [input, now])
  const lastWeek = useMemo(() => buildPeriodReport(input, shiftPeriod(periodOf('week', now), -1), now), [input, now])
  const month = useMemo(() => buildPeriodReport(input, periodOf('month', now), now), [input, now])
  return (
    <Card className="space-y-3">
      <Explain
        heading
        title="Relatórios"
        className="-mt-2 font-bold"
        text={{
          what: 'Semana, mês, ano e cada ficha, com recordes, semanas na meta e a comparação com o período anterior. Use as setas para ver períodos antigos.',
          how: 'Período em andamento compara com o mesmo número de dias do anterior (1 a 22/12 × 1 a 22/11). Períodos de tamanhos diferentes (meses, fichas) comparam por semana. Pausa de 14+ dias e lesão registrada explicam uma queda: aparecem em cinza, nunca como piora.',
          period: `Sequência: semanas seguidas com pelo menos ${input.goal} treinos (meta em Ajustes). A semana em andamento não quebra a sequência; semana com lesão registrada (até a liberação) fica congelada.`,
        }}
      >
        Relatórios
      </Explain>
      <p className="text-footnote font-semibold text-accent-fg">{streakText(streak)}</p>
      <div className="space-y-1 text-footnote text-soft">
        <p><span className="text-muted">Semana passada: </span>{summaryLine(lastWeek)}</p>
        <p><span className="text-muted">{monthName(month.period.from).replace(/^./, (c) => c.toUpperCase())} até hoje: </span>{summaryLine(month)}</p>
      </div>
      <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="Abrir relatório">
        {KINDS.map((k) => (
          <Button key={k.value} aria-label={`${k.label}: abrir relatório`} onClick={() => setOpen(k.value)}>{k.label}</Button>
        ))}
      </div>
      {open && <ReportSheet initial={open} onClose={() => setOpen(null)} />}
    </Card>
  )
}

/** Marcas das semanas do período: ✓ na meta, o número se não bateu, "–" pausa, "+" lesão, "…" em andamento. */
function WeekMarks({ weeks, goal }: { weeks: WeekMark[]; goal: number }) {
  if (weeks.length < 2) return null
  const glyph = (w: WeekMark) => (w.state === 'met' ? '✓' : w.state === 'current' ? '…' : w.state === 'paused' ? '–' : w.state === 'injury' ? '+' : String(w.count))
  const tone = (w: WeekMark) => (w.state === 'met' ? 'bg-accent/15 text-accent-fg' : w.state === 'missed' ? 'bg-surface-2 text-soft' : 'bg-surface-2 text-subtle')
  const spoken = weeks
    .map((w) => `semana de ${shortDate(w.from)}: ${w.state === 'met' ? 'na meta' : w.state === 'current' ? 'em andamento' : w.state === 'paused' ? 'pausa' : w.state === 'injury' ? 'lesão' : `${w.count} de ${goal}`}`)
    .join('; ')
  return (
    <div>
      <p className="sr-only">Semanas: {spoken}</p>
      <div className="flex flex-wrap gap-1" aria-hidden>
        {weeks.map((w) => (
          <span key={w.from} className={`grid h-8 min-w-8 place-items-center rounded-lg px-1 text-caption font-bold tabular-nums ${tone(w)}`}>{glyph(w)}</span>
        ))}
      </div>
      <p className="mt-1 text-caption text-subtle" aria-hidden>✓ na meta · número = treinos · – pausa · + lesão · … em andamento</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h3 className="text-caption font-bold uppercase tracking-wider text-subtle">{title}</h3>
      {children}
    </section>
  )
}

function CompareTable({ r }: { r: PeriodReport }) {
  const rows = compareRows(r)
  const caption = compareCaption(r)
  if (!rows.length) return caption ? <p className="text-footnote text-muted">{caption}</p> : null
  return (
    <table className="w-full text-footnote tabular-nums">
      <caption className="mb-1.5 text-left text-caption text-muted">{caption}</caption>
      <thead>
        <tr className="text-caption text-subtle">
          <th scope="col" className="py-1 text-left font-semibold"><span className="sr-only">Número</span></th>
          <th scope="col" className="py-1 text-right font-semibold">{r.inProgress ? 'Até hoje' : 'Este'}</th>
          <th scope="col" className="py-1 text-right font-semibold">Antes</th>
          <th scope="col" className="py-1 text-right font-semibold">Diferença</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-line">
        {rows.map((row) => (
          <tr key={row.label}>
            <th scope="row" className="py-1.5 pr-2 text-left font-normal text-soft">{row.label}</th>
            <td className="py-1.5 text-right font-semibold">{row.cur}</td>
            <td className="py-1.5 text-right text-muted">{row.prev}</td>
            <td className={`py-1.5 text-right font-semibold ${TONE[row.tone]}`}>
              <span aria-hidden>{row.delta}</span>
              <span className="sr-only">{row.spoken}</span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function MonthsBars({ r }: { r: PeriodReport }) {
  if (!r.months?.length) return null
  const max = Math.max(1, ...r.months.map((m) => m.workouts))
  return (
    <Section title="Treinos por mês">
      <ul className="space-y-1">
        {r.months.map((m) => {
          const name = new Date(m.from).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '')
          return (
            <li key={m.from} className="flex items-center gap-2 text-footnote">
              <span className="w-10 shrink-0 text-muted">{name}</span>
              <span className="h-3 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden>
                {m.workouts > 0 && <span className="block h-full rounded-full bg-accent" style={{ width: `${(m.workouts / max) * 100}%` }} />}
              </span>
              <span className={`w-16 shrink-0 text-right tabular-nums ${m.paused ? 'text-subtle' : 'font-semibold'}`}>{m.paused ? 'pausa' : m.workouts}</span>
            </li>
          )
        })}
      </ul>
      {r.bestMonth && <p className="text-caption text-muted">Melhor mês: {monthName(r.bestMonth.from)} ({r.bestMonth.workouts} treinos{r.bestMonth.prs ? `, ${r.bestMonth.prs} recordes` : ''}).</p>}
    </Section>
  )
}

/** Prévia da imagem para compartilhar. Peso e cintura desligados a cada vez que abre. */
function ImagePreview({ r, onClose }: { r: PeriodReport; onClose: () => void }) {
  const [includeBody, setIncludeBody] = useState(false)
  const [img, setImg] = useState<{ url: string; blob: Blob } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  // a imagem só é refeita quando o conteúdo muda (não a cada atualização da tela)
  const fresh = reportImageModel(r, { includeBody })
  const key = JSON.stringify(fresh)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const model = useMemo(() => fresh, [key])
  const hasBody = r.body.weight != null || r.body.waist != null
  useEffect(() => {
    let url: string | null = null
    let alive = true
    renderReportImage(model)
      .then((blob) => {
        if (!alive) return
        url = URL.createObjectURL(blob)
        setImg({ url, blob })
      })
      .catch((e: Error) => alive && setError(e.message))
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [model])
  return (
    <div className="space-y-3 rounded-card bg-surface p-3 ring-1 ring-line">
      <p className="text-footnote text-muted">A imagem é feita aqui no iPhone e só sai quando você escolhe para onde. Leva números de treino; nunca fotos, notas, check-in ou lesões.</p>
      {hasBody && (
        <Switch on={includeBody} onChange={setIncludeBody} className="rounded-control bg-surface-2 px-3 text-footnote">Incluir peso e cintura</Switch>
      )}
      {error && <p className="text-footnote text-danger-fg">{error}</p>}
      {img ? (
        <img src={img.url} alt={`Prévia da imagem: ${model.alt}`} className="mx-auto w-full max-w-xs rounded-control ring-1 ring-line" />
      ) : (
        !error && <p className="text-footnote text-subtle" role="status">Gerando a imagem…</p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="primary"
          disabled={!img}
          onClick={async () => {
            if (!img) return
            const res = await shareImage(img.blob, imageFileName(r))
            setStatus(res === 'downloaded' ? 'Imagem salva em Downloads.' : res === 'shared' ? 'Imagem enviada.' : null)
          }}
        >
          Compartilhar
        </Button>
        <Button onClick={onClose}>Fechar prévia</Button>
      </div>
      {status && <p className="text-footnote text-muted" role="status">{status}</p>}
    </div>
  )
}

/**
 * Semana ou mês já fechados: "Analisar com Claude" (copia) e "Analisar com o Coach" (tipo "periodo"), com o mesmo texto,
 * montado no toque. Período em andamento não: a comparação do Coach é com o período anterior inteiro.
 */
function PeriodAnalysis({ period, r }: { period: Period; r: PeriodReport }) {
  const { state } = useStore()
  const kind = period.kind
  if ((kind !== 'week' && kind !== 'month') || r.stats.workouts === 0) return null
  const week = kind === 'week'
  return (
    <Section title="Análise">
      {r.inProgress ? (
        <p className="text-footnote text-muted">
          {week ? 'A semana' : 'O mês'} ainda não acabou. Para analisar com o Claude ou o Coach, toque em ‹ e abra {week ? 'uma semana já fechada' : 'um mês já fechado'}.
        </p>
      ) : (
        <AnalysisButtons
          kind="periodo"
          label={week ? 'Analisar a semana com o Coach' : 'Analisar o mês com o Coach'}
          reading={week ? 'sua semana' : 'seu mês'}
          build={(t) => periodCoachContext(state, { period: kind, from: period.from, to: period.to }, t)}
          saveKey={`periodo:${kind}:${period.from}`}
        />
      )}
    </Section>
  )
}

/** Relatório completo: Semana, Mês, Ano ou Ficha, com setas para períodos anteriores. */
export function ReportSheet({ initial, initialPeriod, onClose }: { initial: ReportKind; initialPeriod?: Period; onClose: () => void }) {
  const input = useReportInput()
  const now = useNow()
  const [period, setPeriod] = useState<Period>(() => initialPeriod ?? defaultPeriod(initial, input, now))
  const [allRecords, setAllRecords] = useState(false)
  const [preview, setPreview] = useState(false)
  const [copied, setCopied] = useState(false)
  const r = useMemo(() => buildPeriodReport(input, period, now), [input, period, now])
  const prevP = stepPeriod(period, -1, input, now)
  const nextP = stepPeriod(period, 1, input, now)
  const go = (p: Period | null) => {
    if (!p) return
    setPeriod(p)
    setAllRecords(false)
    setPreview(false)
    setCopied(false)
  }
  const [prevLabel, nextLabel] = STEP_LABEL[period.kind]
  const notes = contextNotes(r)
  const started = startedNote(r)
  const muscles = muscleLines(r)
  const body = bodyLine(r)
  const prs = allRecords ? r.prs : r.prs.slice(0, 8)
  const weekly = r.compare.curDays > 7

  return (
    <Sheet title="Relatório" onClose={onClose}>
      <div className="space-y-4">
        <Segmented options={KINDS} value={period.kind} onChange={(k) => go(defaultPeriod(k, input, now))} />
        <div className="flex items-center gap-2">
          <button
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-lg font-bold text-fg active:bg-surface-3 disabled:opacity-30"
            aria-label={prevLabel}
            disabled={!prevP}
            onClick={() => go(prevP)}
          >
            ‹
          </button>
          <div className="min-w-0 flex-1 text-center" aria-live="polite">
            <p className="font-display text-title-3 font-extrabold">{periodTitle(period)}</p>
            <p className="text-caption text-muted">{periodSubtitle(r)}</p>
          </div>
          <button
            className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-lg font-bold text-fg active:bg-surface-3 disabled:opacity-30"
            aria-label={nextLabel}
            disabled={!nextP}
            onClick={() => go(nextP)}
          >
            ›
          </button>
        </div>

        <div className="space-y-1">
          <p className="text-body font-semibold">{summaryLine(r)}</p>
          {started && <p className="text-footnote text-muted">{started}</p>}
          {r.inProgress && <p className="text-footnote font-semibold text-accent-fg">Sequência: {streakText(r.streak)}</p>}
        </div>

        {notes.map((n) => (
          <p key={n} className="rounded-control bg-surface-2 px-3 py-2 text-footnote text-soft">
            <span aria-hidden>⏸ </span>{n}
          </p>
        ))}

        {r.highlight && (
          <Card className="!p-3">
            <p className="text-caption font-bold uppercase tracking-wider text-subtle">Destaque</p>
            <p className="mt-0.5 font-semibold">{highlightText(r.highlight)}</p>
          </Card>
        )}

        {period.kind !== 'week' && <WeekMarks weeks={r.weeks} goal={input.goal} />}

        <Section title="Comparação">
          <CompareTable r={r} />
        </Section>

        <MonthsBars r={r} />

        {r.prs.length > 0 && (
          <Section title={`Recordes (${r.prs.length})`}>
            <ul className="space-y-1 text-footnote">
              {prs.map((p) => (
                <li key={`${p.exerciseId}-${p.ts}`}><span aria-hidden>★ </span>{prLine(p)} <span className="text-subtle">· {shortDate(p.ts)}</span></li>
              ))}
            </ul>
            {r.prs.length > 8 && (
              <button className="min-h-11 text-footnote font-semibold text-accent-fg" onClick={() => setAllRecords(!allRecords)}>
                {allRecords ? 'Mostrar menos' : `Ver os ${r.prs.length} recordes`}
              </button>
            )}
          </Section>
        )}

        {(r.best || r.worst) && (
          <Section title="Evolução">
            {r.best && <p className="text-footnote">▲ Mais subiu: {r.best.name}, {r.best.detail}</p>}
            {r.worst && (
              <p className={`text-footnote ${r.worst.afterBreak ? 'text-muted' : 'text-warning-fg'}`}>
                {r.worst.afterBreak ? '▽ Caiu depois da pausa' : '▼ Mais caiu'}: {r.worst.name}, {r.worst.detail}
              </p>
            )}
          </Section>
        )}

        {r.lifts && r.lifts.length > 0 && (
          <Section title="1RM estimado: começo → fim da ficha">
            <ul className="space-y-1 text-footnote tabular-nums">
              {r.lifts.slice(0, 6).map((l) => (
                <li key={l.id} className="flex justify-between gap-2">
                  <span className="min-w-0 truncate">{l.name}</span>
                  <span className="shrink-0">{num(l.start)} → {num(l.end)} kg <span className={l.pct > 0 ? 'text-accent-fg' : 'text-muted'}>({l.pct > 0 ? '+' : ''}{l.pct}%)</span></span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {r.stats.workouts > 0 && (
          <Section title="Mais feitos">
            <p className="text-footnote"><span className="text-muted">Fichas: </span>{r.stats.workoutsById.slice(0, 5).map((w) => `${w.name} ${w.count}`).join(' · ')}</p>
            <p className="text-footnote">
              <span className="text-muted">Exercícios: </span>
              {r.stats.exercises.slice(0, 5).map((e) => `${e.name} (${e.sessions} treino${e.sessions === 1 ? '' : 's'})`).join(' · ')}
            </p>
          </Section>
        )}

        {muscles.length > 0 && (
          <Section title={musclesTitle(r)}>
            <p className="text-footnote">{muscles.join(' · ')}</p>
            {weekly && <p className="text-caption text-subtle">Média por semana no período (principal 1, secundário 0,5).</p>}
          </Section>
        )}

        {body && (
          <Section title="Corpo">
            <p className="text-footnote">{body}</p>
          </Section>
        )}

        <Explain
          title="Relatório: como ler"
          className="text-footnote text-muted"
          text={{
            what: 'Números dos treinos finalizados no período, comparados com o período anterior de forma justa.',
            how: (
              <ul className="list-disc space-y-1 pl-5">
                <li><b>Comparação</b>: período em andamento × o mesmo número de dias do anterior. Tamanhos diferentes (meses, fichas): por semana.</li>
                <li><b>Séries</b>: a mesma regra do mapa muscular (aquecimento e isometria não contam; no Myo-Reps, ativação = 1 e cada 2 minis = 1).</li>
                <li><b>Volume</b>: carga × reps, como no Histórico (halter conta em dobro).</li>
                <li><b>Semanas na meta</b>: semanas (de segunda a domingo) que começam no período com pelo menos {input.goal} treinos.</li>
                <li><b>▼ laranja</b>: caiu sem pausa nem lesão (vale olhar). <b>▽ cinza</b>: caiu com pausa ou lesão no período (esperado).</li>
              </ul>
            ),
          }}
        >
          Como cada número é calculado
        </Explain>

        <PeriodAnalysis period={period} r={r} />

        {preview ? (
          <ImagePreview r={r} onClose={() => setPreview(false)} />
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button disabled={r.stats.workouts === 0} onClick={() => setPreview(true)}>Compartilhar imagem</Button>
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(periodReportText(r))
                  setCopied(true)
                } catch {
                  setCopied(false)
                }
              }}
            >
              {copied ? 'Copiado' : 'Copiar texto'}
            </Button>
          </div>
        )}
      </div>
    </Sheet>
  )
}
