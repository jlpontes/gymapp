import { useRef, useState } from 'react'
import type { AppState } from '../types'
import { Button, Card } from '../components/ui'
import { getQuarantine, writeAll } from '../db/repo'
import { shareFile } from '../lib/storage'
import { readBackupFile } from '../lib/backup'
import { initialState } from '../lib/defaults'

/** Aparece quando os dados salvos não puderam ser lidos. Nada é sobrescrito sem você decidir. */
export function RecoveryScreen({ error, quarantineId, onRecovered }: { error: string; quarantineId: number; onRecovered: (s: AppState) => void }) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState('')
  const [confirmFresh, setConfirmFresh] = useState(false)

  const downloadRaw = async () => {
    const q = await getQuarantine(quarantineId)
    if (q) await shareFile(`gymapp-dados-originais-${new Date(q.at).toISOString().slice(0, 10)}.json`, q.raw)
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 p-4 pt-[calc(env(safe-area-inset-top)+24px)]">
      <h1 className="text-2xl font-black">Seus dados precisam de atenção</h1>
      <Card className="space-y-2">
        <p>O GymApp não conseguiu ler os dados salvos. <b>Nada foi apagado</b>: uma cópia exata foi guardada no aparelho.</p>
        <p className="text-footnote text-subtle">Detalhe técnico: {error}</p>
      </Card>
      <Button variant="primary" className="w-full" onClick={downloadRaw}>1. Salvar os dados originais (arquivo)</Button>
      <Button className="w-full" onClick={() => fileRef.current?.click()}>2. Restaurar de um backup</Button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json,application/zip,.zip"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (!f) return
          try {
            const state = (await readBackupFile(f)).state
            await writeAll(state)
            onRecovered(state)
          } catch (err) {
            setMsg(`Este backup também não pôde ser lido: ${(err as Error).message}`)
          }
        }}
      />
      {!confirmFresh ? (
        <button className="w-full py-3 text-footnote text-muted" onClick={() => setConfirmFresh(true)}>
          Começar do zero
        </button>
      ) : (
        <Button
          variant="danger"
          className="w-full"
          onClick={async () => {
            const s = initialState()
            await writeAll(s)
            onRecovered(s)
          }}
        >
          Confirmar: começar do zero (a cópia dos dados originais continua guardada)
        </Button>
      )}
      {msg && <p className="text-footnote text-warning-fg">{msg}</p>}
      <p className="text-caption text-faint">Dica: mande o arquivo do passo 1 para o Claude no chat do projeto para tentar recuperar.</p>
    </div>
  )
}
