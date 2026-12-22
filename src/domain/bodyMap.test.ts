import { describe, expect, it } from 'vitest'
import { BODY_MEASURE_LINES, BODY_PLATES, BODY_VIEW_SIZE } from './bodyMap'
import { MEASURES } from './body'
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

  it('toda medida tem uma linha de fita na frente, dentro do desenho, sem duas linhas na mesma altura e lado', () => {
    for (const m of MEASURES) {
      const l = BODY_MEASURE_LINES[m.key]
      expect(l, m.key).toBeDefined()
      expect(l.x1).toBeLessThan(l.x2)
      expect(l.x1).toBeGreaterThanOrEqual(0)
      expect(l.x2).toBeLessThanOrEqual(BODY_VIEW_SIZE.width)
      expect(l.y).toBeGreaterThan(0)
      expect(l.y).toBeLessThan(BODY_VIEW_SIZE.height)
    }
    const lines = Object.values(BODY_MEASURE_LINES)
    for (const a of lines)
      for (const b of lines)
        if (a !== b && Math.abs(a.y - b.y) < 8) expect(a.x2 < b.x1 || b.x2 < a.x1, `${a.y}/${b.y}`).toBe(true)
  })

  it('membros do lado direito do corpo (esquerda da tela, na vista de frente), como no protocolo', () => {
    for (const k of ['arm', 'forearm', 'thigh', 'calf'] as const) expect(BODY_MEASURE_LINES[k].x2).toBeLessThan(100)
    for (const k of ['neck', 'shoulders', 'chest', 'waist', 'hip'] as const) {
      const l = BODY_MEASURE_LINES[k]
      expect(Math.abs((l.x1 + l.x2) / 2 - 100)).toBeLessThan(1)
    }
  })
})
