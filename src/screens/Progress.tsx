import { useMemo, useState } from 'react'
import { DayInsightsCard } from '../components/DayInsightsCard'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Card, Segmented } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { Bars } from '../components/Bars'
import { SignalChip } from '../components/SignalChip'
import { ReportCard } from '../components/ReportCard'
import { Explain, InfoDot } from '../components/Explain'
import { BodyPanel } from '../components/BodyPanel'
import { TimelinePanel } from '../components/TimelinePanel'
import { RecordsPanel } from '../components/RecordsPanel'
import { consistency, exerciseStatuses, inRange, monthlyReport, muscleAverage, setsPerMuscle, weekStart, weeklyCounts, weeklyReport } from '../domain/analytics'
import { trainingBreaks } from '../domain/breaks'
import { BREAK_DAYS, RETURN_WINDOW, STAGNATION_SESSIONS } from '../domain/signals'
import { exerciseLogs } from '../domain/records'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { kg, num } from '../lib/format'

type Seg = 'panel' | 'exercises' | 'body' | 'timeline'
const DAY = 86_400_000
const fmt = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const tenth = (n: number) => num(Math.round(n * 10) / 10)
const treinos = (n: number) => (n ? `${n} treino${n > 1 ? 's' : ''}` : 'sem registros')
export function Progress() {
  const [seg, setSeg] = useState<Seg>('panel')
  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="Progresso" settings />
      <Segmented
        compact
        value={seg}
        onChange={setSeg}
        options={[
          { value: 'panel', label: 'Painel' },
          { value: 'exercises', label: 'Exercícios' },
          { value: 'body', label: 'Corpo' },
          { value: 'timeline', label: 'Jornada' },
        ]}
      />
      {seg === 'panel' && <Panel onExercises={() => setSeg('exercises')} />}
      {seg === 'exercises' && <ExerciseList />}
      {seg === 'body' && <BodyPanel />}
      {seg === 'timeline' && <TimelinePanel />}
    </div>
  )
}

