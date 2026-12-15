import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Sheet } from './ui'

/** Texto de uma explicação: o que é, como é calculado e de qual período. */
export interface ExplainText {
  /** O que o número significa */
  what: ReactNode
  /** Como é calculado */
  how?: ReactNode
  /** Período / dados usados */
  period?: ReactNode
  /** Observação extra (ex: afastamento no período) */
  note?: ReactNode
}

/**
 * Número ou rótulo com explicação a um toque: abre uma folha curta dizendo o que é,
 * como é calculado e de qual período. O alvo de toque tem pelo menos 44 pt e o nome
 * para o VoiceOver é o próprio texto visível.
 */
export function Explain({
  title,
  text,
  children,
  className = '',
  icon = true,
  heading = false,
}: {
  /** Título da folha */
  title: string
  text: ExplainText
  /** Conteúdo visível do botão (o número, o rótulo) */
  children: ReactNode
  className?: string
  /** Mostra o "i" depois do conteúdo */
  icon?: boolean
  /** É o título de um cartão: fica dentro de um <h2> (navegação por títulos no VoiceOver) */
  heading?: boolean
}) {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  const button = (
    <button
      ref={trigger}
      type="button"
      aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className={`min-h-11 text-left active:opacity-70 ${className}`}
    >
      {children}
      {icon && <InfoDot />}
    </button>
  )
  return (
    <>
      {heading ? <h2>{button}</h2> : button}
      {open && createPortal(<ExplainSheet title={title} text={text} onClose={close} />, document.body)}
    </>
  )
}

/** Pequeno "i" ao lado do rótulo: sinal visual de que dá para tocar. */
export function InfoDot() {
  return (
    <span
      aria-hidden="true"
      className="ml-1.5 inline-grid h-4 w-4 shrink-0 translate-y-[-1px] place-items-center rounded-full bg-white/10 align-middle text-[10px] font-bold italic text-neutral-300"
    >
      i
    </span>
  )
}

function ExplainSheet({ title, text, onClose }: { title: string; text: ExplainText; onClose: () => void }) {
  const body = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    // leva o foco (e o VoiceOver) para dentro da folha
    body.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])
  return (
    <Sheet title={title} onClose={onClose}>
      <div ref={body} tabIndex={-1} className="space-y-3 text-[15px] leading-relaxed text-neutral-200 outline-none">
        <div>{text.what}</div>
        {text.how && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">Como é calculado</h3>
            <div className="mt-0.5">{text.how}</div>
          </div>
        )}
        {text.period && (
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-500">Período</h3>
            <div className="mt-0.5">{text.period}</div>
          </div>
        )}
        {text.note && <div className="rounded-xl bg-white/5 p-3 text-sm text-neutral-300">{text.note}</div>}
      </div>
    </Sheet>
  )
}
