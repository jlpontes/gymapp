import { useState } from 'react'
import { useStore } from '../store'
import { backupRisk, riskText, useBackupExport } from '../lib/backup'
import { useNow } from '../lib/useNow'
import { Button } from './ui'

/**
 * Backup em um toque no resumo do treino: os dados só existem no iPhone, e logo depois de treinar é o
 * melhor momento de tirar uma cópia. Só o JSON (rápido); o backup com fotos fica em Ajustes.
 */
export function QuickBackup() {
  const { state } = useStore()
  const now = useNow()
  const { exportJson } = useBackupExport()
  const [saved, setSaved] = useState(false)
  const risk = backupRisk(state, [], now)

  if (saved) {
    return (
      <p role="status" className="mt-4 rounded-control bg-surface px-3 py-3 text-footnote text-accent-fg">
        Backup salvo ✓ <span className="text-muted">(as fotos entram no backup completo, em Ajustes)</span>
      </p>
    )
  }
  if (!risk.sessions) return null
  return (
    <div className="mt-4 flex items-center gap-3 rounded-control bg-surface px-3 py-2">
      <p className="min-w-0 flex-1 text-footnote text-muted">{riskText(risk)}</p>
      <Button variant="ghost" className="shrink-0 ring-1 ring-line-strong" onClick={() => void exportJson().then((ok) => ok && setSaved(true))}>
        Salvar backup
      </Button>
    </div>
  )
}
