import { describe, expect, it } from 'vitest'
import { BODY_PLATES } from './bodyMap'
import { MUSCLES } from './muscles'

describe('mapa do corpo', () => {
  it('todo músculo do app tem pelo menos uma placa, e nenhuma placa aponta para músculo desconhecido', () => {
    for (const m of MUSCLES) expect(BODY_PLATES.some((p) => p.muscle === m), m).toBe(true)
    expect(BODY_PLATES.every((p) => p.muscle == null || MUSCLES.includes(p.muscle))).toBe(true)
  })

  it('ids únicos e na vista certa (f- frente, b- costas)', () => {
    expect(new Set(BODY_PLATES.map((p) => p.id)).size).toBe(BODY_PLATES.length)
    expect(BODY_PLATES.every((p) => p.id.startsWith(p.view === 'front' ? 'f-' : 'b-'))).toBe(true)
  })

  it('cada músculo aparece onde se vê: peito e bíceps na frente; tríceps, glúteos e posterior nas costas', () => {
    const views = (m: string) => new Set(BODY_PLATES.filter((p) => p.muscle === m).map((p) => p.view))
    expect([...views('chest')]).toEqual(['front'])
    expect([...views('biceps')]).toEqual(['front'])
    expect([...views('triceps')]).toEqual(['back'])
    expect([...views('glutes')]).toEqual(['back'])
    expect([...views('hamstrings')]).toEqual(['back'])
    expect(views('shoulders').size).toBe(2)
  })
})
