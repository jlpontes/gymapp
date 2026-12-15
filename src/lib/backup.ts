import { useState } from 'react'
import { useStore } from '../store'
import { backupJson, exportBackup } from './storage'
import { finishedSessions } from './progress'
import { buildBackupZip, isZip, readBackupZip, type ZipPhoto } from './zip'
import { migrateData } from '../db/migrate'
import { mergeStates } from '../db/repo'
import { importPhotos, listPhotoIndex, photosForBackup } from '../db/photos'
import type { GymDB } from '../db/db'
import { SCHEMA_VERSION, type AppState, type Meta, type Session } from '../types'

const DAY = 86_400_000

/** Lembrar quando o item mais antigo fora do backup tiver este tanto de dias... */
export const BACKUP_REMINDER_DAYS = 14
/** ...ou quando houver este tanto de treinos fora do backup (2 semanas de 3 treinos). */
export const BACKUP_REMINDER_WORKOUTS = 6
/** "Agora não" esconde o lembrete por estes dias. */
export const BACKUP_SNOOZE_DAYS = 3

const startOfDay = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)

/** Dias de calendário desde `ts` (0 = hoje, 1 = ontem; null se nunca). */
export function daysSince(ts: number | undefined, now: number) {
  return ts ? Math.max(0, Math.round((startOfDay(now) - startOfDay(ts)) / DAY)) : null
}

/** "nunca", "hoje", "ontem", "há 5 dias". */
export function agoLabel(days: number | null) {
  if (days == null) return 'nunca'
  if (days <= 0) return 'hoje'
  if (days === 1) return 'ontem'
  return `há ${days} dias`
}

const sessionTime = (s: Session) => s.finishedAt ?? s.startedAt
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

// ---------------------------------------------------------------- leitura do arquivo

/** Backup lido do arquivo, ainda sem mudar nada no iPhone. */
export interface IncomingBackup {
  kind: 'json' | 'zip'
  state: AppState
  /** Momento em que o arquivo foi gerado (ms): tudo o que está nele estava salvo nesse momento */
  savedAt?: number
  photos: ZipPhoto[]
  /** Fotos do ZIP que não puderam ser lidas (ficam de fora) */
  badPhotos: number
}

/**
 * Lê o texto de um backup JSON de qualquer formato conhecido e converte para o atual.
 * Os erros são frases curtas em português, para completar "Não deu para ler o arquivo: …".
 */
export function parseBackupText(text: string): { state: AppState; savedAt?: number } {
  const t = text.replace(/^﻿/, '').trim()
  if (!t) throw new Error('o arquivo está vazio')
  let parsed: unknown
  try {
    parsed = JSON.parse(t)
  } catch {
    if (t.startsWith('{') && !t.endsWith('}')) throw new Error('o arquivo está incompleto (foi cortado no meio); exporte o backup de novo')
    throw new Error('o arquivo não é um backup do GymApp (não é um JSON válido)')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('o arquivo não é um backup do GymApp')
  const d = parsed as Record<string, unknown>
  if ((d.format !== undefined && d.format !== 'gymapp-backup') || (!('workouts' in d) && !('sessions' in d))) {
    throw new Error('o arquivo não é um backup do GymApp')
  }
  if (typeof d.version === 'number' && d.version > SCHEMA_VERSION) {
    throw new Error(
      `este backup foi feito por uma versão mais nova do GymApp (formato ${d.version}; este app lê até o ${SCHEMA_VERSION}). Atualize o app: feche e abra de novo`,
    )
  }
  let state: AppState
  try {
    state = migrateData(d)
  } catch (e) {
    throw new Error(`o backup está danificado (${(e as Error).message})`)
  }
  const exported = typeof d.exportedAt === 'string' ? Date.parse(d.exportedAt) : NaN
  const newest = state.sessions.reduce((m, s) => Math.max(m, sessionTime(s) ?? 0), 0)
  const savedAt = Math.max(Number.isFinite(exported) ? exported : 0, newest) || undefined
  return { state, savedAt }
}

/** Aceita .json (backup simples) ou .zip (backup completo, com fotos). Não muda nada no iPhone. */
export async function readBackupFile(file: Blob): Promise<IncomingBackup> {
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await file.arrayBuffer())
  } catch {
    throw new Error('não foi possível abrir o arquivo')
  }
  if (bytes.length === 0) throw new Error('o arquivo está vazio')
  if (isZip(bytes)) {
    const zip = readBackupZip(bytes)
    return { kind: 'zip', ...parseBackupText(zip.json), photos: zip.photos, badPhotos: zip.badPhotos }
  }
  return { kind: 'json', ...parseBackupText(new TextDecoder().decode(bytes)), photos: [], badPhotos: 0 }
}

// ---------------------------------------------------------------- aplicar (mesclar / substituir)

export type ImportMode = 'merge' | 'replace'

const union = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b])]

