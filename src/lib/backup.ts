import { useStore } from '../store'
import { exportBackup } from './storage'

export const BACKUP_REMINDER_DAYS = 14

/** Dias inteiros desde `ts` (null se nunca). */
export function daysSince(ts: number | undefined, now: number) {
  return ts ? Math.floor((now - ts) / 86_400_000) : null
}

/** Exporta o backup e anota a data, para o lembrete de 14 dias. */
export function useExportBackup() {
  const { state, update } = useStore()
  return async () => {
    const ok = await exportBackup(state)
    if (ok) update((d) => { d.meta.lastBackupAt = Date.now() })
    return ok
  }
}
