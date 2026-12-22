import { afterEach, describe, expect, it, vi } from 'vitest'
import { popDisc, prefersReducedMotion, scrollBehavior } from './motion'

const mockReduce = (reduce: boolean) =>
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduce && q === '(prefers-reduced-motion: reduce)' }))

afterEach(() => vi.unstubAllGlobals())

describe('Reduzir movimento', () => {
  it('ligado: rola direto, sem animação', () => {
    mockReduce(true)
    expect(prefersReducedMotion()).toBe(true)
    expect(scrollBehavior()).toBe('auto')
  })
  it('desligado: rolagem suave', () => {
    mockReduce(false)
    expect(prefersReducedMotion()).toBe(false)
    expect(scrollBehavior()).toBe('smooth')
  })
  it('sem matchMedia (fora do navegador): rolagem suave, sem erro', () => {
    vi.stubGlobal('matchMedia', undefined)
    expect(scrollBehavior()).toBe('smooth')
  })
})

describe('disco de "feito" (série concluída)', () => {
  const fakeEl = () => ({ animate: vi.fn() })
  it('enche a partir do centro, rápido e sem mexer no tamanho do alvo', () => {
    mockReduce(false)
    const el = fakeEl()
    popDisc(el as unknown as Element)
    expect(el.animate).toHaveBeenCalledTimes(1)
    const [frames, opts] = el.animate.mock.calls[0]
    expect(frames[0]).toEqual({ transform: 'scale(0.6)' })
    expect(frames.at(-1)).toEqual({ transform: 'scale(1)' })
    expect(opts.duration).toBeLessThanOrEqual(160)
  })
  it('com Reduzir movimento: só a cor muda, sem animação', () => {
    mockReduce(true)
    const el = fakeEl()
    popDisc(el as unknown as Element)
    expect(el.animate).not.toHaveBeenCalled()
  })
  it('sem elemento ou sem animate (navegador antigo): nada, sem erro', () => {
    mockReduce(false)
    expect(() => popDisc(null)).not.toThrow()
    expect(() => popDisc({} as Element)).not.toThrow()
  })
})
