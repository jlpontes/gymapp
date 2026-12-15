import { useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { num, parseNum } from '../lib/format'
import { IconCheck } from './icons'

type Variant = 'primary' | 'ghost' | 'danger' | 'amber'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-emerald-500 text-black active:bg-emerald-400',
  ghost: 'bg-neutral-800 text-white active:bg-neutral-700',
  danger: 'bg-red-600/90 text-white active:bg-red-500',
  amber: 'bg-amber-400 text-black active:bg-amber-300',
}

export function Button({
  variant = 'ghost',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-xl px-4 font-semibold transition-colors disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
    />
  )
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl bg-neutral-900 p-4 ring-1 ring-white/5 ${className}`}>{children}</section>
}

export function Badge({ children, tone = 'green' }: { children: ReactNode; tone?: 'green' | 'amber' | 'gray' }) {
  const t = {
    green: 'bg-emerald-500/15 text-emerald-300 ring-emerald-500/40',
    amber: 'bg-amber-400/15 text-amber-300 ring-amber-400/40',
    gray: 'bg-white/5 text-neutral-300 ring-white/10',
  }[tone]
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ring-1 ${t}`}>{children}</span>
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
      value={text}
      placeholder={placeholder}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        const t = e.target.value.replace(/[^\d.,]/g, '')
        setText(t)
        onChange(parseNum(t))
      }}
      className={`h-12 shrink-0 rounded-xl bg-black text-center text-lg font-semibold text-white ring-1 ring-white/20 placeholder:text-neutral-600 outline-none focus:ring-2 focus:ring-emerald-500 ${className}`}
    />
  )
}

export function CheckButton({ done, onClick, label }: { done: boolean; onClick: () => void; label?: string }) {
  return (
    <button
      aria-label={label ?? (done ? 'Desmarcar série' : 'Concluir série')}
      onClick={onClick}
      className={`grid h-12 w-12 shrink-0 place-items-center rounded-xl text-2xl font-black transition-colors ${
        done ? 'bg-emerald-500 text-black' : 'bg-neutral-800 text-neutral-500 active:bg-neutral-700'
      }`}
    >
      <IconCheck size={22} />
    </button>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/70" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="mt-auto max-h-[92dvh] overflow-y-auto rounded-t-3xl bg-neutral-950 p-5 pb-[calc(env(safe-area-inset-bottom)+20px)] ring-1 ring-white/10"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold">{title}</h2>
          <button onClick={onClose} className="h-11 w-11 rounded-full bg-neutral-800 text-xl" aria-label="Fechar">
            ×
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
      <span className="mb-1 block text-sm font-medium text-neutral-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-neutral-500">{hint}</span>}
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
          className={`h-11 flex-1 rounded-xl text-sm font-bold ${
            value === o.value ? 'bg-amber-400 text-black' : 'bg-neutral-800 text-neutral-300'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
