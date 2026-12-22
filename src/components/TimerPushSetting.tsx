import { useState } from 'react'
import { useStore } from '../store'
import { useCoachConfig } from '../lib/useCoachConfig'
import { useTimerPushConfig } from '../lib/useTimerPush'
import {
  browserPushPlatform,
  disableTimerPush,
  enableTimerPush,
  isStandalone,
  pushSupported,
  testTimerPush,
  TIMER_PUSH_ERROR_TEXT,
  TimerPushError,
} from '../lib/timerPush'
import { Button, Switch } from './ui'

/**
 * Ajustes › Timer › "Aviso com o app fechado" (desligado por padrão). Ligar pede a permissão de notificação
 * (só no toque) e usa o endereço e o token do Coach. Explicação e teste no iPhone em docs/IOS.md.
 */
export function TimerPushSetting() {
  const { state } = useStore()
  const coach = useCoachConfig()
  const config = useTimerPushConfig()
  const [busy, setBusy] = useState<'on' | 'off' | 'test' | null>(null)
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const on = !!config
  const supported = pushSupported()

  const turnOn = async () => {
    if (!coach) return setMessage({ tone: 'error', text: 'Configure o Coach (IA), mais abaixo nesta tela, e ligue de novo.' })
    if (!supported) return setMessage({ tone: 'error', text: TIMER_PUSH_ERROR_TEXT.unsupported })
    setBusy('on')
    setMessage(null)
    try {
      // a pergunta "Permitir notificações?" sai daqui, ainda dentro do toque
      await enableTimerPush(coach, browserPushPlatform())
      setMessage({ tone: 'ok', text: 'Aviso ligado. Toque em “Testar aviso” e bloqueie o iPhone.' })
    } catch (e) {
      setMessage({ tone: 'error', text: e instanceof TimerPushError ? e.message : TIMER_PUSH_ERROR_TEXT.subscribe })
    } finally {
      setBusy(null)
    }
  }

  const turnOff = async () => {
    setBusy('off')
    setMessage(null)
    await disableTimerPush(coach, supported ? { registration: () => navigator.serviceWorker.getRegistration().then((r) => r ?? null) } : null)
    setBusy(null)
    setMessage({ tone: 'ok', text: 'Aviso desligado.' })
  }

  const test = async () => {
    if (!coach || !config) return
    setBusy('test')
    const ok = await testTimerPush(coach, config, Date.now())
    setBusy(null)
    setMessage(
      ok
        ? { tone: 'ok', text: 'Aviso marcado para daqui a 10 segundos. Bloqueie o iPhone agora.' }
        : { tone: 'error', text: 'Não foi possível falar com o Coach. Confira a internet e tente de novo.' },
    )
  }

  // Por que não dá para ligar (ou por que está parado), em uma linha
  const note = !supported
    ? isStandalone()
      ? 'Este iPhone não recebe notificações de apps da Tela de Início (precisa do iOS 16.4 ou mais novo).'
      : 'No iPhone, só funciona no app aberto pelo ícone da Tela de Início (iOS 16.4 ou mais novo), não no Safari.'
    : !coach
      ? on
        ? 'O Coach (IA) foi removido: o aviso fica parado até configurar o Coach de novo.'
        : 'Precisa do Coach (IA) configurado, mais abaixo nesta tela.'
      : null

  return (
    <div className="space-y-2 border-t border-line pt-2">
      <Switch on={on} onChange={(v) => void (busy ? undefined : v ? turnOn() : turnOff())}>
        Aviso com o app fechado
      </Switch>
      <p className="text-caption text-subtle">
        Com o iPhone bloqueado ou outro app na frente, chega a notificação “Descanso acabou” com o som de notificação do
        iPhone (a música continua). Só no app aberto pelo ícone da Tela de Início (iOS 16.4 ou mais novo) e com internet.
        Usa o Coach (IA): o servidor só fica sabendo a hora em que o descanso acaba.
      </p>
      {note && <p className="text-caption text-muted">{note}</p>}
      {on && coach && config.falhouEm !== undefined && (
        <p className="text-caption text-info-fg">
          <span aria-hidden>ⓘ </span>A última tentativa de marcar o aviso não deu certo (sem internet, Coach fora do ar ou
          notificações desligadas no iPhone). Com o app na tela, o bipe continua igual.
        </p>
      )}
      {on && coach && (
        <Button className="w-full" onClick={() => void test()} disabled={!!busy || !!state.timer}>
          {busy === 'test' ? 'Marcando…' : 'Testar aviso (10 s)'}
        </Button>
      )}
      <p role="status" aria-live="polite" className={`text-footnote ${message?.tone === 'error' ? 'text-danger-fg' : 'text-accent-fg'}`}>
        {busy === 'on' ? 'Ligando…' : busy === 'off' ? 'Desligando…' : message?.text ?? ''}
      </p>
    </div>
  )
}
