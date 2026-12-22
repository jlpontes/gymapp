import type { AppState } from '../types'
import { migrateData } from '../db/migrate'

export { initialState, DEFAULT_SETTINGS } from './defaults'

export function backupJson(state: AppState) {
  return JSON.stringify({ ...state, timer: null, format: 'gymapp-backup', exportedAt: new Date().toISOString() }, null, 2)
}

/** Compartilha um arquivo (no iPhone: "Salvar em Arquivos"). Retorna false se cancelado. */
export async function shareFile(name: string, text: string): Promise<boolean> {
  const file = new File([text], name, { type: 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return true
}

/**
 * Compartilha um texto pela folha de compartilhar do iPhone (Mensagens, WhatsApp, Notas…).
 * Sem a folha, copia para a área de transferência. Nada passa por servidor.
 */
export async function shareText(title: string, text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await navigator.clipboard.writeText(text)
    return 'copied'
  } catch {
    return 'failed'
  }
}

export async function exportBackup(state: AppState): Promise<boolean> {
  const date = new Date().toISOString().slice(0, 10)
  return shareFile(`gymapp-backup-${date}.json`, backupJson(state))
}

export async function readBackup(file: File): Promise<AppState> {
  const text = await file.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    throw new Error('o arquivo não é um JSON válido')
  }
  return migrateData(parsed)
}

export async function requestPersistence(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
