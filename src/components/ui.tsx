import { useState, type ButtonHTMLAttributes, type ComponentType, type ReactNode } from 'react'
import { num, parseNum } from '../lib/format'
import { IconCheck, IconClose } from './icons'

/*
 * Peças comuns do visual. Cores, raios e tamanhos vêm dos tokens de src/index.css
 * (bg-surface, text-muted, accent, rounded-card...). Mude lá para mudar em todas as telas.
 */

type Variant = 'primary' | 'ghost' | 'danger' | 'amber'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-on-accent active:bg-accent-press',
  ghost: 'bg-surface-2 text-fg active:bg-surface-3',
  danger: 'bg-danger text-white active:bg-danger-press',
  amber: 'bg-warning text-on-accent active:bg-warning-press',
}

export function Button({
  variant = 'ghost',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-control px-4 font-semibold transition-colors disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    />
  )
}

type Tone = 'default' | 'accent' | 'warning' | 'danger' | 'info'

const CARD_RING: Record<Tone, string> = {
  default: 'ring-line',
  accent: 'ring-accent/40',
  warning: 'ring-warning/35',
  danger: 'ring-danger/50',
  info: 'ring-info/40',
}

/**
 * Cartão. `tone` muda a cor da borda. Uma classe `ring-*` em `className` também vale
 * (antes ela perdia para a borda padrão, conforme a ordem do CSS).
 */
export function Card({ children, className = '', tone = 'default' }: { children: ReactNode; className?: string; tone?: Tone }) {
  const ring = /(^|\s)ring-(?!\d|inset)/.test(className) ? '' : CARD_RING[tone]
  return <section className={`rounded-card bg-surface p-4 ring-1 ${ring} ${className}`}>{children}</section>
}

const BADGE: Record<'green' | 'amber' | 'gray' | 'red' | 'blue', string> = {
  green: 'bg-accent/15 text-accent-fg ring-accent/40',
  amber: 'bg-warning/15 text-warning-fg ring-warning/40',
  gray: 'bg-white/5 text-neutral-300 ring-white/10',
  red: 'bg-danger/15 text-danger-fg ring-danger/40',
  blue: 'bg-info/15 text-info-fg ring-info/40',
}

export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'gray' | 'red' | 'blue' }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-caption font-bold ring-1 ${BADGE[tone]}`}>{children}</span>
}

export function NumField({
  value,
  onChange,
  placeholder,
  className = '',
  decimal = true,
  label,
  id,
}: {
  value: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  className?: string
  decimal?: boolean
  label?: string
  id?: string
}) {
  // O texto digitado ("7," enquanto digita 7,5) fica aqui; se o valor mudar por fora
  // (botões −/+, série 1 propagando a carga), o texto acompanha. Ajuste durante o render,
  // sem efeito: https://react.dev/learn/you-might-not-need-an-effect
  const [text, setText] = useState(value == null ? '' : num(value))
  const [seen, setSeen] = useState(value)
  if (seen !== value) {
    setSeen(value)
    if (parseNum(text) !== value) setText(value == null ? '' : num(value))
  }
  return (
    <input
      id={id}
      aria-label={label}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      enterKeyHint="done"
      autoComplete="off"
      value={text}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, '')
        setText(t)
        onChange(parseNum(t))
      }}
      className={`h-12 min-w-0 shrink-0 rounded-control bg-field text-center text-lg font-semibold tabular-nums text-fg ring-1 ring-white/20 placeholder:text-faint outline-none focus:ring-2 focus:ring-accent ${className}`}
    />
  )
}

export function CheckButton({ done, onClick, label }: { done: boolean; onClick: () => void; label?: string }) {
  return (
    <button
      aria-label={label ?? (done ? 'Desmarcar série' : 'Concluir série')}
      onClick={onClick}
      className={`grid h-12 w-12 shrink-0 place-items-center rounded-control text-2xl font-black transition-colors ${
        done ? 'bg-accent text-on-accent' : 'bg-surface-2 text-subtle active:bg-surface-3'
      }`}
    >
      <IconCheck size={22} />
    </button>
  )
}

/**
 * Folha que sobe de baixo. Respeita a Ilha Dinâmica (topo) e a barra de início (embaixo).
 * Fecha tocando fora, no × ou com Esc (teclado externo).
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in flex-col bg-black/70 pt-[calc(env(safe-area-inset-top)+12px)]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="mx-auto mt-auto max-h-full w-full max-w-lg animate-sheet-in overflow-y-auto overscroll-contain rounded-t-sheet bg-sheet p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] ring-1 ring-line-strong"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 text-title-3 font-bold">{title}</h2>
          <button onClick={onClose} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-muted active:bg-surface-3" aria-label="Fechar">
            <IconClose size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-footnote font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-caption text-subtle">{hint}</span>}
    </label>
  )
}

export function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[]
  value: T | null
  onChange: (v: T) => void
  /** Mantido por compatibilidade: todos os segmentos têm 44 pt de altura. */
  compact?: boolean
}) {
  return (
    <div className="flex gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-11 min-w-0 flex-1 truncate rounded-control px-1 text-control font-bold transition-colors ${
            value === o.value ? 'bg-warning text-on-accent' : 'bg-surface-2 text-neutral-300 active:bg-surface-3'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Título pequeno de seção (MAIÚSCULAS), com ação opcional à direita. */
export function SectionTitle({ children, action, tone = 'muted' }: { children: ReactNode; action?: ReactNode; tone?: 'muted' | 'accent' }) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2 px-1">
      <h2 className={`text-caption font-bold uppercase tracking-wider ${tone === 'accent' ? 'text-accent-fg' : 'text-subtle'}`}>{children}</h2>
      {action}
    </div>
  )
}

/** Lista agrupada (estilo Ajustes do iPhone): linhas separadas por um fio, num cartão só. */
export function ListGroup({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`divide-y divide-line overflow-hidden rounded-card bg-surface ring-1 ring-line ${className}`}>{children}</div>
}

/**
 * Estado vazio que ensina: o que vai aparecer aqui e o que fazer agora.
 * Ex: <EmptyState icon={IconCalendar} title="Nenhum treino ainda" action={<Button>Começar</Button>}>…</EmptyState>
 */
export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className = '',
}: {
  icon?: ComponentType<{ size?: number; className?: string }>
  title: string
  children?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={`flex flex-col items-center gap-2 rounded-card border border-dashed border-line-strong px-5 py-6 text-center ${className}`}>
      {Icon && (
        <span className="mb-1 grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-accent-fg" aria-hidden>
          <Icon size={24} />
        </span>
      )}
      <p className="text-headline font-semibold">{title}</p>
      {children && <div className="max-w-sm text-footnote text-muted">{children}</div>}
      {action && <div className="mt-2 w-full">{action}</div>}
    </div>
  )
}
