import { afterEach, describe, expect, it, vi } from 'vitest'
import { prefersReducedMotion, scrollBehavior } from './motion'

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
