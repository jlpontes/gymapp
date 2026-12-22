import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { Button, Card } from './ui'
import { requestPersistence } from '../lib/storage'
import { agoLabel, backupRisk, daysSince, isBrowserTab, readBackupFile, riskText, runImport, useBackupExport, type ImportMode, type IncomingBackup } from '../lib/backup'
import { useNow } from '../lib/useNow'
import { listSnapshots, readSnapshot } from '../db/repo'
import { listPhotoIndex, usePhotoIndex } from '../db/photos'
import { dateLabel } from '../lib/format'
import { finishedSessions } from '../lib/progress'
import type { AppState } from '../types'

function summary(s: AppState) {
  const done = finishedSessions(s.sessions)
  const last = done[0]
  return `${done.length} treinos${last ? `, último em ${dateLabel(last.startedAt)}` : ''} · ${s.workouts.length} fichas`
}

const mb = (bytes: number) =>
  bytes < 1_048_576 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1_048_576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
const fotos = (n: number) => `${n} foto${n === 1 ? '' : 's'}`

interface Preview extends IncomingBackup {
  /** Fotos do arquivo que ainda não estão no iPhone */
  newPhotos: number
  /** Treinos do iPhone que não estão no arquivo (Substituir apagaria) */
  onlyHere: number
}

