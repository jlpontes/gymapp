import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { newPastDraft } from '../domain/freeWorkout'
import { loadPastDraft, parsePastDraft, storePastDraft } from './pastDraft'

describe('rascunho do treino que já passou', () => {
  beforeEach(() => {
    const data = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) })
  })
  afterEach(() => vi.unstubAllGlobals())

  it('guarda, reabre e some ao salvar', () => {
    const d = { ...newPastDraft(1000), note: 'outra academia' }
    storePastDraft(d)
    expect(loadPastDraft()).toEqual(d)
    storePastDraft(null)
    expect(loadPastDraft()).toBeNull()
  })

  it('rascunho estragado é ignorado', () => {
    for (const raw of [null, '{', 'null', '[]', '{"day":"x","exercises":[]}']) expect(parsePastDraft(raw)).toBeNull()
    expect(parsePastDraft('{"day":1,"exercises":[{"lib":{}},{"lib":{"id":"a","name":"A"},"sets":[null]}]}')).toEqual({ day: 1, minutes: null, note: '', exercises: [] })
  })
})
