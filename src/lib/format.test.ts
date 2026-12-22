import { describe, expect, it } from 'vitest'
import { fromInputDate, toInputDate } from './format'

describe('datas do campo de data (hora local)', () => {
  it('ida e volta no início do dia, sem pular dia no horário de verão', () => {
    for (const d of [new Date(2026, 0, 1), new Date(2026, 9, 18), new Date(2026, 11, 31)]) {
      expect(fromInputDate(toInputDate(d.getTime()))).toBe(d.getTime())
    }
    expect(toInputDate(new Date(2026, 8, 4, 23, 59).getTime())).toBe('2026-09-04')
  })
})