/**
 * Estado que resulta de importar o backup. Função pura: quem chama grava com replaceAll (que faz a cópia interna).
 * - Mesclar: só acrescenta (mergeStates). Num iPhone ainda sem treinos, ajustes e nome/início da ficha vêm do arquivo.
 * - Substituir: os dados passam a ser os do arquivo; o treino em andamento do iPhone continua.
 * Último backup: os dados que vieram do arquivo estão num backup feito em `savedAt`. Se tudo o que o iPhone tinha
 * até essa data está no arquivo, "último backup" passa a ser essa data (antes ficava "nunca" depois de restaurar).
 */
export function applyImport(
  current: AppState,
  incoming: Pick<IncomingBackup, 'kind' | 'state' | 'savedAt' | 'photos'>,
  mode: ImportMode,
  phonePhotos: { id: string; date: number }[],
  now: number,
): AppState {
  const file = incoming.state
  const t = incoming.savedAt != null ? Math.min(incoming.savedAt, now) : undefined
  const fileMeta: Meta = file.meta ?? {}

  // Fotos nunca são apagadas por uma importação: as do iPhone continuam lá.
  const zipIds = new Set(incoming.photos.map((p) => p.id))
  const photosCovered = incoming.kind === 'zip' && t != null && phonePhotos.every((p) => p.date > t || zipIds.has(p.id))
  const lastPhotoBackupAt = photosCovered ? Math.max(current.meta.lastPhotoBackupAt ?? 0, t!) : current.meta.lastPhotoBackupAt

  if (mode === 'replace') {
    const meta: Meta = {
      ...fileMeta,
      dismissedReports: union(current.meta.dismissedReports, fileMeta.dismissedReports),
      lastBackupAt: t ?? current.meta.lastBackupAt,
      lastPhotoBackupAt,
    }
    return { ...file, active: current.active, timer: current.timer, meta }
  }

  const merged = mergeStates(current, file)
  const freshPhone = finishedSessions(current.sessions).length === 0
  const fileIds = new Set(file.sessions.map((s) => s.id))
  const covered = t != null && finishedSessions(current.sessions).every((s) => sessionTime(s) > t || fileIds.has(s.id))
  const meta: Meta = {
    ...(freshPhone ? { ...current.meta, ...fileMeta } : { ...fileMeta, ...current.meta }),
    dismissedReports: union(current.meta.dismissedReports, fileMeta.dismissedReports),
    lastBackupAt: covered ? Math.max(current.meta.lastBackupAt ?? 0, t!) : current.meta.lastBackupAt,
    lastPhotoBackupAt,
  }
  return { ...merged, settings: freshPhone ? file.settings : current.settings, meta }
}

export const IMPORT_REASON: Record<ImportMode, string> = {
  merge: 'Antes de mesclar um backup',
  replace: 'Antes de substituir por um backup',
}

/**
 * Importa de verdade. Ordem pensada para nunca deixar nada pela metade:
 * 1. fotos (só acrescenta, numa transação: entram todas ou nenhuma; importar de novo não duplica);
 * 2. dados, com `replaceAll` (cópia interna antes, gravação numa transação).
 * Se o passo 1 falhar, nada mudou. Se o 2 falhar, os dados do iPhone continuam como estavam e as fotos
 * novas ficam (são só acréscimos); repetir a importação completa o que faltou.
 * Os erros já vêm com a frase completa para mostrar.
 */
export async function runImport(
  current: AppState,
  incoming: IncomingBackup,
  mode: ImportMode,
  replaceAll: (next: AppState, reason: string) => Promise<void>,
  database?: GymDB,
  now = Date.now(),
): Promise<{ next: AppState; addedPhotos: number }> {
  let addedPhotos = 0
  let next: AppState
  try {
    next = applyImport(current, incoming, mode, await listPhotoIndex(database), now)
    addedPhotos = await importPhotos(incoming.photos, database)
  } catch (e) {
    throw new Error(`Não deu para importar: ${friendlyError(e)}. Nada foi alterado.`, { cause: e })
  }
  try {
    await replaceAll(next, IMPORT_REASON[mode])
  } catch (e) {
    const photos = addedPhotos ? ` ${addedPhotos === 1 ? 'A foto nova já entrou' : `As ${addedPhotos} fotos novas já entraram`}.` : ''
    throw new Error(
      `Não deu para gravar os dados do backup: ${friendlyError(e)}. Seus dados continuam como estavam.${photos} Tente de novo: nada será duplicado.`,
      { cause: e },
    )
  }
  return { next, addedPhotos }
}

// ---------------------------------------------------------------- o que está fora do backup

export interface BackupRisk {
  /** Treinos finalizados depois do último backup */
  sessions: number
  /** Fotos tiradas depois do último backup completo (ZIP) */
  photos: number
  /** Dias desde o último backup (null = nunca) */
  days: number | null
  /** Idade em dias do item mais antigo fora do backup (null = nada fora) */
  oldestDays: number | null
  /** Hora de lembrar (nunca durante o treino) */
  due: boolean
}

