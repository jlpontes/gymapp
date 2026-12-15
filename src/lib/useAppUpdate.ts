import { useRegisterSW } from 'virtual:pwa-register/react'

const MIN = 60_000

/**
 * Registra o service worker. A atualização só é aplicada quando você tocar em Atualizar,
 * e o aviso só aparece fora do treino (UpdateBanner, no Hoje). Testado em e2e/pwa.e2e.ts.
 *
 * Procura versão nova a cada hora com o app aberto e ao voltar para o app (no iPhone o app
 * quase nunca fica uma hora aberto; ele volta do segundo plano). Sem internet, não procura.
 */
export function useAppUpdate() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return
      let last = Date.now()
      const check = () => {
        if (!navigator.onLine || reg.installing) return
        last = Date.now()
        reg.update().catch(() => { /* sem rede ou servidor fora: tenta na próxima */ })
      }
      setInterval(check, 60 * MIN)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && Date.now() - last > 15 * MIN) check()
      })
    },
  })
  return needRefresh ? () => void updateServiceWorker(true) : null
}
