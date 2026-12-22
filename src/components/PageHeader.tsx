import type { ReactNode } from 'react'
import { useNav } from '../nav'
import { IconBack, IconSettings } from './icons'

/** Título de página com ações à direita (Ajustes por padrão). Fica abaixo da Ilha Dinâmica. */
export function PageHeader({ title, back, right, settings = false }: { title: ReactNode; back?: () => void; right?: ReactNode; settings?: boolean }) {
  const nav = useNav()
  return (
    <div className="flex items-center gap-2 pt-[calc(env(safe-area-inset-top)+16px)]">
      {back && (
        <button onClick={back} className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-accent-fg active:bg-fg/5" aria-label="Voltar">
          <IconBack size={24} />
        </button>
      )}
      <h1 className="min-w-0 flex-1 truncate text-title font-extrabold">{title}</h1>
      {right}
      {settings && (
        <button onClick={() => nav.go('settings')} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-surface-2 text-soft active:bg-surface-3" aria-label="Ajustes">
          <IconSettings size={22} />
        </button>
      )}
    </div>
  )
}