export function backupRisk(state: AppState, photos: { date: number }[] | null, now: number): BackupRisk {
  const last = state.meta.lastBackupAt ?? 0
  const lastPhotos = state.meta.lastPhotoBackupAt ?? 0
  const times = [
    ...finishedSessions(state.sessions).map(sessionTime).filter((t) => t > last),
    ...(photos ?? []).map((p) => p.date).filter((d) => d > lastPhotos),
  ]
  const sessions = finishedSessions(state.sessions).filter((s) => sessionTime(s) > last).length
  const oldest = times.length ? Math.min(...times) : null
  const oldestDays = oldest == null ? null : Math.max(0, Math.floor((now - oldest) / DAY))
  const due = !state.active && oldestDays != null && (sessions >= BACKUP_REMINDER_WORKOUTS || oldestDays >= BACKUP_REMINDER_DAYS)
  return { sessions, photos: times.length - sessions, days: daysSince(state.meta.lastBackupAt, now), oldestDays, due }
}

/** "12 treinos e 3 fotos ainda não estão em nenhum backup". */
export function riskText(r: Pick<BackupRisk, 'sessions' | 'photos'>) {
  const parts = [r.sessions && plural(r.sessions, 'treino', 'treinos'), r.photos && plural(r.photos, 'foto', 'fotos')].filter(Boolean)
  if (!parts.length) return 'Tudo o que está neste iPhone já está num backup.'
  const one = r.sessions + r.photos === 1
  return `${parts.join(' e ')} ainda não ${one ? 'está' : 'estão'} em nenhum backup.`
}

// ---------------------------------------------------------------- erros e compartilhamento

/** Mensagem curta em português para um erro de leitura ou gravação. */
export function friendlyError(e: unknown): string {
  const err = e as { name?: string; message?: string; inner?: { name?: string } } | null
  const names = [err?.name, err?.inner?.name]
  if (names.includes('QuotaExceededError') || /quota/i.test(err?.message ?? '')) {
    return 'não há espaço livre suficiente no iPhone. Libere espaço (Ajustes do iPhone › Geral › Armazenamento) e tente de novo'
  }
  return err?.message || 'erro desconhecido'
}

export type ShareResult = 'shared' | 'cancelled' | 'needs-tap'

/**
 * No iPhone abre a planilha de compartilhamento ("Salvar em Arquivos"); sem ela, baixa o arquivo.
 * 'needs-tap': o iPhone só abre a planilha logo depois de um toque, e preparar o arquivo demorou; peça outro toque.
 */
export async function shareOrDownload(file: File, afterTap = false): Promise<ShareResult> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name })
      return 'shared'
    } catch (e) {
      const name = (e as Error).name
      if (name === 'AbortError') return 'cancelled'
      if (name === 'NotAllowedError' && !afterTap) return 'needs-tap'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'shared'
}

// ---------------------------------------------------------------- qual cópia do app

/**
 * No iPhone, o app aberto numa aba do Safari guarda dados separados do app da Tela de Início.
 * Um backup feito pela aba não leva os treinos feitos pelo ícone (aconteceu: backup com 0 treinos).
 */
export function isBrowserTab(): boolean {
  try {
    const nav = navigator as Navigator & { standalone?: boolean }
    const ios = /iPhone|iPad|iPod/.test(nav.userAgent) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1)
    const standalone = nav.standalone === true || window.matchMedia('(display-mode: standalone)').matches
    return ios && !standalone
  } catch {
    return false
  }
}

// ---------------------------------------------------------------- exportar

/** Exporta o backup simples (JSON) ou completo (ZIP com fotos) e anota a data, para o lembrete. */
export function useBackupExport() {
  const { state, update } = useStore()
  const [busy, setBusy] = useState(false)
  const [pending, setPending] = useState<{ file: File; at: number } | null>(null)
  const [error, setError] = useState('')

  const mark = (at: number, full: boolean) =>
    update((d) => {
      d.meta.lastBackupAt = Math.max(d.meta.lastBackupAt ?? 0, at)
      if (full) d.meta.lastPhotoBackupAt = Math.max(d.meta.lastPhotoBackupAt ?? 0, at)
    })

  const exportJson = async () => {
    const at = Date.now()
    setError('')
    const ok = await exportBackup(state)
    if (ok) mark(at, false)
    return ok
  }

  const exportFull = async () => {
    const at = Date.now()
    setError('')
    setBusy(true)
    try {
      const zip = buildBackupZip(backupJson(state), await photosForBackup(), at)
      const file = new File([zip as Uint8Array<ArrayBuffer>], `gymapp-backup-completo-${new Date(at).toISOString().slice(0, 10)}.zip`, { type: 'application/zip' })
      const r = await shareOrDownload(file)
      if (r === 'shared') mark(at, true)
      if (r === 'needs-tap') setPending({ file, at })
      return r === 'shared'
    } catch (e) {
      setError(`Não deu para montar o backup completo: ${friendlyError(e)}. Nada foi alterado.`)
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Segundo toque, quando o iPhone pediu ("Salvar arquivo"). */
  const sharePending = async () => {
    if (!pending) return false
    const r = await shareOrDownload(pending.file, true)
    if (r === 'shared') mark(pending.at, true)
    setPending(null)
    return r === 'shared'
  }

  return { exportJson, exportFull, sharePending, pending: pending && { name: pending.file.name, size: pending.file.size }, busy, error }
}
