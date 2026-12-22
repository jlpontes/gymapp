import { useId, useState, type ButtonHTMLAttributes, type ComponentType, type ReactNode } from 'react'
import { num, parseNum } from '../lib/format'
import { usePopWhenDone } from '../lib/motion'
import { IconCheck, IconClose } from './icons'
import { CHOSEN, UNCHOSEN } from './tones'

/*
 * Peças comuns do visual. Cores, raios e tamanhos vêm dos tokens de src/index.css
 * (bg-surface, text-muted, accent, rounded-card...). Mude lá para mudar em todas as telas.
 * Linguagem "Chapa, Fio e Disco" (identidade 0.5): superfícies foscas separadas por luz, um fio que mostra
 * progresso e o disco como sinal de "feito". Uma cor, um significado (ver o topo de src/index.css).
 */

/** primary: ação principal (lima cheia). ghost: chapa neutra. quiet: só texto. danger: só para apagar. */
type Variant = 'primary' | 'ghost' | 'quiet' | 'danger'

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent font-bold text-on-accent active:bg-accent-press',
  ghost: 'bg-surface-2 font-semibold text-fg active:bg-surface-3',
  quiet: 'font-semibold text-soft active:bg-fg/5',
  danger: 'bg-danger font-bold text-on-danger active:bg-danger-press',
}

export function Button({
  variant = 'ghost',
  className = '',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`min-h-12 rounded-control px-4 transition-[background-color,color,transform] duration-[90ms] active:scale-[0.97] disabled:opacity-40 ${VARIANTS[variant]} ${className}`}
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
  gray: 'bg-fg/5 text-soft ring-line-strong',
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
  quiet = false,
}: {
  value: number | null
  onChange: (v: number | null) => void
  placeholder?: string
  className?: string
  decimal?: boolean
  label?: string
  id?: string
  /** Série já feita: o número continua editável, mas sai da chapa escura e fica em `soft` (sem "buraco preto"). */
  quiet?: boolean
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
      className={`h-12 min-w-0 shrink-0 rounded-control text-center font-display text-lg font-extrabold ring-1 ring-fg/20 placeholder:text-faint outline-none transition-colors focus:bg-field focus:text-fg focus:ring-2 focus:ring-accent ${quiet ? 'bg-transparent text-soft' : 'bg-field text-fg'} ${className}`}
    />
  )
}

/**
 * O disco de concluir: anel quando falta (anel lima na série atual), disco cheio de lima com ✓ quando feito.
 * Ao concluir, só o desenho do disco enche a partir do centro (src/lib/motion.ts); o botão não muda de tamanho.
 */
export function CheckButton({ done, onClick, label, current = false }: { done: boolean; onClick: () => void; label?: string; current?: boolean }) {
  const disc = usePopWhenDone<HTMLSpanElement>(done)
  return (
    <button
      aria-label={label ?? (done ? 'Desmarcar série' : 'Concluir série')}
      onClick={onClick}
      className={`relative grid h-12 w-12 shrink-0 place-items-center rounded-full text-2xl font-black transition-colors ${
        done
          ? 'text-on-accent'
          : current
            ? 'bg-surface-2 text-accent-fg ring-2 ring-inset ring-accent active:bg-surface-3'
            : 'bg-surface-2 text-subtle ring-1 ring-inset ring-fg/25 active:bg-surface-3'
      }`}
    >
      {done && <span ref={disc} aria-hidden className="absolute inset-0 rounded-full bg-accent" />}
      <IconCheck size={22} className="relative" />
    </button>
  )
}

