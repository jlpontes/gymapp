import { useState } from 'react'
import { useStore } from '../store'
import { clipboardProvider, coachContext } from '../lib/coach'
import type { Session } from '../types'
import { Button } from './ui'
import { CoachButton, type CoachButtonProps } from './CoachButton'

/**
 * "Analisar com Claude" (copia o texto) e, logo abaixo, "Analisar com o Coach" se ele estiver configurado.
 * Os dois usam o MESMO texto, montado no toque. `copy={false}` quando a tela já tem o seu botão de copiar.
 */
export function AnalysisButtons({ className = '', copy = true, ...coach }: CoachButtonProps & { className?: string; copy?: boolean }) {
  const [copied, setCopied] = useState<boolean | 'empty'>(false)
  return (
    <div className={`space-y-2 ${className}`}>
      {copy && (
        <Button
          variant="ghost"
          className="w-full"
          onClick={async () => {
            const text = coach.build(Date.now())
            if (!text) return setCopied('empty')
            await clipboardProvider.analyze(text)
            setCopied(true)
          }}
        >
          ✳ Analisar com Claude
        </Button>
      )}
      {copied === true && (
        <p className="text-center text-footnote text-muted">
          Copiado! Abra o{' '}
          <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="font-semibold text-fg underline">
            Claude
          </a>{' '}
          e cole na conversa.
        </p>
      )}
      {copied === 'empty' && <p className="text-center text-footnote text-muted">Ainda não há dados suficientes para esta análise.</p>}
      <CoachButton {...coach} />
    </div>
  )
}

/** Análise de treino (resumo do treino e Histórico): o texto de sempre, sem `tipo`. */
export function ClaudeButton({ focus, className = '' }: { focus?: Session; className?: string }) {
  const { state } = useStore()
  return <AnalysisButtons className={className} build={(now) => coachContext(state, focus, now)} saveKey={focus ? `treino:${focus.id}` : 'treino'} />
}
