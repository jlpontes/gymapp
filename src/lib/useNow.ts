import { useEffect, useState } from 'react'

/**
 * Horário atual que se atualiza sozinho (padrão: a cada minuto).
 * Use no lugar de Date.now() durante o render: mantém a tela estável e
 * corrige "hoje"/"esta semana" quando o app fica aberto de um dia para o outro.
 */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const id = setInterval(tick, intervalMs)
    // ao voltar para o app (iPhone tira o app da memória ativa), atualiza na hora
    const onVis = () => document.visibilityState === 'visible' && tick()
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [intervalMs])
  return now
}
