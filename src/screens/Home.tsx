import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { useNav } from '../nav'
import { PageHeader } from '../components/PageHeader'
import { ReportCard } from '../components/ReportCard'
import { QuickWeight } from '../components/BodyPanel'
import { inRange, monthStart, monthlyReport, weekStart, weeklyReport } from '../domain/analytics'
import { Button, Card } from '../components/ui'
import { finishedSessions, nextWorkout } from '../lib/progress'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { useVolume } from '../lib/useVolume'
import { dateLabel, duration } from '../lib/format'
import { WorkoutPreview } from '../components/WorkoutPreview'
import { BackupReminder, SafariBanner, UpdateBanner } from '../components/Banners'
import { unlockAudio } from '../lib/device'
import { CheckInSheet } from '../components/CheckInSheet'
import type { DayCheckIn, Workout } from '../types'

const DAY = 86_400_000

export function Home({ onUpdate }: { onUpdate: (() => void) | null }) {
  const { state, update } = useStore()
  const nav = useNav()
  const volume = useVolume()
  const next = nextWorkout(state.workouts, state.sessions)
  const last = finishedSessions(state.sessions)[0]
  const now = useNow()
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

  // Check-in "como estou hoje?" antes de começar. Sem histórico não há carga para ajustar: começa direto.
  const [pending, setPending] = useState<Workout | null>(null)
  const hasHistory = last != null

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
        <PageHeader title={<>Gym<span className="text-emerald-400">App</span></>} settings />
        <p className="text-sm text-neutral-400">
          Esta semana: <b className={weekCount >= state.settings.weeklyGoal ? 'text-emerald-400' : 'text-white'}>{weekCount}</b> de {state.settings.weeklyGoal} treinos
        </p>
      </div>

      <SafariBanner />

      {/* Encaixe do líder: <ReturnBanner /> (frente Motor) entra aqui, logo acima do próximo treino. */}

      {next && (
        <Card className="ring-emerald-500/40">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-400">Próximo treino</p>
          <h2 className="mt-1 text-2xl font-bold">{next.name}</h2>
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

      {month && month.workouts > 0 && <ReportCard title="Seu mês" report={month} onDismiss={() => dismiss(monthKey)} />}
      {!month?.workouts && week && week.workouts > 0 && <ReportCard title="Sua semana" report={week} onDismiss={() => dismiss(weekKey)} />}

      <div className="space-y-2">
        <p className="text-sm font-semibold text-neutral-400">Ou escolha outro</p>
        {state.workouts
          .filter((w) => w.id !== next?.id)
          .map((w) => (
            <button
              key={w.id}
              onClick={() => start(w)}
              className="flex min-h-14 w-full items-center justify-between rounded-2xl bg-neutral-900 px-4 text-left font-semibold ring-1 ring-white/5 active:bg-neutral-800"
            >
              {w.name}
              <span className="text-emerald-400" aria-hidden="true">▶</span>
            </button>
          ))}
      </div>

      <QuickWeight compact />

      {last && (
        <button onClick={() => nav.openSession(last.id)} className="block w-full text-left">
          <Card className="active:bg-neutral-800">
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Último treino</p>
            <p className="mt-1 font-semibold">{last.workoutName}</p>
            <p className="text-sm text-neutral-400">
              {dateLabel(last.startedAt)} · {duration((last.finishedAt ?? last.startedAt) - last.startedAt)} · {volume(last).toLocaleString('pt-BR')} kg
            </p>
            {last.note && <p className="mt-1 text-sm text-amber-200/80">“{last.note}”</p>}
          </Card>
        </button>
      )}

      {state.workouts.length === 0 && (
        <Card>
          <p className="font-semibold">Nenhuma ficha ainda</p>
          <p className="mt-1 text-sm text-neutral-400">Crie seus treinos em Rotina › Fichas. Cada exercício entra na biblioteca e guarda o histórico.</p>
          <Button className="mt-3 w-full" onClick={() => nav.go('routine')}>Ir para Rotina</Button>
        </Card>
      )}

      {pending && <CheckInSheet onStart={(c) => begin(pending, c)} onClose={() => setPending(null)} />}
    </div>
  )
}
