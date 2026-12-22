import { useState } from 'react'
import { TextSizeSetting } from '../components/TextSizeSetting'
import { useStore } from '../store'
import { Button, Card, Field, NumField, Segmented } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { useNav } from '../nav'
import { buildLibrary } from '../domain/library'
import { initialState } from '../lib/storage'
import { archiveCurrent, sameWorkouts } from '../domain/routine'
import { APP_VERSION } from '../lib/version'
import { BackupCard, SnapshotsCard } from '../components/BackupCard'
import { CoachSetting } from '../components/CoachSetting'
import { SoundModeSetting } from '../components/SoundModeSetting'
import { BodySettings } from '../components/BodySettings'
import { beep, finishAlarm, shortcutUrl, unlockAudio } from '../lib/device'

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-12 w-full items-center justify-between gap-3 text-left">
      <span>{label}</span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-surface-3'}`}>
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
    </button>
  )
}

export function Settings() {
  const { state, update, checkpoint } = useStore()
  const nav = useNav()
  const s = state.settings
  const [confirmReset, setConfirmReset] = useState(false)
  const [resetDone, setResetDone] = useState<string | null>(null)

  /** Volta às fichas de fábrica, guardando antes as atuais em Versões (como "Nova versão da ficha"). */
  const restoreOriginal = async () => {
    const original = initialState().workouts
    if (sameWorkouts(state.workouts, original)) setResetDone('As fichas já eram as originais: nada mudou.')
    else {
      await checkpoint('Antes de restaurar as fichas')
      const now = Date.now()
      const archived = archiveCurrent(state, now)
      update((d) => {
        d.routines.push(archived)
        d.workouts = original
        d.library = buildLibrary(d.workouts, d.sessions, d.library)
        d.meta.routineName = 'Ficha original'
        d.meta.routineStartedAt = now
      })
      setResetDone('Fichas restauradas. As anteriores foram guardadas em Rotina › Versões.')
    }
    setConfirmReset(false)
  }

  const setS = (patch: Partial<typeof s>) => update((d) => { d.settings = { ...d.settings, ...patch } })

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="Ajustes" back={() => nav.go('today')} />

      <Card className="space-y-2">
        <h2 className="font-bold">Meta semanal</h2>
        <p className="text-footnote text-muted">Quantos treinos por semana você planeja. Usado na consistência e no painel.</p>
        <Segmented options={[2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))} value={s.weeklyGoal} onChange={(v) => setS({ weeklyGoal: v })} />
      </Card>

      <BackupCard />
      <SnapshotsCard />

      <Card className="space-y-1">
        <h2 className="font-bold">Timer</h2>
        <Toggle label="Som ao terminar" on={s.sound} onChange={(v) => setS({ sound: v })} />
        {s.sound && <SoundModeSetting />}
        <Button className="w-full" onClick={() => { unlockAudio(); beep(); setTimeout(finishAlarm, 400) }}>Testar som</Button>
      </Card>

      <Card>
        <TextSizeSetting />
      </Card>

      <Card className="space-y-3">
        <h2 className="font-bold">Timer no relógio (Atalhos do iPhone)</h2>
        <Toggle label="Mostrar botão nos descansos longos" on={s.shortcutEnabled} onChange={(v) => setS({ shortcutEnabled: v })} />
        {s.shortcutEnabled && (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Nome do atalho">
                <input
                  value={s.shortcutName}
                  onChange={(e) => setS({ shortcutName: e.target.value })}
                  className="h-12 w-full rounded-control bg-surface-2 px-3 outline-none focus:ring-2 focus:ring-accent"
                />
              </Field>
              <Field label="A partir de (s)">
                <NumField className="w-full" value={s.shortcutMinRest} decimal={false} onChange={(v) => setS({ shortcutMinRest: v ?? 90 })} />
              </Field>
            </div>
            <Toggle label="Abrir o atalho automaticamente" on={s.autoShortcut} onChange={(v) => setS({ autoShortcut: v })} />
            <details className="rounded-control bg-surface-2/60 p-3 text-footnote text-soft">
              <summary className="flex min-h-11 items-center font-semibold">Como criar o atalho “{s.shortcutName}”</summary>
              <ol className="mt-2 list-decimal space-y-1 pl-5">
                <li>Abra o app <b>Atalhos</b> e toque em <b>+</b>.</li>
                <li>Adicione a ação <b>Iniciar Timer</b>.</li>
                <li>Toque no valor de duração e escolha <b>Entrada do Atalho</b>; a unidade fica em <b>segundos</b>.</li>
                <li>Renomeie o atalho para <b>{s.shortcutName}</b>.</li>
                <li>Teste o botão abaixo. No Garmin, ative as notificações do app Relógio no Garmin Connect para vibrar no pulso.</li>
              </ol>
            </details>
            <a href={shortcutUrl(s.shortcutName, 120)} className="block rounded-control bg-surface-2 py-3 text-center font-semibold text-warning-fg">
              Testar atalho (120s)
            </a>
          </>
        )}
      </Card>

      <BodySettings />

      <Card className="space-y-3">
        <h2 className="font-bold">Peso do app Saúde</h2>
        <Toggle label="Mostrar “Colar do Saúde” no peso" on={!!s.healthPaste} onChange={(v) => setS({ healthPaste: v })} />
        <details className="rounded-control bg-surface-2/60 p-3 text-footnote text-soft">
          <summary className="flex min-h-11 items-center font-semibold">Como criar o atalho “Peso para GymApp”</summary>
          <p className="mt-2 text-muted">Um app da Tela de Início não consegue ler o Saúde direto. O atalho copia o último peso e o GymApp cola com um toque.</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>No app <b>Atalhos</b>, toque em <b>+</b>.</li>
            <li>Adicione <b>Encontrar Amostras de Saúde</b>: tipo <b>Peso</b>, ordenar por <b>Data de Início</b>, <b>Mais Recente Primeiro</b>, limite <b>1</b>.</li>
            <li>Adicione <b>Copiar para Área de Transferência</b>.</li>
            <li>Deixe o atalho no widget de Atalhos ou peça à Siri. Rode e abra o GymApp em seguida.</li>
            <li>No GymApp, toque em <b>Colar do Saúde</b> (Hoje ou Progresso › Corpo) e depois em <b>Salvar</b>.</li>
          </ol>
        </details>
      </Card>

      <CoachSetting />

      <Card className="space-y-3">
        <h2 className="font-bold">Restaurar ficha original</h2>
        <p className="text-footnote text-muted">
          Volta os treinos A, B e C ao padrão. As fichas atuais ficam guardadas em Rotina › Versões. O histórico é mantido.
        </p>
        {!confirmReset ? (
          <Button className="w-full" onClick={() => { setResetDone(null); setConfirmReset(true) }}>Restaurar fichas</Button>
        ) : (
          <Button variant="danger" className="w-full" onClick={() => void restoreOriginal()}>
            Confirmar
          </Button>
        )}
        {resetDone && <p role="status" className="text-footnote text-accent-fg">{resetDone}</p>}
      </Card>
      <p className="text-center text-caption text-faint">GymApp v{APP_VERSION} · dados só neste aparelho</p>
    </div>
  )
}
