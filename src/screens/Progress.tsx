import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Card, Segmented } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { Bars } from '../components/Bars'
import { SignalChip } from '../components/SignalChip'
import { ReportCard } from '../components/ReportCard'
import { BodyPanel } from '../components/BodyPanel'
import { TimelinePanel } from '../components/TimelinePanel'
import { consistency, exerciseStatuses, monthlyReport, setsPerMuscle, weekStart, weeklyCounts, weeklyReport, inRange } from '../domain/analytics'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import { kg, num } from '../lib/format'

type Seg = 'panel' | 'exercises' | 'body' | 'timeline'
const DAY = 86_400_000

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
      {seg === 'panel' && <Panel />}
      {seg === 'exercises' && <ExerciseList />}
      {seg === 'body' && <BodyPanel />}
      {seg === 'timeline' && <TimelinePanel />}
    </div>
  )
}

function Panel() {
  const { state } = useStore()
  const nav = useNav()
  const goal = state.settings.weeklyGoal
  const weeks = useMemo(() => weeklyCounts(state.sessions, 12), [state.sessions])
  const statuses = useMemo(() => exerciseStatuses(state.sessions, state.library), [state.sessions, state.library])
  const thisWeek = weekStart(useNow())
  const muscleNow = useMemo(() => setsPerMuscle(inRange(state.sessions, thisWeek, thisWeek + 7 * DAY), state.library), [state.sessions, state.library, thisWeek])
  const muscleAvg = useMemo(() => {
    const m = setsPerMuscle(inRange(state.sessions, thisWeek - 28 * DAY, thisWeek), state.library)
    return Object.fromEntries(MUSCLES.map((k) => [k, m[k] / 4])) as typeof m
  }, [state.sessions, state.library, thisWeek])
  const muscles = MUSCLES.filter((k) => muscleNow[k] || muscleAvg[k])
  const maxSets = Math.max(1, ...muscles.map((k) => Math.max(muscleNow[k], muscleAvg[k])))
  const progressing = statuses.filter((s) => s.signal === 'load_up' || s.signal === 'reps_up')
  const stagnant = statuses.filter((s) => s.stagnant)
  const week = useMemo(() => weeklyReport(state.sessions, state.library), [state.sessions, state.library])
  const month = useMemo(() => monthlyReport(state.sessions, state.library), [state.sessions, state.library])
  const total = inRange(state.sessions, 0, Infinity).length

  if (total === 0) {
    return (
      <Card>
        <p className="text-neutral-300">O painel aparece depois do primeiro treino finalizado.</p>
        <p className="mt-1 text-sm text-neutral-500">Ele mostra frequência, séries por músculo e quais exercícios estão evoluindo ou parados.</p>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="mb-1 font-bold">Treinos por semana</h2>
        <p className="mb-2 text-xs text-neutral-500">Últimas 12 semanas · meta {goal} por semana</p>
        <Bars
          values={weeks.map((w) => w.count)}
          goal={goal}
          labels={weeks.map((w, i) => (i % 3 === 2 || i === 0 ? new Date(w.from).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) : ''))}
        />
      </Card>

      <div className="grid grid-cols-3 gap-2">
        {[30, 60, 90].map((d) => {
          const c = consistency(state.sessions, goal, d)
          return (
            <div key={d} className="rounded-2xl bg-neutral-900 p-3 text-center ring-1 ring-white/5">
              <p className={`text-2xl font-black tabular-nums ${c.pct >= 80 ? 'text-emerald-400' : c.pct >= 50 ? 'text-amber-300' : 'text-red-300'}`}>{c.pct}%</p>
              <p className="text-xs text-neutral-500">{d} dias · {c.done}/{c.planned}</p>
            </div>
          )
        })}
      </div>

      <Card className="space-y-2">
        <h2 className="font-bold">Séries por músculo</h2>
        <p className="text-xs text-neutral-500">Esta semana (barra) × média das 4 anteriores (traço). Principal = 1, secundário = 0,5.</p>
        {muscles.length === 0 && <p className="text-sm text-neutral-500">Sem séries nas últimas semanas.</p>}
        {muscles.map((k) => (
          <div key={k} className="flex items-center gap-2 text-sm">
            <span className="w-28 shrink-0 text-neutral-300">{MUSCLE_LABEL[k]}</span>
            <div className="relative h-4 flex-1 rounded bg-white/5">
              <div className="h-4 rounded bg-emerald-500/80" style={{ width: `${(muscleNow[k] / maxSets) * 100}%` }} />
              <div className="absolute top-[-3px] h-[22px] w-0.5 bg-amber-300" style={{ left: `${(muscleAvg[k] / maxSets) * 100}%` }} />
            </div>
            <span className="w-16 shrink-0 text-right tabular-nums text-neutral-400">{num(Math.round(muscleNow[k] * 10) / 10)} / {num(Math.round(muscleAvg[k] * 10) / 10)}</span>
          </div>
        ))}
        <p className="pt-1 text-xs text-neutral-500">Mais volume não significa automaticamente mais resultado: use para ver equilíbrio entre grupos.</p>
      </Card>

      {(progressing.length > 0 || stagnant.length > 0) && (
        <Card className="space-y-3">
          {progressing.length > 0 && (
            <div className="space-y-1.5">
              <h2 className="font-bold text-emerald-300">Evoluindo no último treino</h2>
              {progressing.map((s) => (
                <button key={s.id} onClick={() => nav.openExercise(s.id)} className="flex w-full items-center justify-between gap-2 text-left text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-neutral-400">{s.detail}</span>
                </button>
              ))}
            </div>
          )}
          {stagnant.length > 0 && (
            <div className="space-y-1.5">
              <h2 className="font-bold text-amber-300">Sem recorde há 4+ sessões</h2>
              {stagnant.map((s) => (
                <button key={s.id} onClick={() => nav.openExercise(s.id)} className="flex w-full items-center justify-between gap-2 text-left text-sm">
                  <span className="truncate">{s.name}</span>
                  <span className="shrink-0 text-neutral-400">{s.sincePR} sessões</span>
                </button>
              ))}
            </div>
          )}
        </Card>
      )}

      <ReportCard title="Semana passada" report={week} />
      <ReportCard title="Mês passado" report={month} />
    </div>
  )
}

function ExerciseList() {
  const { state } = useStore()
  const nav = useNav()
  const statuses = useMemo(() => exerciseStatuses(state.sessions, state.library), [state.sessions, state.library])
  const byId = new Map(statuses.map((s) => [s.id, s]))
  const groups = MUSCLES.map((m) => ({
    m,
    items: state.library.filter((e) => e.muscle === m && !e.archived && e.equipment !== 'bodyweight' || (e.muscle === m && byId.has(e.id))),
  })).filter((g) => g.items.length)

  return (
    <div className="space-y-4">
      {groups.map(({ m, items }) => (
        <section key={m}>
          <h2 className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wider text-neutral-500">{MUSCLE_LABEL[m]}</h2>
          <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-neutral-900 ring-1 ring-white/5">
            {items.map((e) => {
              const s = byId.get(e.id)
              return (
                <button key={e.id} onClick={() => nav.openExercise(e.id)} className="flex min-h-14 w-full items-center gap-2 px-4 py-2.5 text-left active:bg-white/5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.name}</p>
                    <p className="text-xs text-neutral-500">{s ? `1RM est. ${kg(s.e1rm)}` : 'sem registros'}</p>
                  </div>
                  {s && <SignalChip signal={s.signal} stagnant={s.stagnant} />}
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
