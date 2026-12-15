import { useRegisterSW } from 'virtual:pwa-register/react'

/** Registra o service worker. A atualização só é aplicada quando você tocar (fora do treino). */
export function useAppUpdate() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (reg) setInterval(() => void reg.update(), 60 * 60 * 1000)
    },
  })
  return needRefresh ? () => void updateServiceWorker(true) : null
}
