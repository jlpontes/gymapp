import { useState } from 'react'
import { useStore } from '../store'
import { agoLabel, BACKUP_SNOOZE_DAYS, backupRisk, riskText, useBackupExport } from '../lib/backup'
import { useNow } from '../lib/useNow'
import { usePhotoIndex } from '../db/photos'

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
        className="-mb-2 min-h-11 pr-4 text-sm font-semibold text-neutral-400"
        onClick={() => { sessionStorage.setItem('gymapp:safari-ok', '1'); setHidden(true) }}
      >
        Entendi
      </button>
    </div>
  )
}

const SNOOZE_KEY = 'gymapp:backup-depois'

/**
 * Lembrete de backup no Hoje. Só aparece quando há algo fora do backup há 14 dias ou 6 treinos sem backup,
 * nunca durante o treino, e "Agora não" esconde por 3 dias. Diz o que está em risco.
 */
export function BackupReminder() {
  const { state } = useStore()
  const photos = usePhotoIndex()
  const now = useNow()
  const { exportJson, exportFull, sharePending, pending, busy } = useBackupExport()
  const [snoozedUntil, setSnoozedUntil] = useState(() => {
    try {
      return Number(localStorage.getItem(SNOOZE_KEY)) || 0
    } catch {
      return 0
    }
  })
  // sem treinos nesta cópia do app (ex.: aba do Safari), não há o que lembrar
  if (photos == null || !state.sessions.some((s) => s.finishedAt)) return null
  const risk = backupRisk(state, photos, now)
  if (!risk.due || now < snoozedUntil) return null
  // fotos fora do backup: o lembrete oferece o backup completo (ZIP); senão, o JSON rápido
  const full = risk.photos > 0
  const snooze = () => {
    const until = Date.now() + BACKUP_SNOOZE_DAYS * 86_400_000
    try {
      localStorage.setItem(SNOOZE_KEY, String(until))
    } catch {
      /* sem localStorage: esconde só agora */
    }
    setSnoozedUntil(until)
  }
  return (
    <section aria-label="Hora do backup" className="mb-3 rounded-2xl bg-neutral-900 px-4 pt-3 text-sm ring-1 ring-amber-400/30">
      <p className="font-semibold text-amber-300">Hora do backup</p>
      <p className="text-neutral-200">{riskText(risk)}</p>
      <p className="text-neutral-400">Último backup: {agoLabel(risk.days)}</p>
      <div className="flex items-center justify-end gap-2 py-2">
        <button className="min-h-11 px-3 font-semibold text-neutral-400" onClick={snooze}>Agora não</button>
        <button
          className="min-h-11 rounded-lg bg-amber-400 px-4 font-bold text-black disabled:opacity-50"
          disabled={busy}
          onClick={() => void (pending ? sharePending() : full ? exportFull() : exportJson())}
        >
          {busy ? 'Preparando…' : pending ? 'Salvar arquivo' : full ? 'Salvar com fotos' : 'Salvar backup'}
        </button>
      </div>
    </section>
  )
}
