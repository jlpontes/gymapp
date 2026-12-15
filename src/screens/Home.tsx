import { useStore } from '../store'
import { Button, Card } from '../components/ui'
import { buildSession, finishedSessions, nextWorkout, sessionVolume } from '../lib/progress'
import { dateLabel, duration } from '../lib/format'
import { WorkoutPreview } from '../components/WorkoutPreview'
import { BackupReminder, SafariBanner, UpdateBanner } from '../components/Banners'
import { unlockAudio } from '../lib/device'
import type { Workout } from '../types'

export function Home({ onUpdate }: { onUpdate: (() => void) | null }) {
  const { state, update } = useStore()
  const next = nextWorkout(state.workouts, state.sessions)
  const last = finishedSessions(state.sessions)[0]

  const start = (w: Workout) => {
    unlockAudio()
    update((d) => {
      d.active = buildSession(w, d.sessions)
      d.timer = null
    })
    window.scrollTo(0, 0)
  }

  return (
    <div className="space-y-5 pt-[calc(env(safe-area-inset-top)+16px)]">
      <h1 className="text-3xl font-black">
        Gym<span className="text-emerald-400">App</span>
      </h1>

      <div>
        <SafariBanner />
        <UpdateBanner onUpdate={onUpdate} />
        <BackupReminder />
      </div>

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
              <span className="text-emerald-400">▶</span>
            </button>
          ))}
      </div>

      {last && (
        <Card>
          <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">Último treino</p>
          <p className="mt-1 font-semibold">{last.workoutName}</p>
          <p className="text-sm text-neutral-400">
            {dateLabel(last.startedAt)} · {duration((last.finishedAt ?? last.startedAt) - last.startedAt)} · {sessionVolume(last)} kg
          </p>
        </Card>
      )}
    </div>
  )
}
