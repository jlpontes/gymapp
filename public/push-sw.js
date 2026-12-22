/*
 * Aviso de fim do descanso (docs/IOS.md, "Aviso com o app fechado"). Carregado pelo service worker
 * gerado pelo vite-plugin-pwa (workbox.importScripts em vite.config.ts).
 *
 * No iPhone com iOS 18.4+ o aviso chega no formato Declarative Web Push e aparece SEM passar por aqui.
 * Este código é a reserva para iOS 16.4–18.3 e navegadores de computador: mostra SEMPRE uma notificação
 * (um push sem notificação faz o iPhone cancelar a inscrição) e, no toque, abre o GymApp.
 */
const AVISO_PADRAO = { title: 'Descanso acabou', tag: 'gymapp-timer' }

/** Título e opções a partir da mensagem (`{ web_push: 8030, notification: { title, navigate, tag, … } }`). */
function avisoDaMensagem(texto) {
  let n = null
  try {
    n = JSON.parse(texto || 'null')?.notification ?? null
  } catch {
    n = null
  }
  const title = typeof n?.title === 'string' && n.title ? n.title : AVISO_PADRAO.title
  const options = {
    tag: typeof n?.tag === 'string' ? n.tag : AVISO_PADRAO.tag,
    lang: 'pt-BR',
    dir: 'ltr',
    silent: false,
    data: { navigate: typeof n?.navigate === 'string' ? n.navigate : null },
  }
  return { title, options }
}

self.addEventListener('push', (event) => {
  let texto = null
  try {
    texto = event.data ? event.data.text() : null
  } catch {
    texto = null
  }
  const { title, options } = avisoDaMensagem(texto)
  event.waitUntil(self.registration.showNotification(title, options))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const escopo = self.registration.scope
  const pedido = event.notification.data?.navigate
  // Só abre endereços do próprio app
  const destino = typeof pedido === 'string' && pedido.startsWith(escopo) ? pedido : escopo
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((janelas) => {
      const aberta = janelas.find((j) => j.url.startsWith(escopo))
      return aberta ? aberta.focus() : self.clients.openWindow(destino)
    }),
  )
})
