import { useState } from 'react'
import { coachEndpoint, saveCoachConfig } from '../lib/coach'
import { useCoachConfig } from '../lib/useCoachConfig'
import { Button, Card, Field } from './ui'

const INPUT = 'h-12 w-full rounded-control bg-surface-2 px-3 outline-none focus:ring-2 focus:ring-accent'

/**
 * Ajustes › Coach (IA). Endereço e token ficam só neste aparelho (localStorage),
 * fora do estado do app e do backup: o token nunca vai parar num arquivo de backup.
 */
export function CoachSetting() {
  const config = useCoachConfig()
  const [url, setUrl] = useState(config?.url ?? '')
  const [token, setToken] = useState(config?.token ?? '')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)

  const save = () => {
    if (!coachEndpoint(url)) return setMessage({ tone: 'error', text: 'Use o endereço completo, começando com https://' })
    if (token.trim().length < 16) return setMessage({ tone: 'error', text: 'O token parece curto demais. Copie de novo do app Senhas.' })
    const ok = saveCoachConfig({ url, token })
    setMessage(ok ? { tone: 'ok', text: 'Coach configurado neste iPhone.' } : { tone: 'error', text: 'Este navegador não deixou guardar. Abra o app pela Tela de Início.' })
  }

  const remove = () => {
    saveCoachConfig(null)
    setUrl('')
    setToken('')
    setMessage({ tone: 'ok', text: 'Coach removido deste iPhone.' })
  }

  return (
    <Card className="space-y-3">
      <h2 className="font-bold">Coach (IA)</h2>
      <p className="text-footnote text-muted">
        Liga o botão “Analisar com o Coach” no resumo do treino e no Histórico. Ele só aconselha: nunca muda carga nem recorde.
      </p>
      <Field label="Endereço da API">
        <input
          type="url"
          inputMode="url"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://gymcoach.sua-conta.workers.dev"
          className={INPUT}
        />
      </Field>
      <Field label="Token" hint="Endereço e token ficam só neste iPhone, fora do backup. Guarde o token também no app Senhas.">
        <input
          type="password"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          className={INPUT}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Button variant="primary" onClick={save}>Salvar</Button>
        <Button onClick={remove} disabled={!config && !url && !token}>Remover</Button>
      </div>
      <p role="status" aria-live="polite" className={`text-footnote ${message?.tone === 'error' ? 'text-danger-fg' : 'text-accent-fg'}`}>
        {message?.text ?? (config ? 'Configurado ✓' : '')}
      </p>
    </Card>
  )
}
