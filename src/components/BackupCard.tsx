import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { Button, Card } from './ui'
import { exportBackup, readBackup, requestPersistence } from '../lib/storage'
import { listSnapshots, mergeStates, readSnapshot } from '../db/repo'
import { dateLabel } from '../lib/format'
import { finishedSessions } from '../lib/progress'
import type { AppState } from '../types'

export const BACKUP_REMINDER_DAYS = 14

export function daysSince(ts?: number) {
  return ts ? Math.floor((Date.now() - ts) / 86_400_000) : null
}

export function useExportBackup() {
  const { state, update } = useStore()
  return async () => {
    const ok = await exportBackup(state)
    if (ok) update((d) => { d.meta.lastBackupAt = Date.now() })
    return ok
  }
}

function summary(s: AppState) {
  const done = finishedSessions(s.sessions)
  const last = done[0]
  return `${done.length} treinos${last ? `, último em ${dateLabel(last.startedAt)}` : ''} · ${s.workouts.length} fichas`
}

export function BackupCard() {
  const { state, replaceAll } = useStore()
  const doExport = useExportBackup()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [incoming, setIncoming] = useState<AppState | null>(null)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const days = daysSince(state.meta.lastBackupAt)

  useEffect(() => { void requestPersistence().then(setPersisted) }, [])

  const apply = async (mode: 'merge' | 'replace') => {
    if (!incoming) return
    const next = mode === 'merge' ? mergeStates(state, incoming) : { ...incoming, active: state.active, timer: state.timer, meta: state.meta }
    await replaceAll(next, mode === 'merge' ? 'Antes de mesclar um backup' : 'Antes de substituir por um backup')
    setMsg(mode === 'merge' ? `Backup mesclado: agora são ${finishedSessions(next.sessions).length} treinos.` : 'Backup restaurado.')
    setIncoming(null)
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Backup</h2>
      <p className="text-sm text-neutral-400">
        Seus dados ficam só neste iPhone. Exporte e escolha “Salvar em Arquivos” → iCloud Drive.
        As fotos de progresso não entram no JSON: exporte em Progresso › Corpo › Fotos.
      </p>
      <p className={`text-sm ${days == null || days > BACKUP_REMINDER_DAYS ? 'text-amber-300' : 'text-neutral-400'}`}>
        Último backup: {days == null ? 'nunca' : days === 0 ? 'hoje' : `há ${days} dia${days > 1 ? 's' : ''}`}
      </p>
      <Button variant="primary" className="w-full" onClick={doExport}>Exportar backup (JSON)</Button>
      <Button className="w-full" onClick={() => fileRef.current?.click()}>Importar backup (JSON)</Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          setMsg('')
          try {
            setIncoming(await readBackup(f))
          } catch (err) {
            setMsg(`Não deu para ler o arquivo: ${(err as Error).message}. Nada foi alterado.`)
          }
        }}
      />
      {incoming && (
        <div className="space-y-3 rounded-xl bg-black p-3 ring-1 ring-amber-400/40">
          <p className="text-sm">
            <b>Arquivo:</b> {summary(incoming)}
            <br />
            <b>Neste iPhone:</b> {summary(state)}
          </p>
          <p className="text-xs text-neutral-400">Antes de qualquer opção, o app guarda uma cópia interna dos dados atuais.</p>
          <Button variant="primary" className="w-full" onClick={() => apply('merge')}>Mesclar (recomendado)</Button>
          <Button variant="danger" className="w-full" onClick={() => apply('replace')}>Substituir tudo pelo arquivo</Button>
          <button className="w-full py-2 text-sm text-neutral-400" onClick={() => setIncoming(null)}>Cancelar</button>
        </div>
      )}
      {msg && <p className="text-sm text-amber-300">{msg}</p>}
      <p className="text-xs text-neutral-500">
        {finishedSessions(state.sessions).length} treinos salvos · armazenamento {persisted ? 'protegido' : 'padrão'}
      </p>
    </Card>
  )
}

/** Cópias automáticas guardadas no próprio aparelho (as 10 mais recentes). */
export function SnapshotsCard() {
  const { state, replaceAll } = useStore()
  const [items, setItems] = useState<Awaited<ReturnType<typeof listSnapshots>>>([])
  const [confirm, setConfirm] = useState<number | null>(null)
  const [msg, setMsg] = useState('')

  useEffect(() => { void listSnapshots().then(setItems) }, [state.sessions.length, msg])

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Cópias automáticas</h2>
      <p className="text-sm text-neutral-400">
        O app guarda sozinho as 10 últimas versões dos seus dados (ao finalizar treinos, importar ou editar). Servem para desfazer
        um erro. Não substituem o backup no iCloud.
      </p>
      {items.length === 0 && <p className="text-sm text-neutral-500">Nenhuma cópia ainda.</p>}
      {items.map((it) => (
        <div key={it.id} className="flex items-center gap-2 border-t border-white/5 pt-2 text-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate">{it.reason}</p>
            <p className="text-xs text-neutral-500">
              {new Date(it.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {it.sessions} treinos
            </p>
          </div>
          {confirm === it.id ? (
            <Button
              variant="danger"
              className="!min-h-10 text-sm"
              onClick={async () => {
                await replaceAll(await readSnapshot(it.id!), 'Antes de restaurar uma cópia automática')
                setConfirm(null)
                setMsg('Cópia restaurada.')
              }}
            >
              Confirmar
            </Button>
          ) : (
            <Button className="!min-h-10 text-sm" onClick={() => setConfirm(it.id!)}>Restaurar</Button>
          )}
        </div>
      ))}
      {msg && <p className="text-sm text-emerald-300">{msg}</p>}
    </Card>
  )
}
