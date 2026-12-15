import { useEffect, useState } from 'react'
import { StoreProvider, useStore } from './store'
import { Home } from './screens/Home'
import { ActiveWorkout } from './screens/ActiveWorkout'
import { History } from './screens/History'
import { Evolution } from './screens/Evolution'
import { Workouts } from './screens/Workouts'
import { Settings } from './screens/Settings'
import { TimerBar } from './components/TimerBar'
import { SaveErrorBanner, useAppUpdate } from './components/Banners'
import { unlockAudio } from './lib/device'
import { IconCalendar, IconChart, IconDumbbell, IconList, IconSettings } from './components/icons'
import type { ComponentType } from 'react'

type Tab = 'train' | 'history' | 'evolution' | 'workouts' | 'settings'

const TABS: { id: Tab; Icon: ComponentType<{ size?: number }>; label: string }[] = [
  { id: 'train', Icon: IconDumbbell, label: 'Treino' },
  { id: 'history', Icon: IconCalendar, label: 'Histórico' },
  { id: 'evolution', Icon: IconChart, label: 'Evolução' },
  { id: 'workouts', Icon: IconList, label: 'Fichas' },
  { id: 'settings', Icon: IconSettings, label: 'Ajustes' },
]

function Shell() {
  const { state } = useStore()
  const [tab, setTab] = useState<Tab>('train')
  const [openSession, setOpenSession] = useState<string | null>(null)
  const onUpdate = useAppUpdate()

  // iOS só libera áudio depois de um toque
  useEffect(() => {
    const h = () => unlockAudio()
    window.addEventListener('touchend', h, { once: true })
    window.addEventListener('click', h, { once: true })
    return () => { window.removeEventListener('touchend', h); window.removeEventListener('click', h) }
  }, [])

  const go = (t: Tab) => { setTab(t); window.scrollTo(0, 0) }
  // Modo foco: durante o treino a barra inferior some
  const focus = tab === 'train' && !!state.active

  return (
    <div className={`mx-auto min-h-dvh max-w-lg px-4 ${focus ? 'pb-[env(safe-area-inset-bottom)]' : 'pb-[calc(env(safe-area-inset-bottom)+88px)]'}`}>
      {tab === 'train' &&
        (state.active ? (
          <ActiveWorkout onFinished={(id) => { setOpenSession(id); go('history') }} />
        ) : (
          <Home onUpdate={onUpdate} />
        ))}
      {tab === 'history' && <History openId={openSession} onOpen={setOpenSession} />}
      {tab === 'evolution' && <Evolution />}
      {tab === 'workouts' && <Workouts />}
      {tab === 'settings' && <Settings />}

      <SaveErrorBanner />
      <TimerBar focus={focus} />

      {!focus && (
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-neutral-950/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-lg">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => go(t.id)}
              className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${
                tab === t.id ? 'text-emerald-400' : 'text-neutral-500'
              }`}
            >
              <t.Icon size={22} />
              {t.label}
              {t.id === 'train' && state.active && tab !== 'train' && (
                <span className="absolute right-[30%] top-2 h-2.5 w-2.5 rounded-full bg-amber-400" />
              )}
            </button>
          ))}
        </div>
      </nav>
      )}
    </div>
  )
}

export default function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  )
}
