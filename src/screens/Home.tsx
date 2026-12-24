import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { useNav } from '../nav'
import { PageHeader } from '../components/PageHeader'
import { IconAnilha } from '../components/icons'
import { ReportCard } from '../components/ReportCard'
import { ReportSheet } from '../components/ReportSheet'
import { periodOf, shiftPeriod, weekStreak, type CalendarKind } from '../domain/reports'
import { QuickWeight } from '../components/BodyPanel'
import { inRange, monthStart, monthlyReport, weekStart, weeklyReport } from '../domain/analytics'
import { Button, Card } from '../components/ui'
import { finishedSessions, nextWorkout } from '../lib/progress'
import { buildSession } from '../domain/session'
import { nextWorkoutReason } from '../domain/routine'
import { suggestContext } from '../domain/suggest'
import { useVolume } from '../lib/useVolume'
import { dateLabel, duration } from '../lib/format'
import { WorkoutPreview } from '../components/WorkoutPreview'
import { BackupReminder, SafariBanner, UpdateBanner } from '../components/Banners'
import { unlockAudio } from '../lib/device'
import { CheckInSheet } from '../components/CheckInSheet'
import { ReturnBanner } from '../components/ReturnBanner'
import { PastWorkoutSheet } from '../components/PastWorkout'
import { freeWorkout } from '../domain/freeWorkout'
import type { DayCheckIn, Workout } from '../types'

const DAY = 86_400_000

