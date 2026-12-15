import { useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useStore } from '../store'
import { BACKUP_REMINDER_DAYS, daysSince, useExportBackup } from './BackupCard'
import { finishedSessions } from '../lib/progress'

/** Aviso fixo quando uma gravação falha. */
export function SaveErrorBanner() {
  const { saveError, retrySave } = useStore()
  if (!saveError) return null
  return (
    <button
      onClick={retrySave}
      className="fixed inset-x-0 top-0 z-[60] bg-red-600 px-4 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] text-left text-sm font-semibold text-white"
    >
      Não foi possível salvar as últimas alterações. Toque para tentar de novo. Não feche o app.
      <span className="block text-xs font-normal opacity-80">{saveError}</span>
    </button>
  )
}

/** Registra o service worker. A atualização só é aplicada quando você tocar (fora do treino). */
export function useAppUpdate() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000)
    },
  })
  return needRefresh ? () => void updateServiceWorker(true) : null
}

export function UpdateBanner({ onUpdate }: { onUpdate: (() => void) | null }) {
  const { state } = useStore()
  if (!onUpdate || state.active) return null
  return (
    <button
      onClick={onUpdate}
      className="mb-3 flex w-full items-center justify-between rounded-2xl bg-emerald-500/15 px-4 py-3 text-left text-sm font-semibold text-emerald-300 ring-1 ring-emerald-500/40"
    >
      Nova versão do GymApp disponível
      <span className="rounded-lg bg-emerald-500 px-3 py-1.5 text-black">Atualizar</span>
    </button>
  )
}

function isIosSafariTab() {
  const nav = navigator as Navigator & { standalone?: boolean }
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent)
  const standalone = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches
  return ios && !standalone
}

/** No iPhone, o Safari e o app da tela inicial guardam dados separados. */
export function SafariBanner() {
  const [hidden, setHidden] = useState(() => sessionStorage.getItem('gymapp:safari-ok') === '1')
  if (hidden || !isIosSafariTab()) return null
  return (
    <div className="mb-3 space-y-2 rounded-2xl bg-amber-400/10 p-4 text-sm ring-1 ring-amber-400/40">
      <p className="font-bold text-amber-300">Você está no Safari, não no app instalado</p>
      <p className="text-neutral-300">
        No iPhone, o Safari guarda dados separados do ícone da tela inicial. Para não dividir seu histórico, toque em
        Compartilhar → Adicionar à Tela de Início e treine sempre pelo ícone.
      </p>
      <button
        className="text-xs font-semibold text-neutral-400"
        onClick={() => { sessionStorage.setItem('gymapp:safari-ok', '1'); setHidden(true) }}
      >
        Entendi
      </button>
    </div>
  )
}

export function BackupReminder() {
  const { state } = useStore()
  const doExport = useExportBackup()
  const days = daysSince(state.meta.lastBackupAt)
  if (finishedSessions(state.sessions).length === 0) return null
  if (days != null && days <= BACKUP_REMINDER_DAYS) return null
  return (
    <button
      onClick={doExport}
      className="mb-3 flex w-full items-center justify-between gap-3 rounded-2xl bg-neutral-900 px-4 py-3 text-left text-sm ring-1 ring-amber-400/30"
    >
      <span>
        <span className="block font-semibold text-amber-300">Hora do backup</span>
        <span className="text-neutral-400">Último: {days == null ? 'nunca' : `há ${days} dias`}</span>
      </span>
      <span className="shrink-0 rounded-lg bg-amber-400 px-3 py-1.5 font-bold text-black">Salvar</span>
    </button>
  )
}
