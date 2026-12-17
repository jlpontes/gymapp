import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { coachContext } from '../lib/coach'
import type { DayCheckIn, Session, TimelineEvent } from '../types'
import { coachFacts, exerciseFact, mentionsPain, type CoachFactsState } from './coachFacts'
import { buildLibrary } from './library'
import { buildSession } from './session'
import { suggestContext } from './suggest'

const DAY = 86_400_000
const base = new Date(2026, 11, 7, 18).getTime() // segunda, 7/12/2026
const library = buildLibrary(seedWorkouts(), [])
const SUPINO = 'ex-supino-incl-halter'

/** Treino da ficha `w` (0 = A, 1 = B) com todas as séries feitas na mesma carga e reps. */
function session(w: number, ts: number, load: number, reps: number, extra: Partial<Session> = {}): Session {
  const s = buildSession(seedWorkouts()[w], suggestContext({ sessions: [], library: [], events: [], meta: {} }, ts))
  s.id = `s-${w}-${ts}`
  s.startedAt = ts
  s.finishedAt = ts + 3600_000
  for (const b of s.blocks)
    for (const e of b.exercises)
      e.sets.forEach((x) => {
        x.load = load
        x.reps = reps
        x.done = true
        if (x.blocks) x.blocks = x.blocks.map(() => true)
      })
  return { ...s, ...extra }
}

function state(sessions: Session[], over: Partial<CoachFactsState> = {}): CoachFactsState {
  return { sessions, library, events: [], meta: {}, body: [], settings: DEFAULT_SETTINGS, ...over }
}

const logOf = (s: Session, id: string) => s.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === id)!
const factOf = (st: CoachFactsState, s: Session, id: string, now = s.finishedAt! + 3600_000) => exerciseFact(st, logOf(s, id), now)

describe('fatos por exercício (motor de carga do app)', () => {
  const prev = session(0, base - 7 * DAY, 22, 7)

  it('meta batida: o app sobe o incremento e o Coach pode subir ou manter', () => {
    const today = session(0, base, 22, 8)
    const f = factOf(state([today, prev]), today, SUPINO)
    expect(f.app).toBe('subir')
    expect(f.allowed).toEqual(['subir', 'manter'])
    expect(f.detail).toBe('subir para 24 kg (Bateu a meta da última vez)')
    expect(f.notes).toContain('recorde 22 kg × 8 (recorde nunca muda)')
  })

  it('meta não batida: manter ou reduzir', () => {
    const today = session(0, base, 22, 7)
    const f = factOf(state([today, prev]), today, SUPINO)
    expect(f.allowed).toEqual(['manter', 'reduzir'])
    expect(f.detail).toBe('manter 22 kg (meta não batida da última vez)')
  })

  it('isometria só pode manter', () => {
    const today = session(1, base, 0, 0)
    const wallSit = today.blocks.flatMap((b) => b.exercises).find((e) => e.def.type === 'isometric')!
    const f = exerciseFact(state([today]), wallSit, base + DAY)
    expect(f.allowed).toEqual(['manter'])
    expect(f.app).toBe('sem carga')
  })

  it('etiqueta "Dor" tira o subir', () => {
    const today = session(0, base, 22, 8)
    logOf(today, SUPINO).tags = ['dor']
    expect(factOf(state([today, prev]), today, SUPINO).allowed).toEqual(['manter', 'reduzir'])
  })

  it('dor no check-in só tira o subir de quem carrega aquela parte do corpo', () => {
    const shoulder: DayCheckIn = { at: base, items: ['pain'], painPart: 'shoulder' }
    const knee: DayCheckIn = { at: base, items: ['pain'], painPart: 'knee' }
    const a = session(0, base, 22, 8, { checkin: shoulder })
    expect(factOf(state([a, prev]), a, SUPINO).allowed).toEqual(['manter', 'reduzir'])
    const b = session(0, base, 22, 8, { checkin: knee })
    expect(factOf(state([b, prev]), b, SUPINO).allowed).toEqual(['subir', 'manter'])
  })

  it('lesão sem liberação tira o subir; depois da liberação, volta a valer a regra', () => {
    const today = session(0, base, 22, 8)
    const open: TimelineEvent = { id: 'l', date: base - 3 * DAY, title: 'Dor no ombro', kind: 'injury', bodyPart: 'shoulder' }
    expect(factOf(state([today, prev], { events: [open] }), today, SUPINO).allowed).toEqual(['manter', 'reduzir'])
    const cleared = { ...open, clearedAt: base - DAY }
    expect(factOf(state([today, prev], { events: [cleared] }), today, SUPINO).allowed).toEqual(['subir', 'manter'])
  })

  it('nota do exercício que fala de dor tira o subir', () => {
    const today = session(0, base, 22, 8)
    logOf(today, SUPINO).def = { ...logOf(today, SUPINO).def, note: 'Senti dor no ombro na descida' }
    expect(factOf(state([today, prev]), today, SUPINO).allowed).toEqual(['manter', 'reduzir'])
  })

  it('primeiro treino depois de 14+ dias parado: não subir (regra do dono)', () => {
    const before = session(0, base - 21 * DAY, 22, 8)
    const today = session(0, base, 22, 8)
    const f = factOf(state([today, before]), today, SUPINO)
    expect(f.allowed).toEqual(['manter', 'reduzir'])
    expect(f.notes.join(' ')).toContain('primeiro treino depois de 21 dias parado')
  })
})