export function Home({ onUpdate }: { onUpdate: (() => void) | null }) {
  const { state, update } = useStore()
  const nav = useNav()
  const volume = useVolume()
  const next = nextWorkout(state.workouts, state.sessions)
  const last = finishedSessions(state.sessions)[0]
  const now = useNow()
  const reason = useMemo(() => nextWorkoutReason(state.workouts, state.sessions, now), [state.workouts, state.sessions, now])
  const thisWeek = weekStart(now)
  const weekCount = inRange(state.sessions, thisWeek, thisWeek + 7 * DAY).length
  const dismissed = state.meta.dismissedReports ?? []
  const weekKey = `w-${thisWeek}`
  const monthKey = `m-${monthStart(now)}`
  const showWeek = now - thisWeek < 4 * DAY && !dismissed.includes(weekKey)
  const showMonth = now - monthStart(now) < 7 * DAY && !dismissed.includes(monthKey)
  const week = useMemo(() => (showWeek ? weeklyReport(state.sessions, state.library, now, state.events) : null), [showWeek, state.sessions, state.library, now, state.events])
  const month = useMemo(() => (showMonth ? monthlyReport(state.sessions, state.library, now, state.events) : null), [showMonth, state.sessions, state.library, now, state.events])
  const dismiss = (key: string) => update((d) => { d.meta.dismissedReports = [...(d.meta.dismissedReports ?? []).slice(-20), key] })
  const streak = useMemo(() => weekStreak(state.sessions, state.settings.weeklyGoal, now, state.events), [state.sessions, state.settings.weeklyGoal, now, state.events])
  const [report, setReport] = useState<CalendarKind | null>(null)

  // Check-in "como estou hoje?" antes de começar. Sem histórico não há carga para ajustar: começa direto.
  const [pending, setPending] = useState<Workout | null>(null)
  const hasHistory = last != null
  const [past, setPast] = useState(false)

  const begin = (w: Workout, checkin?: DayCheckIn) => {
    unlockAudio()
    // Contexto montado fora do update: o motor só lê o estado (sem rascunhos do immer).
    const session = buildSession(w, suggestContext(state, Date.now(), checkin))
    setPending(null)
    update((d) => {
      d.active = session
      d.timer = null
    })
    window.scrollTo(0, 0)
  }

  const start = (w: Workout) => {
    unlockAudio()
    if (hasHistory) setPending(w)
    else begin(w)
  }

  return (
    <div className="space-y-5 pb-6">
      <div>
        <PageHeader title={<span className="inline-flex items-center gap-2"><IconAnilha size={26} top="var(--color-accent)" className="shrink-0 text-fg" />GymApp</span>} settings />
        <p className="text-footnote text-muted">
          Esta semana: <b className={weekCount >= state.settings.weeklyGoal ? 'text-accent-fg' : 'text-fg'}>{weekCount}</b> de {state.settings.weeklyGoal} treinos
          {streak.current >= 2 && <> · <b className="text-accent-fg">{streak.current} semanas seguidas</b> na meta</>}
        </p>
      </div>

      <SafariBanner />

      <ReturnBanner />

      {next && (
        <Card className="ring-accent/40">
          <p className="text-caption font-bold uppercase tracking-wider text-accent-fg">Próximo treino</p>
          <h2 className="mt-1 font-display text-2xl font-extrabold">{next.name}</h2>
          {reason && <p className="mt-1 text-footnote text-muted"><span className="sr-only">Por que este treino: </span>{reason}</p>}
          <div className="mt-4">
            <WorkoutPreview workout={next} />
          </div>
          <Button variant="primary" className="mt-5 w-full text-lg" onClick={() => start(next)}>
            Começar treino
          </Button>
        </Card>
      )}

      {/* Secundários: continuam à vista, mas depois do treino. */}
      <div>
        <UpdateBanner onUpdate={onUpdate} />
        <BackupReminder />
      </div>

      {month && month.workouts > 0 && <ReportCard title="Seu mês" report={month} onDismiss={() => dismiss(monthKey)} onOpen={() => setReport('month')} />}
      {!month?.workouts && week && week.workouts > 0 && <ReportCard title="Sua semana" report={week} onDismiss={() => dismiss(weekKey)} onOpen={() => setReport('week')} />}
      {report && <ReportSheet initial={report} initialPeriod={shiftPeriod(periodOf(report, now), -1)} onClose={() => setReport(null)} />}

      <div className="space-y-2">
        <p className="text-footnote font-semibold text-muted">Ou escolha outro</p>
        {state.workouts
          .filter((w) => w.id !== next?.id)
          .map((w) => (
            <button
              key={w.id}
              onClick={() => start(w)}
              className="flex min-h-14 w-full items-center justify-between rounded-card bg-surface px-4 text-left font-semibold ring-1 ring-line active:bg-surface-2"
            >
              {w.name}
              <span className="text-accent-fg" aria-hidden="true">▶</span>
            </button>
          ))}
        {/* fora da ficha: outra academia, treino com um amigo… */}
        <button
          onClick={() => start(freeWorkout())}
          className="flex min-h-14 w-full items-center justify-between gap-3 rounded-card bg-surface px-4 py-2 text-left ring-1 ring-line active:bg-surface-2"
        >
          <span>
            <span className="block font-semibold">Treino livre</span>
            <span className="block text-footnote text-muted">Fora da ficha: monte na hora</span>
          </span>
          <span className="text-accent-fg" aria-hidden="true">▶</span>
        </button>
        <button onClick={() => setPast(true)} className="min-h-11 w-full text-footnote font-semibold text-soft">Registrar treino que já fiz</button>
        {past && <PastWorkoutSheet onClose={() => setPast(false)} onSaved={(id) => { setPast(false); nav.openSession(id) }} />}
      </div>

      <QuickWeight compact />

      {last && (
        <button onClick={() => nav.openSession(last.id)} className="block w-full text-left">
          <Card className="active:bg-surface-2">
            <p className="text-caption font-bold uppercase tracking-wider text-subtle">Último treino</p>
            <p className="mt-1 font-semibold">{last.workoutName}</p>
            <p className="text-footnote text-muted">
              {dateLabel(last.startedAt)} · {duration((last.finishedAt ?? last.startedAt) - last.startedAt)} · {volume(last).toLocaleString('pt-BR')} kg
            </p>
            {last.note && <p className="mt-1 text-footnote text-warning-fg/80">“{last.note}”</p>}
          </Card>
        </button>
      )}

      {state.workouts.length === 0 && (
        <Card>
          <p className="font-semibold">Nenhuma ficha ainda</p>
          <p className="mt-1 text-footnote text-muted">Crie seus treinos em Rotina › Fichas. Cada exercício entra na biblioteca e guarda o histórico.</p>
          <Button className="mt-3 w-full" onClick={() => nav.go('routine')}>Ir para Rotina</Button>
        </Card>
      )}

      {pending && <CheckInSheet onStart={(c) => begin(pending, c)} onClose={() => setPending(null)} />}
    </div>
  )
}
