import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { beep, finishAlarm, openShortcut } from '../lib/device'
import { clock } from '../lib/format'
import { afterSet } from '../lib/flow'
import { myoPauseInPlace } from '../lib/myo'
import { IconWatch } from './icons'

/** Timer fixo no rodapé. Usa horário de término, então sobrevive a recarregar o app. */
export function TimerBar({ focus = false }: { focus?: boolean }) {
  const { state, update, startTimer } = useStore()
  const { timer, settings } = state
  const [now, setNow] = useState(() => Date.now())
  const lastBeep = useRef<number | null>(null)
  const handled = useRef<number | null>(null)
  const [flash, setFlash] = useState(false)

  useEffect(() => {
    if (!timer) return
    const id = setInterval(() => setNow(Date.now()), 200)
    return () => clearInterval(id)
  }, [timer])

  const remaining = timer ? (timer.endAt - now) / 1000 : 0

  useEffect(() => {
    if (!timer) return
    const sec = Math.ceil(remaining)
    if (sec <= 3 && sec > 0 && lastBeep.current !== sec) {
      lastBeep.current = sec
      if (settings.sound) beep(660, 120)
    }
    if (remaining <= 0 && handled.current !== timer.endAt) {
      handled.current = timer.endAt
      if (settings.sound) finishAlarm()
      setFlash(true)
      setTimeout(() => setFlash(false), 1500)
      const pending = timer.pending
      update((d) => {
        d.timer = null
        if (pending && d.active) {
          const set = d.active.blocks[pending.b]?.exercises[pending.e]?.sets[pending.s]
          if (set) { set.done = true; set.doneAt = Date.now() }
        }
      })
      if (pending && state.active) {
        const block = state.active.blocks[pending.b]
        const next = block && afterSet(block, pending.e)
        if (next) startTimer(next.seconds, next.label, next.kind)
      }
    }
  }, [remaining, timer, settings.sound, update, startTimer, state.active])

  // Anunciado pelo VoiceOver só quando muda: início do timer e fim ("Tempo acabou").
  const spoken = timer ? `${timer.label}: ${clock(timer.total)}` : flash ? 'Tempo acabou. Bora!' : ''
  const live = <p className="sr-only" role="status" aria-live="polite">{spoken}</p>

  // Pausa do Myo-Reps: o relógio aparece no lugar do passo, dentro do cartão do exercício
  if (!timer || myoPauseInPlace(state)) {
    return flash ? (
      <>{live}<div aria-hidden className={`pointer-events-none fixed inset-x-3 ${focus ? 'bottom-[calc(env(safe-area-inset-bottom)+12px)]' : 'bottom-[calc(env(safe-area-inset-bottom)+76px)]'} z-40 rounded-2xl bg-emerald-500 py-4 text-center text-2xl font-black text-black`}>
        BORA!
      </div></>
    ) : live
  }

  const pct = Math.max(0, Math.min(1, remaining / timer.total))
  const color = timer.kind === 'rest' ? 'bg-amber-400' : timer.kind === 'micro' ? 'bg-emerald-500' : 'bg-sky-400'
  const text = timer.kind === 'rest' ? 'text-amber-300' : timer.kind === 'micro' ? 'text-emerald-300' : 'text-sky-300'
  const adjust = (delta: number) =>
    update((d) => {
      if (d.timer) {
        d.timer.endAt += delta * 1000
        d.timer.total = Math.max(1, d.timer.total + delta)
      }
    })
  // Micropausa (15 s): −15/+15 zeraria ou dobraria a pausa, então só "Pular"
  const micro = timer.kind === 'micro'
  const showShortcut = settings.shortcutEnabled && timer.kind === 'rest' && timer.total >= settings.shortcutMinRest

  return (
    <>
    {live}
    <div className={`fixed inset-x-2 ${focus ? 'bottom-[calc(env(safe-area-inset-bottom)+8px)]' : 'bottom-[calc(env(safe-area-inset-bottom)+68px)]'} z-40 overflow-hidden rounded-2xl bg-neutral-900 shadow-2xl ring-1 ring-white/10`}>
      <div className={`h-1.5 ${color} transition-[width] duration-200`} style={{ width: `${pct * 100}%` }} />
      <div className="flex items-center gap-2 p-3">
        <div className="min-w-0 flex-1">
          <div className={`text-xs font-bold uppercase tracking-wider ${text}`}>{timer.label}</div>
          <div role="timer" aria-label={`${clock(remaining)} restantes`} className={`text-5xl font-black tabular-nums leading-none ${text}`}>{clock(remaining)}</div>
        </div>
        {!micro && (
          <>
            <button onClick={() => adjust(-15)} aria-label="Menos 15 segundos" className="h-14 w-14 rounded-xl bg-neutral-800 font-bold active:bg-neutral-700">
              −15
            </button>
            <button onClick={() => adjust(15)} aria-label="Mais 15 segundos" className="h-14 w-14 rounded-xl bg-neutral-800 font-bold active:bg-neutral-700">
              +15
            </button>
          </>
        )}
        <button
          onClick={() => {
            handled.current = timer.endAt
            update((d) => {
              d.timer = null
              const p = timer.pending
              if (p && d.active) {
                const set = d.active.blocks[p.b]?.exercises[p.e]?.sets[p.s]
                if (set) { set.done = true; set.doneAt = Date.now() }
              }
            })
          }}
          className={`h-14 rounded-xl bg-neutral-700 font-bold active:bg-neutral-800 ${micro ? 'px-6' : 'px-3'}`}
        >
          Pular
        </button>
      </div>
      {showShortcut && (
        <button
          onClick={() => openShortcut(settings.shortcutName, Math.ceil(remaining))}
          className="flex w-full items-center justify-center gap-2 border-t border-white/5 py-2.5 text-sm font-semibold text-amber-300 active:bg-white/5"
        >
          <IconWatch size={16} /> Timer no relógio (Atalhos)
        </button>
      )}
    </div>
    </>
  )
}