function Panel({ onExercises }: { onExercises: () => void }) {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const goal = state.settings.weeklyGoal
  const { sessions, library, events } = state
  const thisWeek = weekStart(now)
  const weeks = useMemo(() => weeklyCounts(sessions, 12, now), [sessions, now])
  const statuses = useMemo(() => exerciseStatuses(sessions, library, events), [sessions, library, events])
  const freq = useMemo(() => [30, 60, 90].map((d) => ({ d, ...consistency(sessions, goal, d, now) })), [sessions, goal, now])
  const lastBreak = useMemo(() => trainingBreaks(sessions, now, BREAK_DAYS).filter((b) => b.to !== now).at(-1), [sessions, now])
  const muscleNow = useMemo(() => setsPerMuscle(inRange(sessions, thisWeek, thisWeek + 7 * DAY), library), [sessions, library, thisWeek])
  const avg = useMemo(() => muscleAverage(sessions, library, thisWeek), [sessions, library, thisWeek])
  const week = useMemo(() => weeklyReport(sessions, library, now, events), [sessions, library, now, events])
  const month = useMemo(() => monthlyReport(sessions, library, now, events), [sessions, library, now, events])
  const muscles = MUSCLES.filter((k) => muscleNow[k] || avg.avg[k])
  const maxSets = Math.max(1, ...muscles.map((k) => Math.max(muscleNow[k], avg.avg[k])))
  const progressing = statuses.filter((s) => s.signal === 'load_up' || s.signal === 'reps_up')
  const stagnant = statuses.filter((s) => s.stagnant)
  const returning = statuses.filter((s) => s.returning && !s.stagnant)
  const total = inRange(sessions, 0, Infinity).length
  const pausedWeeks = weeks.filter((w) => w.paused).length

  if (total === 0) {
    return (
      <Card>
        <p className="text-soft">O painel aparece depois do primeiro treino finalizado.</p>
        <p className="mt-1 text-footnote text-subtle">Ele mostra frequência, séries por músculo e quais exercícios estão evoluindo ou parados.</p>
      </Card>
    )
  }

  const weeksLabel = `Treinos por semana: ${weeks.map((w) => `semana de ${fmt(w.from)}, ${w.count}${w.current ? ' (em andamento)' : w.paused ? ' (parado)' : ''}`).join('; ')}`
  const breakInFreq = lastBreak && freq.some((f) => f.pausedDays > 0) ? lastBreak : undefined

  return (
    <div className="space-y-4">
      <Card>
        <Explain
          heading
          title="Treinos por semana"
          className="-mt-2 font-bold"
          text={{
            what: 'Quantos treinos você finalizou em cada semana (segunda a domingo).',
            how: `A linha amarela é a sua meta (${goal} por semana, em Ajustes). A última barra, com contorno tracejado, é esta semana, ainda em andamento. Semanas sem treino dentro de um afastamento (${BREAK_DAYS}+ dias sem treinar) aparecem como "parado".`,
            period: `Últimas 12 semanas, de ${fmt(weeks[0].from)} até hoje.`,
          }}
        >
          Treinos por semana
        </Explain>
        <p className="mb-2 text-caption text-subtle">Últimas 12 semanas · meta {goal} · a última é esta semana{pausedWeeks > 0 && ` · ${pausedWeeks} parada${pausedWeeks > 1 ? 's' : ''}`}</p>
        <Bars
          values={weeks.map((w) => w.count)}
          goal={goal}
          marks={weeks.map((w) => (w.current ? 'current' : w.paused ? 'paused' : undefined))}
          labels={weeks.map((w, i) => (w.current ? 'atual' : i % 3 === 2 || i === 0 ? fmt(w.from) : ''))}
          label={weeksLabel}
        />
      </Card>

      <section aria-label="Frequência">
        <h2 className="mb-1.5 px-1 text-caption font-bold uppercase tracking-wider text-subtle">Frequência · treinos feitos ÷ meta</h2>
        <div className="grid grid-cols-3 gap-2">
          {freq.map((c) => {
            // abaixo da meta por causa de afastamento: cor neutra, não vermelha
            const tone = c.pct >= 80 ? 'text-accent-fg' : c.pausedDays > 0 ? 'text-neutral-200' : c.pct >= 50 ? 'text-warning-fg' : 'text-danger-fg'
            return (
              <Explain
                key={c.d}
                icon={false}
                title={c.clipped ? `Frequência desde ${fmt(c.from)}` : `Frequência em ${c.d} dias`}
                className="rounded-card bg-surface p-3 text-center ring-1 ring-line"
                text={{
                  what: `${c.pct}% da meta: você fez ${c.done} de ${c.planned} treinos planejados.`,
                  how: `Treinos finalizados no período ÷ treinos planejados. Planejados = meta de ${goal} por semana × ${c.days} dias ÷ 7 ≈ ${c.planned}. O máximo mostrado é 100%.`,
                  period: c.clipped
                    ? `Desde o seu primeiro treino (${fmt(c.from)}), ${c.days} dias: o app não cobra semanas antes de você começar.`
                    : `Últimos ${c.d} dias, de ${fmt(c.from)} até hoje.`,
                  note: c.pausedDays > 0 ? `Inclui ${c.pausedDays} dias de afastamento (${BREAK_DAYS}+ dias sem treinar). Por isso a cor é neutra.` : undefined,
                }}
              >
                <span className={`block text-2xl font-black tabular-nums ${tone}`}>{c.pct}%</span>
                <span className="block text-caption text-muted">{c.clipped ? `desde ${fmt(c.from)}` : `${c.d} dias`}</span>
                <span className="block text-caption text-subtle">{c.done} de {c.planned}<InfoDot /></span>
              </Explain>
            )
          })}
        </div>
        {breakInFreq && (
          <p className="mt-1.5 px-1 text-caption text-muted">Inclui {breakInFreq.days} dias sem treinar ({fmt(breakInFreq.from)}–{fmt(breakInFreq.to)}).</p>
        )}
      </section>

      <Card className="space-y-2">
        <Explain
          heading
          title="Séries por músculo"
          className="-mt-2 font-bold"
          text={{
            what: 'Quantas séries cada grupo muscular recebeu, para ver o equilíbrio entre eles.',
            how: 'Cada série feita conta 1 para o músculo principal do exercício e 0,5 para os secundários. Myo-Reps: ativação = 1 e cada 2 mini-séries = 1. Aquecimento e isometria não contam.',
            period: `Barra e 1º número: esta semana, de ${fmt(thisWeek)} até hoje (a semana ainda não acabou). Traço amarelo e 2º número: média por semana das ${avg.weeks} últimas semanas em que você treinou${avg.skipped ? ` (${avg.skipped} semana${avg.skipped > 1 ? 's' : ''} sem treino ficaram de fora, para não puxar a média para baixo)` : ''}.`,
            note: 'Mais volume não significa automaticamente mais resultado.',
          }}
        >
          Séries por músculo
        </Explain>
        {muscles.length === 0 ? (
          <p className="text-footnote text-subtle">Sem séries nas últimas semanas.</p>
        ) : (
          <div className="flex items-center gap-2 text-caption text-subtle">
            <span className="flex-1">Barra = esta semana (até hoje) · traço = média</span>
            <span className="w-10 shrink-0 text-right">Sem.</span>
            <span className="w-10 shrink-0 text-right">Média</span>
          </div>
        )}
        {muscles.map((k) => (
          <div key={k} className="flex items-center gap-2 text-footnote">
            <span className="w-24 shrink-0 leading-tight text-soft">{MUSCLE_LABEL[k]}</span>
            <div className="relative h-4 flex-1 rounded bg-white/5" aria-hidden="true">
              <div className="h-4 rounded bg-accent/80" style={{ width: `${(muscleNow[k] / maxSets) * 100}%` }} />
              <div className="absolute top-[-3px] h-[22px] w-0.5 bg-warning-press" style={{ left: `${(avg.avg[k] / maxSets) * 100}%` }} />
            </div>
            <span className="w-10 shrink-0 text-right font-semibold tabular-nums">{tenth(muscleNow[k])}</span>
            <span className="w-10 shrink-0 text-right tabular-nums text-muted">{tenth(avg.avg[k])}</span>
          </div>
        ))}
      </Card>

      {returning.length > 0 && (
        <Card className="space-y-1.5 ring-info/20">
          <Explain
            heading
            title="Voltando de afastamento"
            className="-mt-2 font-bold text-info-fg"
            text={{
              what: 'Exercícios que você voltou a fazer depois de uma pausa e que ainda estão abaixo do recorde de antes. É normal nas primeiras semanas. Na aba Exercícios, cada um aparece com o selo ↺ Voltando e a porcentagem.',
              how: `A porcentagem de cada exercício compara o seu melhor 1RM estimado desde a volta com o melhor de antes da pausa; aqui aparece a média entre eles. Conta como pausa ficar ${BREAK_DAYS}+ dias sem o exercício ou uma lesão registrada na Jornada. Depois da volta, a contagem de "sem melhorar" recomeça do zero.`,
              period: `Aparece nas ${RETURN_WINDOW} primeiras sessões depois da volta, ou até você igualar o recorde.`,
              note: 'Os recordes não mudam nem somem: continuam sendo a sua meta.',
            }}
          >
            Voltando de afastamento
          </Explain>
          <p className="text-footnote text-soft">
            {lastBreak && `Depois de ${lastBreak.days} dias sem treinar (${fmt(lastBreak.from)}–${fmt(lastBreak.to)}), `}
            {returning.length} exercício{returning.length > 1 ? 's estão' : ' está'} abaixo do recorde de antes: em média{' '}
            <b className="text-info-fg">{Math.round(returning.reduce((a, s) => a + s.returning!.pct, 0) / returning.length)}%</b>. É normal nas primeiras semanas; os recordes continuam valendo.
          </p>
          <button onClick={onExercises} className="flex min-h-11 w-full items-center justify-between rounded-control bg-white/5 px-3 text-left text-footnote font-semibold active:bg-white/10">
            <span>Ver cada exercício</span>
            <span className="text-info-fg" aria-hidden="true">↺ %</span>
          </button>
        </Card>
      )}

      {(progressing.length > 0 || stagnant.length > 0) && (
        <Card className="space-y-3">
          {progressing.length > 0 && (
            <div>
              <Explain
                heading
                title="Evoluindo no último treino"
                className="font-bold text-accent-fg"
                text={{
                  what: 'Exercícios em que o último treino foi melhor que o anterior.',
                  how: 'Compara primeiro a maior carga; se for a mesma, compara as reps feitas com essa carga. À direita, o que mudou.',
                  period: 'Último treino de cada exercício × o treino anterior dele.',
                }}
              >
                Evoluindo no último treino
              </Explain>
              {progressing.map((s) => (
                <button key={s.id} onClick={() => nav.openExercise(s.id)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-footnote active:bg-white/5">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-muted">{s.detail}</span>
                </button>
              ))}
            </div>
          )}
          {stagnant.length > 0 && (
            <div>
              <Explain
                heading
                title={`Sem melhorar há ${STAGNATION_SESSIONS}+ sessões`}
                className="font-bold text-warning-fg"
                text={{
                  what: `Exercícios que ficaram ${STAGNATION_SESSIONS} sessões ou mais sem bater a melhor marca. Vale mudar algo: faixa de reps, variação ou uma semana mais leve.`,
                  how: `Conta as sessões desde a última vez que o 1RM estimado superou o melhor até então. Depois de um afastamento (${BREAK_DAYS}+ dias sem o exercício) ou de uma lesão registrada na Jornada, a contagem recomeça e a melhor marca passa a ser a melhor desde a volta.`,
                  period: 'Todo o histórico de cada exercício.',
                }}
              >
                Sem melhorar há {STAGNATION_SESSIONS}+ sessões
              </Explain>
              {stagnant.map((s) => (
                <button key={s.id} onClick={() => nav.openExercise(s.id)} className="flex min-h-11 w-full items-center justify-between gap-2 text-left text-footnote active:bg-white/5">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-muted">{s.sincePR} sessões</span>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      <ReportCard title="Semana passada" report={week} />
      <ReportCard title="Mês passado" report={month} />
      <DayInsightsCard />
    </div>
  )
}

function ExerciseList() {
  const { state } = useStore()
  const nav = useNav()
  const statuses = useMemo(() => exerciseStatuses(state.sessions, state.library, state.events), [state.sessions, state.library, state.events])
  const byId = new Map(statuses.map((s) => [s.id, s]))
  const groups = MUSCLES.map((m) => ({
    m,
    // peso do corpo e isometria entram quando têm treino (antes ficavam de fora para sempre)
    items: state.library.filter((e) => e.muscle === m && ((!e.archived && e.equipment !== 'bodyweight') || byId.has(e.id) || exerciseLogs(state.sessions, e.id).length > 0)),
  })).filter((g) => g.items.length)

  return (
    <div className="space-y-4">
      <RecordsPanel />
      <Explain
        title="Como ler esta lista"
        className="px-1 text-footnote text-muted"
        text={{
          what: 'Cada exercício com o 1RM estimado do último treino e um selo com a situação.',
          how: (
            <ul className="list-disc space-y-1 pl-5">
              <li><b>1RM est.</b>: quanto você levantaria 1 vez, estimado pela melhor série do último treino (carga × (1 + reps ÷ 30), fórmula de Epley). Serve para comparar séries com reps diferentes.</li>
              <li><b>▲ Carga subiu / Reps subiram</b>: último treino × anterior (carga primeiro, depois reps nessa carga).</li>
              <li><b>= Manteve / ▼ Caiu</b>: mesma carga e reps, ou menos.</li>
              <li><b>↺ Voltando · %</b>: voltou de uma pausa de {BREAK_DAYS}+ dias ou de lesão; quanto do recorde já recuperou.</li>
              <li><b>◆ Estagnado</b>: {STAGNATION_SESSIONS}+ sessões sem bater a melhor marca (depois de uma pausa, a melhor desde a volta).</li>
            </ul>
          ),
        }}
      >
        Como ler esta lista
      </Explain>
      {groups.map(({ m, items }) => (
        <section key={m}>
          <h2 className="mb-1.5 px-1 text-caption font-bold uppercase tracking-wider text-subtle">{MUSCLE_LABEL[m]}</h2>
          <div className="divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-line">
            {items.map((e) => {
              const s = byId.get(e.id)
              return (
                <button key={e.id} onClick={() => nav.openExercise(e.id)} className="flex min-h-14 w-full items-center gap-2 px-4 py-2.5 text-left active:bg-white/5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.name}</p>
                    <p className="text-caption text-subtle">{s ? `1RM est. ${kg(s.e1rm)}` : treinos(exerciseLogs(state.sessions, e.id).length)}</p>
                  </div>
                  {s && <SignalChip signal={s.signal} stagnant={s.stagnant} returningPct={s.returning?.pct} />}
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
