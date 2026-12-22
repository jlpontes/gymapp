import type { SVGProps } from 'react'

type P = SVGProps<SVGSVGElement> & { size?: number }

const base = ({ size = 20, ...p }: P) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
})

export const IconNote = (p: P) => (
  <svg {...base(p)}><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
)
export const IconClock = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
)
export const IconCheck = (p: P) => (
  <svg {...base({ strokeWidth: 3, ...p })}><path d="m5 12 5 5 9-10" /></svg>
)
export const IconPlay = (p: P) => (
  <svg {...base(p)}><path d="M7 5v14l11-7Z" fill="currentColor" /></svg>
)
export const IconWatch = (p: P) => (
  <svg {...base(p)}><rect x="6" y="6" width="12" height="12" rx="3" /><path d="M9 6 10 2h4l1 4M9 18l1 4h4l1-4M12 10v2l1.5 1" /></svg>
)
export const IconChevron = (p: P) => (
  <svg {...base(p)}><path d="m9 6 6 6-6 6" /></svg>
)
export const IconDumbbell = (p: P) => (
  <svg {...base(p)}><path d="M6 7v10M18 7v10M3 9.5v5M21 9.5v5M6 12h12" /></svg>
)
export const IconCalendar = (p: P) => (
  <svg {...base(p)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg>
)
export const IconChart = (p: P) => (
  <svg {...base(p)}><path d="M3 3v18h18" /><path d="m7 15 4-4 3 3 6-7" /></svg>
)
export const IconList = (p: P) => (
  <svg {...base(p)}><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01" /></svg>
)
export const IconSettings = (p: P) => (
  <svg {...base(p)}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
)
export const IconWeight = (p: P) => (
  <svg {...base(p)}><path d="M6 8h12l2 12H4Z" /><circle cx="12" cy="5" r="2" /></svg>
)
export const IconBack = (p: P) => (
  <svg {...base(p)}><path d="m15 6-6 6 6 6" /></svg>
)
export const IconSwap = (p: P) => (
  <svg {...base(p)}><path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" /></svg>
)
export const IconPlus = (p: P) => (
  <svg {...base(p)}><path d="M12 5v14M5 12h14" /></svg>
)
export const IconMinus = (p: P) => (
  <svg {...base(p)}><path d="M5 12h14" /></svg>
)
export const IconHome = (p: P) => (
  <svg {...base(p)}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /></svg>
)
export const IconCamera = (p: P) => (
  <svg {...base(p)}><path d="M4 8h3l2-3h6l2 3h3v11H4Z" /><circle cx="12" cy="13" r="3.5" /></svg>
)

export const IconGrip = (p: P) => (
  <svg {...base(p)}><path d="M4 8h16" /><path d="M4 12h16" /><path d="M4 16h16" /></svg>
)
export const IconClose = (p: P) => (
  <svg {...base(p)}><path d="M6 6l12 12M18 6 6 18" /></svg>
)
export const IconTrash = (p: P) => (
  <svg {...base(p)}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg>
)
export const IconRuler = (p: P) => (
  <svg {...base(p)}><rect x="2" y="8" width="20" height="8" rx="2" /><path d="M6 8v3M10 8v4M14 8v3M18 8v4" /></svg>
)
export const IconLayers = (p: P) => (
  <svg {...base(p)}><path d="m12 3 9 5-9 5-9-5Z" /><path d="m3 13 9 5 9-5" /></svg>
)
export const IconText = (p: P) => (
  <svg {...base(p)}><path d="M3 19 8 6l5 13M4.8 15h6.4" /><path d="M14 19l3.5-8 3.5 8M15 17h5" /></svg>
)
export const IconInfo = (p: P) => (
  <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M12 11v5M12 8h.01" /></svg>
)

/**
 * Símbolo do GymApp (uma cor, currentColor): a anilha em três tempos, a semana de 3 treinos.
 * O terço de cima pode ter outra cor (`top`), como no ícone da Tela de Início. Decorativo: aria-hidden.
 */
export const IconAnilha = ({ size = 24, top, ...p }: P & { top?: string }) => (
  <svg width={size} height={size} viewBox="190 190 644 644" fill="currentColor" aria-hidden {...p}>
    <path d="M256.4 322.8 A318 318 0 0 1 767.6 322.8 L669.6 395.4 A196 196 0 0 0 354.4 395.4 Z" fill={top ?? 'currentColor'} />
    <path d="M803.6 385.2 A318 318 0 0 1 548.0 828.0 L534.2 706.7 A196 196 0 0 0 691.7 433.8 Z" />
    <path d="M476.0 828.0 A318 318 0 0 1 220.4 385.2 L332.3 433.8 A196 196 0 0 0 489.8 706.7 Z" />
    <circle cx="512" cy="512" r="84" />
  </svg>
)