export function BackupCard() {
  const { state, replaceAll } = useStore()
  const photos = usePhotoIndex()
  const { exportJson, exportFull, sharePending, pending, busy, error } = useBackupExport()
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null)
  const [incoming, setIncoming] = useState<Preview | null>(null)
  const [importing, setImporting] = useState(false)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const now = useNow()
  const risk = backupRisk(state, photos, now)
  const photoCount = photos?.length ?? 0
  const workouts = finishedSessions(state.sessions).length
  const [tab] = useState(isBrowserTab)
  // Backup sem nenhum treino: confirma antes (provavelmente é a cópia errada do app)
  const [confirmEmpty, setConfirmEmpty] = useState<'json' | 'zip' | null>(null)
  const guard = (kind: 'json' | 'zip', run: () => Promise<unknown>) => () => {
    if (workouts === 0 && confirmEmpty !== kind) setConfirmEmpty(kind)
    else {
      setConfirmEmpty(null)
      void run()
    }
  }
  const photoBytes = photos?.reduce((t, p) => t + p.size, 0) ?? 0

  useEffect(() => { void requestPersistence().then(setPersisted) }, [])

  const pick = async (f: File) => {
    setMsg(null)
    setIncoming(null)
    try {
      const b = await readBackupFile(f)
      const have = new Set((await listPhotoIndex()).map((p) => p.id))
      const ids = new Set(b.state.sessions.map((x) => x.id))
      setIncoming({
        ...b,
        newPhotos: b.photos.filter((p) => !have.has(p.id)).length,
        onlyHere: finishedSessions(state.sessions).filter((x) => !ids.has(x.id)).length,
      })
    } catch (err) {
      setMsg({ text: `Não deu para ler o arquivo: ${(err as Error).message}. Nada foi alterado.`, ok: false })
    }
  }

  const apply = async (mode: ImportMode) => {
    if (!incoming || importing) return
    setImporting(true)
    try {
      const { next, addedPhotos } = await runImport(state, incoming, mode, replaceAll)
      const extra = addedPhotos ? ` ${fotos(addedPhotos)} ${addedPhotos === 1 ? 'acrescentada' : 'acrescentadas'}.` : ''
      setMsg({ text: (mode === 'merge' ? `Backup mesclado: agora são ${finishedSessions(next.sessions).length} treinos.` : 'Backup restaurado.') + extra, ok: true })
      setIncoming(null)
    } catch (err) {
      setMsg({ text: (err as Error).message, ok: false })
    } finally {
      setImporting(false)
    }
  }

  const atRisk = risk.sessions + risk.photos > 0

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Backup</h2>
      <p className="text-footnote text-muted">
        Seus dados ficam só neste iPhone. Exporte e escolha “Salvar em Arquivos” → iCloud Drive.
      </p>
      <p className="text-footnote">
        Neste app: <b>{workouts} {workouts === 1 ? 'treino' : 'treinos'}</b>
        {photoCount > 0 && <> e <b>{fotos(photoCount)}</b></>}
      </p>
      {tab && (
        <p role="note" className="rounded-control bg-warning/10 p-3 text-footnote text-warning-fg ring-1 ring-warning/40">
          <b>Você abriu pelo Safari.</b> Os dados do app na Tela de Início ficam separados: para fazer backup dos seus treinos,
          abra pelo ícone.
        </p>
      )}
      <div className="space-y-0.5 text-footnote">
        <p className={risk.days == null && finishedSessions(state.sessions).length ? 'text-warning-fg' : 'text-soft'}>
          Último backup: {agoLabel(risk.days)}
          {photoCount > 0 && <> · com fotos: {agoLabel(daysSince(state.meta.lastPhotoBackupAt, now))}</>}
        </p>
        {workouts + photoCount === 0 ? (
          <p className="text-muted">Ainda não há treinos nem fotos neste app.</p>
        ) : (
          <p className={atRisk ? 'text-warning-fg' : 'text-accent-fg'}>{riskText(risk)}</p>
        )}
      </div>

      {confirmEmpty && (
        <div role="alert" className="space-y-2 rounded-control bg-field p-3 text-footnote ring-1 ring-warning/40">
          <p className="font-semibold text-warning-fg">Esta cópia do app não tem nenhum treino.</p>
          <p className="text-soft">
            Se você treina pelo ícone da Tela de Início, abra o app por lá e faça o backup de lá: no iPhone, o Safari e o
            ícone guardam dados separados.
          </p>
          <div className="flex gap-2">
            <Button className="flex-1" onClick={() => setConfirmEmpty(null)}>Cancelar</Button>
            <Button className="flex-1" onClick={guard(confirmEmpty, confirmEmpty === 'json' ? exportJson : exportFull)}>Exportar mesmo assim</Button>
          </div>
        </div>
      )}
      <Button variant="primary" className="w-full" onClick={guard('json', exportJson)}>Exportar backup (JSON)</Button>
      <p className="-mt-1 text-caption text-muted">Rápido: treinos, fichas, medidas e marcos. Sem as fotos.</p>

      {photoCount > 0 && (
        <>
          {pending ? (
            <Button variant="primary" className="w-full" onClick={sharePending}>Salvar arquivo ({mb(pending.size)})</Button>
          ) : (
            <Button className="w-full" disabled={busy} onClick={guard('zip', exportFull)}>{busy ? 'Preparando o backup completo…' : 'Backup completo (com fotos)'}</Button>
          )}
          <p className="-mt-1 text-caption text-muted">
            Arquivo .zip com os mesmos dados {photoCount === 1 ? 'a foto' : `as ${fotos(photoCount)}`} de progresso (cerca de {mb(photoBytes)}). Use de vez em quando.
          </p>
        </>
      )}
      {error && <p role="alert" className="text-footnote text-warning-fg">{error}</p>}

      <Button className="w-full" onClick={() => fileRef.current?.click()}>Importar backup (JSON ou ZIP)</Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json,application/zip,.zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void pick(f)
        }}
      />
      {incoming && (
        <div className="space-y-3 rounded-control bg-field p-3 ring-1 ring-warning/40">
          <p className="text-footnote">
            <b>Arquivo{incoming.kind === 'zip' ? ' (backup completo)' : ''}:</b> {summary(incoming.state)}
            {incoming.kind === 'zip' && ` · ${fotos(incoming.photos.length)}`}
            <br />
            <b>Neste iPhone:</b> {summary(state)}
            {incoming.kind === 'zip' && ` · ${fotos(photoCount)}`}
          </p>
          {incoming.savedAt && <p className="text-caption text-muted">Backup feito em {dateLabel(incoming.savedAt)}</p>}
          {incoming.kind === 'zip' && (
            <p className="text-footnote text-soft">
              {incoming.newPhotos ? `${fotos(incoming.newPhotos)} ${incoming.newPhotos === 1 ? 'nova será acrescentada' : 'novas serão acrescentadas'}.` : 'Todas as fotos do arquivo já estão neste iPhone.'}
            </p>
          )}
          {incoming.badPhotos > 0 && (
            <p className="text-footnote text-warning-fg">
              {incoming.badPhotos === 1 ? '1 foto do arquivo está danificada e vai ficar de fora.' : `${incoming.badPhotos} fotos do arquivo estão danificadas e vão ficar de fora.`}
            </p>
          )}
          <p className="text-caption text-muted">
            Antes de qualquer opção, o app guarda uma cópia interna dos dados atuais. Nenhuma foto do iPhone é apagada.
          </p>
          <Button variant="primary" className="w-full" disabled={importing} onClick={() => apply('merge')}>Mesclar (recomendado)</Button>
          <p className="-mt-1 text-caption text-muted">Só acrescenta o que falta. Nada deste iPhone é apagado.</p>
          <Button variant="danger" className="w-full" disabled={importing} onClick={() => apply('replace')}>Substituir tudo pelo arquivo</Button>
          {incoming.onlyHere > 0 && (
            <p className="-mt-1 text-caption text-warning-fg">
              Substituir tira {incoming.onlyHere === 1 ? '1 treino deste iPhone que não está' : `${incoming.onlyHere} treinos deste iPhone que não estão`} no
              arquivo (ficam só na cópia interna).
            </p>
          )}
          <button className="min-h-11 w-full text-footnote text-muted" onClick={() => setIncoming(null)}>Cancelar</button>
        </div>
      )}
      {msg && <p role="status" className={`text-footnote ${msg.ok ? 'text-accent-fg' : 'text-warning-fg'}`}>{msg.text}</p>}

      <details className="rounded-control bg-surface-2/60 p-3 text-footnote text-soft">
        <summary className="flex min-h-11 items-center font-semibold">Salvar sempre na mesma pasta do iCloud (atalho)</summary>
        <p className="mt-2 text-muted">Um atalho do iPhone guarda o backup direto numa pasta, sem perguntar onde salvar.</p>
        <ol className="mt-2 list-decimal space-y-1 pl-5">
          <li>No app <b>Arquivos</b>, crie a pasta <b>GymApp</b> no iCloud Drive.</li>
          <li>No app <b>Atalhos</b>, toque em <b>+</b> e dê o nome <b>Backup GymApp</b>.</li>
          <li>Nos detalhes do atalho (ícone <b>ⓘ</b>), ative <b>Mostrar na Planilha de Compartilhamento</b> e deixe só <b>Arquivos</b>.</li>
          <li>Adicione a ação <b>Salvar Arquivo</b>, escolha a pasta <b>iCloud Drive › GymApp</b> e desligue <b>Perguntar Onde Salvar</b>.</li>
          <li>No GymApp, toque em <b>Exportar backup</b> e escolha <b>Backup GymApp</b> na lista de compartilhamento.</li>
        </ol>
        <p className="mt-2 text-muted">O app não roda sozinho em segundo plano: o lembrete no Hoje avisa quando for hora.</p>
      </details>

      <p className="text-caption text-muted">
        Armazenamento {persisted ? 'protegido' : 'padrão'}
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
      <p className="text-footnote text-muted">
        O app guarda sozinho as 10 últimas versões dos seus dados (ao finalizar treinos, importar ou editar) e a primeira de
        cada um dos últimos 7 dias. Servem para desfazer um erro. Não substituem o backup no iCloud.
      </p>
      {items.length === 0 && <p className="text-footnote text-subtle">Nenhuma cópia ainda.</p>}
      {items.map((it) => (
        <div key={it.id} className="flex items-center gap-2 border-t border-line pt-2 text-footnote">
          <div className="min-w-0 flex-1">
            <p className="truncate">{it.reason}</p>
            <p className="text-caption text-subtle">
              {new Date(it.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })} · {it.sessions} treinos
            </p>
          </div>
          {confirm === it.id ? (
            <Button
              variant="danger"
              className="!min-h-11 text-footnote"
              onClick={async () => {
                await replaceAll(await readSnapshot(it.id!), 'Antes de restaurar uma cópia automática')
                setConfirm(null)
                setMsg('Cópia restaurada.')
              }}
            >
              Confirmar
            </Button>
          ) : (
            <Button className="!min-h-11 text-footnote" onClick={() => setConfirm(it.id!)}>Restaurar</Button>
          )}
        </div>
      ))}
      {msg && <p className="text-footnote text-accent-fg">{msg}</p>}
    </Card>
  )
}
