import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COACH_SAVED_KEY, loadSaved, parseSaved, savedWhen, storeSaved, withSaved, type SavedAnalysis } from './coachSaved'

const item = (at: number, resumo = 'ok'): SavedAnalysis => ({ at, analysis: { resumo, exercicios: [], alertas: [] } })

describe('última análise do Coach guardada', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, String(v)),
    })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('guarda e reabre por lugar, sem misturar', () => {
    storeSaved('corpo', item(1, 'corpo'))
    storeSaved('exercicio:a', item(2, 'supino'))
    expect(loadSaved('corpo')?.analysis.resumo).toBe('corpo')
    expect(loadSaved('exercicio:a')?.analysis.resumo).toBe('supino')
    expect(loadSaved('exercicio:b')).toBeNull()
  })

  it('a análise nova substitui a antiga do mesmo lugar', () => {
    storeSaved('corpo', item(1, 'antes'))
    storeSaved('corpo', item(5, 'depois'))
    expect(loadSaved('corpo')).toEqual(item(5, 'depois'))
  })

  it('guarda no máximo N lugares, tirando os mais antigos', () => {
    let map = {}
    for (let i = 0; i < 5; i++) map = withSaved(map, `k${i}`, item(i), 3)
    expect(Object.keys(map).sort()).toEqual(['k2', 'k3', 'k4'])
  })

  it('ignora o que estiver estragado e nunca quebra', () => {
    expect(parseSaved('não é json')).toEqual({})
    expect(parseSaved('[]')).toEqual({})
    expect(parseSaved(JSON.stringify({ a: { at: 'x', analysis: {} }, b: item(3) }))).toEqual({ b: item(3) })
    localStorage.setItem(COACH_SAVED_KEY, '{')
    expect(loadSaved('a')).toBeNull()
    storeSaved('a', item(1))
    expect(loadSaved('a')).toEqual(item(1))
  })

  it('sem acesso ao armazenamento: não guarda e não quebra', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('bloqueado') },
      setItem: () => { throw new Error('cheio') },
    })
    expect(() => storeSaved('a', item(1))).not.toThrow()
    expect(loadSaved('a')).toBeNull()
  })

  it('mostra quando foi a análise, na hora local', () => {
    expect(savedWhen(new Date(2026, 11, 22, 21, 5).getTime())).toBe('22/12 às 21:05')
  })
})
