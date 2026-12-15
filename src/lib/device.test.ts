import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { clampTextScale, keepScreenOn, screenOnState, textScaleFor } from './device'

describe('tamanho do texto (Dynamic Type)', () => {
  it('segue o iPhone: 17 px é o padrão (100%)', () => {
    expect(textScaleFor('auto', 17)).toBe(1)
    expect(textScaleFor('auto', 19)).toBe(1.12) // Extra grande
    expect(textScaleFor('auto', 21)).toBe(1.24)
  })

  it('limita entre 90% e 130% para o treino continuar cabendo na tela', () => {
    expect(textScaleFor('auto', 53)).toBe(1.3) // maior tamanho de Acessibilidade
    expect(textScaleFor('auto', 14)).toBe(0.9)
    expect(clampTextScale(NaN)).toBe(1)
    expect(clampTextScale(0)).toBe(1)
  })

  it('sem Dynamic Type (computador, Chrome) fica em 100%', () => {
    expect(textScaleFor('auto', null)).toBe(1)
  })

  it('a escolha manual vence o iPhone', () => {
    expect(textScaleFor('1.3', 17)).toBe(1.3)
    expect(textScaleFor('1', 23)).toBe(1)
  })
})

/** Trava de tela falsa, com o comportamento do Safari: solta sozinha quando o app sai da tela. */
function fakeWakeLock() {
  const sentinels: { released: boolean; release: () => Promise<void>; fire: () => void }[] = []
  let visibility: 'visible' | 'hidden' = 'visible'
  const docListeners = new Set<() => void>()
  const request = vi.fn(async () => {
    const listeners: (() => void)[] = []
    const s = {
      released: false,
      addEventListener: (_: string, fn: () => void) => listeners.push(fn),
      release: async () => s.fire(),
      fire: () => {
        if (s.released) return
        s.released = true
        listeners.forEach((fn) => fn())
      },
    }
    sentinels.push(s)
    return s
  })
  vi.stubGlobal('navigator', { wakeLock: { request } })
  vi.stubGlobal('document', {
    get visibilityState() { return visibility },
    addEventListener: (_: string, fn: () => void) => docListeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => docListeners.delete(fn),
  })
  return {
    request,
    sentinels,
    /** Sai do app e volta (o iOS solta a trava ao sair). */
    async leaveAndReturn() {
      visibility = 'hidden'
      sentinels.forEach((s) => s.fire())
      docListeners.forEach((fn) => fn())
      visibility = 'visible'
      docListeners.forEach((fn) => fn())
      await new Promise((r) => setTimeout(r, 0))
    },
  }
}

describe('tela acesa durante o treino', () => {
  let wl: ReturnType<typeof fakeWakeLock>
  beforeEach(() => { wl = fakeWakeLock() })
  afterEach(async () => {
    await keepScreenOn(false)
    vi.unstubAllGlobals()
  })

  it('pede a trava e pede de novo ao voltar para o app', async () => {
    await keepScreenOn(true)
    expect(screenOnState()).toEqual({ wanted: true, held: true })
    await wl.leaveAndReturn()
    expect(wl.request).toHaveBeenCalledTimes(2)
    expect(screenOnState().held).toBe(true)
  })

  it('pedidos repetidos não criam travas extras', async () => {
    await Promise.all([keepScreenOn(true), keepScreenOn(true), keepScreenOn(true)])
    expect(wl.request).toHaveBeenCalledTimes(1)
  })

  it('terminar o treino enquanto o pedido está a caminho solta a trava', async () => {
    const on = keepScreenOn(true)
    await keepScreenOn(false)
    await on
    expect(wl.sentinels.every((s) => s.released)).toBe(true)
    expect(screenOnState()).toEqual({ wanted: false, held: false })
  })

  it('depois do treino, voltar ao app não acende a tela', async () => {
    await keepScreenOn(true)
    await keepScreenOn(false)
    await wl.leaveAndReturn()
    expect(wl.request).toHaveBeenCalledTimes(1)
  })
})
