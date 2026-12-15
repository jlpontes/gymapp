import { useEffect, useMemo, useState, type ComponentType } from 'react'
import { StoreProvider, useStore } from './store'
import { Home } from './screens/Home'
import { ActiveWorkout } from './screens/ActiveWorkout'
import { History } from './screens/History'
import { Progress } from './screens/Progress'
import { Routine } from './screens/Routine'
import { Settings } from './screens/Settings'
import { ExerciseDetail } from './screens/ExerciseDetail'
import { TimerBar } from './components/TimerBar'
import { FinishSummary } from './components/FinishSummary'
import { ErrorBoundary } from './components/ErrorBoundary'
import { SaveErrorBanner } from './components/Banners'
import { useAppUpdate } from './lib/useAppUpdate'
import { applyTextScale, unlockAudio } from './lib/device'
import { IconCalendar, IconChart, IconHome, IconList } from './components/icons'
import { NavCtx, type Nav, type Tab } from './nav'

// Tamanho do texto do iPhone (Dynamic Type) antes do primeiro desenho, para a tela não pular.
applyTextScale()

const TABS: { id: Tab; Icon: ComponentType<{ size?: number }>; label: string }[] = [
  { id: 'today', Icon: IconHome, label: 'Hoje' },
  { id: 'progress', Icon: IconChart, label: 'Progresso' },
  { id: 'history', Icon: IconCalendar, label: 'Histórico' },
  { id: 'routine', Icon: IconList, label: 'Rotina' },
]

function Shell() {
  const { state } = useStore()
  const [tab, setTab] = useState<Tab>('today')
  const [openSession, setOpenSession] = useState<string | null>(null)
  const [exerciseId, setExerciseId] = useState<string | null>(null)
  const [summaryId, setSummaryId] = useState<string | null>(null)
  const onUpdate = useAppUpdate()

  // iOS só libera áudio depois de um toque. A cada toque, porque ao voltar de outro app
  // (Atalhos, ligação, tela bloqueada) o áudio fica interrompido até o próximo toque.
  useEffect(() => {
    const h = () => unlockAudio()
    window.addEventListener('touchend', h, { passive: true })
    window.addEventListener('click', h)
    return () => { window.removeEventListener('touchend', h); window.removeEventListener('click', h) }
  }, [])

  // O tamanho do texto do iPhone pode ter mudado enquanto o app estava em segundo plano
  useEffect(() => {
    const onVis = () => document.visibilityState === 'visible' && applyTextScale()
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])

  const nav: Nav = useMemo(
    () => ({
      tab,
      go: (t) => { setTab(t); setExerciseId(null); window.scrollTo(0, 0) },
      openExercise: (id) => { setExerciseId(id); window.scrollTo(0, 0) },
      openSession: (id) => { setOpenSession(id); setExerciseId(null); setTab('history'); window.scrollTo(0, 0) },
    }),
    [tab],
  )

  // Modo foco: durante o treino a barra inferior some
  const focus = tab === 'today' && !!state.active && !exerciseId

  return (
    <NavCtx.Provider value={nav}>
      <div className={`mx-auto min-h-dvh max-w-lg px-4 ${focus ? 'pb-[env(safe-area-inset-bottom)]' : 'pb-[calc(env(safe-area-inset-bottom)+88px)]'}`}>
        {/* troca de tela com um esmaecer curto (some com Reduzir movimento) */}
        <div key={exerciseId ? `ex-${exerciseId}` : tab} className="animate-fade-in">
        {exerciseId ? (
          <ExerciseDetail id={exerciseId} onBack={() => setExerciseId(null)} />
        ) : (
          <>
            {tab === 'today' &&
              (state.active ? <ActiveWorkout onFinished={(id) => { setSummaryId(id); window.scrollTo(0, 0) }} /> : <Home onUpdate={onUpdate} />)}
            {tab === 'progress' && <Progress />}
            {tab === 'history' && <History openId={openSession} onOpen={setOpenSession} />}
            {tab === 'routine' && <Routine />}
            {tab === 'settings' && <Settings />}
          </>
        )}
        </div>

        {summaryId && <FinishSummary sessionId={summaryId} onClose={() => setSummaryId(null)} />}
        <SaveErrorBanner />
        <TimerBar focus={focus} />

        {!focus && (
          <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
            <div className="mx-auto flex max-w-lg">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  onClick={() => nav.go(t.id)}
                  aria-current={tab === t.id && !exerciseId ? 'page' : undefined}
                  className={`relative flex h-16 flex-1 flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                    tab === t.id && !exerciseId ? 'text-accent-fg' : 'text-subtle active:text-muted'
                  }`}
                >
                  <t.Icon size={22} />
                  {t.label}
                  {t.id === 'today' && state.active && tab !== 'today' && (
                    <span className="absolute right-[30%] top-2 h-2.5 w-2.5 rounded-full bg-warning" aria-label="treino em andamento" />
                  )}
                </button>
              ))}
            </div>
          </nav>
        )}
      </div>
    </NavCtx.Provider>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <StoreProvider>
        <Shell />
      </StoreProvider>
    </ErrorBoundary>
  )
}
