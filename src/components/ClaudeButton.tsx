import { useState } from 'react'
import { useStore } from '../store'
import { clipboardProvider, coachContext } from '../lib/coach'
import type { Session } from '../types'
import { Button } from './ui'
import { CoachButton } from './CoachButton'

/** "Analisar com Claude" (copia o texto) e, logo abaixo, "Analisar com o Coach" se ele estiver configurado. */
export function ClaudeButton({ focus, className = '' }: { focus?: Session; className?: string }) {
  const { state } = useStore()
  const [copied, setCopied] = useState(false)
  return (
    <div className={`space-y-2 ${className}`}>
      <Button
        variant="amber"
        className="w-full"
        onClick={async () => {
          await clipboardProvider.analyze(coachContext(state, focus, Date.now()))
          setCopied(true)
        }}
      >
        ✳ Analisar com Claude
      </Button>
      {copied && (
        <p className="text-center text-footnote text-muted">
          Copiado! Abra o{' '}
          <a href="https://claude.ai/new" target="_blank" rel="noreferrer" className="font-semibold text-warning-fg underline">
            Claude
          </a>{' '}
          e cole na conversa.
        </p>
      )}
      <CoachButton focus={focus} />
    </div>
  )
}