/**
 * Folha que sobe de baixo. Respeita a Ilha Dinâmica (topo) e a barra de início (embaixo).
 * Fecha tocando fora, no × ou com Esc (teclado externo).
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in flex-col bg-field/75 pt-[calc(env(safe-area-inset-top)+12px)]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="mx-auto mt-auto max-h-full w-full max-w-lg animate-sheet-in overflow-y-auto overscroll-contain rounded-t-sheet bg-sheet p-5 pt-2 pb-[calc(env(safe-area-inset-bottom)+20px)] ring-1 ring-line-strong"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
      >
        {/* alça (só visual): diz que é uma folha que sobe de baixo */}
        <div aria-hidden className="mx-auto mb-3 h-[5px] w-9 rounded-full bg-fg/25" />
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="min-w-0 font-display text-title-3 font-extrabold">{title}</h2>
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
  size = 'md',
  label,
}: {
  /** `hint`: descrição lida pelo VoiceOver depois do nome (o nome continua sendo o texto visível) */
  options: { value: T; label: string; hint?: string }[]
  value: T | null
  onChange: (v: T) => void
  /** Mantido por compatibilidade: todos os segmentos têm 44 pt de altura. */
  compact?: boolean
  /** md = 44 pt; lg = 56 pt (o toque principal do momento) */
  size?: 'md' | 'lg'
  /** Nome do grupo para o VoiceOver */
  label?: string
}) {
  const uid = useId()
  return (
    <div className="flex gap-1.5" {...(label ? { role: 'group', 'aria-label': label } : {})}>
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          aria-pressed={value === o.value}
          aria-describedby={o.hint ? `${uid}-${i}` : undefined}
          onClick={() => onChange(o.value)}
          className={`${size === 'lg' ? 'h-14 text-body' : 'h-11 text-control'} min-w-0 flex-1 truncate rounded-control px-1 transition-colors ${
            value === o.value ? CHOSEN : `${UNCHOSEN} font-semibold`
          }`}
        >
          {o.label}
          {o.hint && <span id={`${uid}-${i}`} hidden>{o.hint}</span>}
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
        <span className="mb-1 grid h-14 w-14 place-items-center rounded-full bg-surface-2 text-accent-fg" aria-hidden>
          <Icon size={24} />
        </span>
      )}
      <p className="text-headline font-semibold">{title}</p>
      {children && <div className="max-w-sm text-footnote text-muted">{children}</div>}
      {action && <div className="mt-2 w-full">{action}</div>}
    </div>
  )
}

/**
 * Interruptor (liga/desliga) numa linha de 48 pt: o toque vale na linha inteira.
 * Ligado = lima; desligado = trilho cinza claro (≥ 3:1 sobre o cartão). O estado vai para o VoiceOver por role="switch".
 */
export function Switch({
  on,
  onChange,
  children,
  className = '',
}: {
  on: boolean
  onChange: (v: boolean) => void
  children: ReactNode
  className?: string
}) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={`flex min-h-12 w-full items-center justify-between gap-3 text-left ${className}`}>
      <span className="min-w-0">{children}</span>
      <span aria-hidden className={`relative h-[31px] w-[51px] shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-toggle-off'}`}>
        <span className={`absolute left-0 top-0.5 h-[27px] w-[27px] rounded-full transition-transform ${on ? 'translate-x-[22px] bg-on-accent' : 'translate-x-0.5 bg-fg'}`} />
      </span>
    </button>
  )
}

/**
 * O fio: uma linha de 3 pt que mostra progresso dentro de algo (série, passos, meta). `value` de 0 a 1.
 * Anima só por transform (scaleX), que o iPhone faz sem recalcular a tela.
 */
export function Fio({ value, className = '' }: { value: number; className?: string }) {
  const v = Math.max(0, Math.min(1, value))
  // Animação 2 da identidade (D5): o fio avança deslizando (240 ms). Some com Reduzir movimento (index.css).
  return (
    <span aria-hidden className={`block h-[3px] overflow-hidden rounded-full bg-fg/10 ${className}`}>
      <span className="block h-full origin-left rounded-full bg-accent transition-transform duration-[240ms] ease-out-soft" style={{ transform: `scaleX(${v})` }} />
    </span>
  )
}
