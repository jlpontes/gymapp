import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from '../domain/library'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { buildPeriodReport, periodOf } from '../domain/reports'
import { imageFileName, reportImageModel } from './reportImage'
import type { Session, TimelineEvent } from '../types'

const DAY = 86_400_000
const at = (y: number, m: number, d: number, h = 9) => new Date(y, m - 1, d, h).getTime()
const library = buildLibrary(seedWorkouts(), [])

function session(ts: number, load: number): Session {
  const s = buildSession(seedWorkouts()[0], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${ts}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = load
        x.reps = 8
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return s
}

describe('imagem para compartilhar', () => {
  const list = Array.from({ length: 12 }, (_, i) => session(at(2026, 11, 2) + (Math.floor(i / 3) * 7 + (i % 3) * 2) * DAY, 20 + Math.floor(i / 3)))
  // tudo o que NÃO pode sair do iPhone numa imagem por padrão
  list[0].note = 'NOTA-PRIVADA'
  list[1].checkin = { at: list[1].startedAt, items: ['pain'], painPart: 'shoulder', note: 'CHECKIN-PRIVADO', bodyBattery: 17 }
  list[2].blocks[0].exercises[0].tags = ['pain']
  const injury: TimelineEvent = { id: 'i', date: at(2026, 11, 10), title: 'LESAO-PRIVADA', kind: 'injury', bodyPart: 'shoulder', note: 'NOTA-LESAO', clearedAt: at(2026, 11, 12) }
  const body = [{ id: 'b', date: at(2026, 11, 5, 0), weight: 82.4, waist: 88, note: 'NOTA-CORPO' }]
  const input = { sessions: list, library, events: [injury], body, goal: 3, routines: [], meta: {} }
  const r = buildPeriodReport(input, periodOf('month', at(2026, 11, 10)), at(2026, 12, 22))

  it('padrão: só números de treino; nada de notas, check-in, dor, lesão, Body Battery nem peso', () => {
    const text = JSON.stringify(reportImageModel(r))
    for (const secret of ['PRIVAD', 'NOTA', 'LESAO', 'Lesão', 'lesão', 'ombro', 'Body Battery', '82,4', 'kg ·', 'cintura', 'peso'])
      expect(text, secret).not.toContain(secret)
    expect(text).toContain('treinos')
    expect(text).toContain('★')
  })

  it('peso e cintura só com a opção ligada', () => {
    const text = JSON.stringify(reportImageModel(r, { includeBody: true }))
    expect(text).toContain('Peso médio 82,4 kg')
    expect(text).toContain('cintura 88 cm')
    expect(text).not.toContain('NOTA-CORPO')
  })

  it('texto alternativo da prévia tem o título e os números', () => {
    const m = reportImageModel(r)
    expect(m.alt).toMatch(/^Novembro de 2026\. 01\/11 a 30\/11\. 12 treinos\./)
    expect(m.tiles.map((t) => t.label)).toEqual(['treinos', 'semanas na meta', 'recordes', 'séries'])
  })

  it('nome do arquivo pelo período', () => {
    expect(imageFileName(r)).toBe('gymapp-relatorio-2026-11.png')
  })
})
