import { useEffect, useRef, useState, type ReactNode } from 'react'
import { dropIndex, shiftFor } from '../lib/reorder'
import { IconGrip } from './icons'

interface Drag {
  from: number
  to: number
  dy: number
  /** Altura do item arrastado + espaço entre itens */
  size: number
}

/**
 * Lista que se reordena arrastando pela alça (≥ 44 pt). Para o VoiceOver, que não arrasta,
 * cada item tem também botões "Mover para cima/baixo" (invisíveis na tela).
 */
export function SortableList<T>({
  items,
  getKey,
  label,
  onMove,
  children,
  className = 'space-y-3',
}: {
  items: T[]
  getKey: (item: T) => string
  label: (item: T) => string
  onMove: (from: number, to: number) => void
  children: (item: T, index: number, handle: ReactNode) => ReactNode
  className?: string
}) {
  const refs = useRef<(HTMLDivElement | null)[]>([])
  const [drag, setDrag] = useState<Drag | null>(null)
  const g = useRef<{ startY: number; startScroll: number; lastY: number; mids: number[]; raf: number; drag: Drag | null }>(null)

  const update = () => {
    const s = g.current
    if (!s?.drag) return
    const dy = s.lastY - s.startY + (window.scrollY - s.startScroll)
    const to = dropIndex(s.mids, s.drag.from, s.mids[s.drag.from] + dy)
    s.drag = { ...s.drag, to, dy }
    setDrag(s.drag)
  }

  // Rola a página sozinho quando o dedo chega perto da borda
  const autoScroll = () => {
    const s = g.current
    if (!s?.drag) return
    const edge = 90
    const v = s.lastY < edge ? -(edge - s.lastY) / 6 : s.lastY > innerHeight - edge ? (s.lastY - (innerHeight - edge)) / 6 : 0
    if (v) {
      window.scrollBy(0, v)
      update()
    }
    s.raf = requestAnimationFrame(autoScroll)
  }

  useEffect(() => () => cancelAnimationFrame(g.current?.raf ?? 0), [])

  const start = (i: number, e: React.PointerEvent) => {
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    const rects = refs.current.slice(0, items.length).map((el) => el!.getBoundingClientRect())
    const gap = rects.length > 1 ? rects[1].top - rects[0].bottom : 0
    const first: Drag = { from: i, to: i, dy: 0, size: rects[i].height + gap }
    g.current = {
      startY: e.clientY,
      startScroll: window.scrollY,
      lastY: e.clientY,
      mids: rects.map((r) => r.top + window.scrollY + r.height / 2),
      raf: 0,
      drag: first,
    }
    setDrag(first)
    g.current.raf = requestAnimationFrame(autoScroll)
  }
  const move = (e: React.PointerEvent) => {
    if (!g.current?.drag) return
    g.current.lastY = e.clientY
    update()
  }
  const end = () => {
    const s = g.current
    if (!s?.drag) return
    cancelAnimationFrame(s.raf)
    const { from, to } = s.drag
    s.drag = null
    setDrag(null)
    if (from !== to) onMove(from, to)
  }

  return (
    <div className={className}>
      {items.map((item, i) => {
        const name = label(item)
        const dragging = drag?.from === i
        const offset = drag ? (dragging ? drag.dy : shiftFor(i, drag.from, drag.to, drag.size)) : 0
        const handle = (
          <span className="flex shrink-0 items-center">
            <span
              aria-hidden
              data-drag-handle
              onPointerDown={(e) => start(i, e)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className="grid h-12 w-12 cursor-grab touch-none select-none place-items-center rounded-xl text-neutral-400 active:bg-white/10"
            >
              <IconGrip size={20} />
            </span>
            <button className="sr-only" disabled={i === 0} onClick={() => onMove(i, i - 1)}>Mover {name} para cima</button>
            <button className="sr-only" disabled={i === items.length - 1} onClick={() => onMove(i, i + 1)}>Mover {name} para baixo</button>
          </span>
        )
        return (
          <div
            key={getKey(item)}
            ref={(el) => { refs.current[i] = el }}
            data-dragging={dragging || undefined}
            style={{ transform: offset ? `translateY(${offset}px)` : undefined }}
            className={`relative ${dragging ? 'z-20 scale-[1.02] rounded-2xl shadow-2xl shadow-black ring-2 ring-emerald-500' : drag ? 'transition-transform duration-150' : ''}`}
          >
            {children(item, i, handle)}
          </div>
        )
      })}
    </div>
  )
}
