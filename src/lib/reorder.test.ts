import { describe, expect, it } from 'vitest'
import { dropIndex, moveItem, shiftFor } from './reorder'

describe('reordenar', () => {
  it('move itens para cima e para baixo', () => {
    const a = ['A', 'B', 'C', 'D']
    moveItem(a, 3, 0)
    expect(a).toEqual(['D', 'A', 'B', 'C'])
    moveItem(a, 0, 2)
    expect(a).toEqual(['A', 'B', 'D', 'C'])
    moveItem(a, 1, 9)
    expect(a).toEqual(['A', 'B', 'D', 'C'])
  })

  it('calcula onde o item cai pelo meio dos outros', () => {
    const mids = [50, 150, 250, 350] // itens de 100 px
    expect(dropIndex(mids, 0, 50)).toBe(0) // não mexeu
    expect(dropIndex(mids, 0, 160)).toBe(1) // passou do meio do 2º
    expect(dropIndex(mids, 0, 400)).toBe(3) // foi para o fim
    expect(dropIndex(mids, 3, 10)).toBe(0) // foi para o topo
    expect(dropIndex(mids, 2, 140)).toBe(1)
  })

  it('abre espaço nos itens do caminho', () => {
    expect([0, 1, 2, 3].map((k) => shiftFor(k, 0, 2, 100))).toEqual([0, -100, -100, 0])
    expect([0, 1, 2, 3].map((k) => shiftFor(k, 3, 1, 100))).toEqual([0, 100, 100, 0])
  })
})