describe('dor em texto livre', () => {
  it.each(['senti dor no ombro', 'Dores no joelho', 'uma pontada no cotovelo', 'acho que é lesão', 'machuquei o punho'])('"%s" fala de dor', (t) => {
    expect(mentionsPain(t)).toBe(true)
  })
  it.each(['sem dor hoje', 'nenhuma dor', 'não senti dor', 'altura do banco 3', '', undefined])('"%s" não fala de dor', (t) => {
    expect(mentionsPain(t)).toBe(false)
  })
  it('basta uma frase com dor, mesmo que outra negue', () => {
    expect(mentionsPain('Sem dor no joelho. Mas senti dor no ombro.')).toBe(true)
  })
})

describe('seção de fatos do texto', () => {
  const prev = session(0, base - 7 * DAY, 22, 7)
  const checkin: DayCheckIn = { at: base, items: ['poorSleep', 'tired'], bodyBattery: 20, note: 'dormi 5 horas' }
  const today = session(0, base, 22, 8, { checkin, note: 'treino rápido' })
  const body = [
    { id: 'b1', date: base - 30 * DAY, weight: 84, waist: 90 },
    { id: 'b2', date: base - DAY, weight: 82.5 },
  ]
  const text = coachFacts(state([today, prev], { body }), today, base + 2 * 3600_000)

  it('traz check-in, nota, peso, frequência e volume por músculo', () => {
    expect(text).toContain('# Fatos calculados pelo app')
    expect(text).toContain('- Check-in do treino em foco: Dormi mal · Cansaço · Body Battery 20 · nota: "dormi 5 horas".')
    expect(text).toContain('- Nota do treino em foco: "treino rápido".')
    expect(text).toContain('- Peso corporal: 82,5 kg em 06/12 (−1,5 kg em relação a 07/11); cintura 90 cm.')
    expect(text).toMatch(/- Frequência \(últimos \d+ dias\): 2 de \d+ treinos planejados/)
    expect(text).toMatch(/- Séries válidas por semana, por músculo .*Peito \d/)
  })

  it('cada exercício numa linha que a API do Coach consegue ler', () => {
    expect(text).toMatch(/^- Supino Inclinado com Halteres \| permitido: subir, manter \| app: subir para 24 kg \(Bateu a meta da última vez\) \| /m)
  })

  it('pausa longa em andamento aparece', () => {
    const t = coachFacts(state([prev]), undefined, base + 20 * DAY)
    expect(t).toContain('- Pausa: parado há 3 semanas.')
  })

  it('o coachContext põe os fatos antes dos treinos, sem mudar as linhas dos treinos', () => {
    const ctx = coachContext(state([today, prev], { body }), today, base + 2 * 3600_000)
    expect(ctx.indexOf('# Fatos calculados pelo app')).toBeLessThan(ctx.indexOf('# Treino de hoje'))
    expect(ctx).toMatch(/^- \[Supersérie A\] Supino Inclinado com Halteres \(3× 6-8\): 22kg×8, 22kg×8, 22kg×8 · /m)
  })
})
