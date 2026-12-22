import { describe, expect, it, vi } from 'vitest'
import CODE from '../../public/push-sw.js?raw'

/**
 * public/push-sw.js (reserva do aviso de fim do descanso, para quem não tem Declarative Web Push):
 * roda o arquivo num "service worker" falso e confere que todo push vira uma notificação.
 */
const SCOPE = 'https://jlpontes.github.io/gymapp/'

function worker(windows: { url: string; focus: () => Promise<unknown> }[] = []) {
  const listeners: Record<string, (e: unknown) => void> = {}
  const shown: { title: string; options: NotificationOptions & { data?: { navigate: string | null } } }[] = []
  const openWindow = vi.fn(async () => null)
  const self = {
    addEventListener: (type: string, fn: (e: unknown) => void) => (listeners[type] = fn),
    registration: { scope: SCOPE, showNotification: async (title: string, options: never) => void shown.push({ title, options }) },
    clients: { matchAll: async () => windows, openWindow },
  }
  new Function('self', CODE)(self)
  const waits: Promise<unknown>[] = []
  const fire = async (type: string, e: object) => {
    listeners[type]!({ ...e, waitUntil: (p: Promise<unknown>) => waits.push(p) })
    await Promise.all(waits)
  }
  return { fire, shown, openWindow }
}

const push = (text: string | null) => ({ data: text === null ? null : { text: () => text } })

describe('service worker: push vira notificação', () => {
  it('mensagem do Coach: "Descanso acabou", com a etiqueta e o endereço do app', async () => {
    const w = worker()
    const msg = { web_push: 8030, notification: { title: 'Descanso acabou', navigate: SCOPE, tag: 'gymapp-timer', lang: 'pt-BR', dir: 'ltr', silent: false } }
    await w.fire('push', push(JSON.stringify(msg)))
    expect(w.shown).toHaveLength(1)
    expect(w.shown[0]!.title).toBe('Descanso acabou')
    expect(w.shown[0]!.options).toMatchObject({ tag: 'gymapp-timer', silent: false, data: { navigate: SCOPE } })
  })

  it('mensagem vazia ou estranha: mostra o aviso padrão (nunca fica sem notificação)', async () => {
    for (const text of [null, '', 'não é json', '{"x":1}', '{"notification":{"title":7}}']) {
      const w = worker()
      await w.fire('push', push(text))
      expect(w.shown.map((s) => s.title)).toEqual(['Descanso acabou'])
    }
  })

  it('toque na notificação: foca o app aberto ou abre o app', async () => {
    const focus = vi.fn(async () => null)
    const open = worker([{ url: `${SCOPE}#hoje`, focus }])
    const close = vi.fn()
    await open.fire('notificationclick', { notification: { close, data: { navigate: SCOPE } } })
    expect(close).toHaveBeenCalled()
    expect(focus).toHaveBeenCalled()
    expect(open.openWindow).not.toHaveBeenCalled()

    const closed = worker()
    await closed.fire('notificationclick', { notification: { close, data: { navigate: 'https://outro.site/' } } })
    expect(closed.openWindow).toHaveBeenCalledWith(SCOPE) // endereço de fora do app nunca é aberto
  })
})
