import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildSession } from '../domain/session'
import { suggestContext } from '../domain/suggest'
import { upNext } from './upNext'

const ctx = suggestContext({ sessions: [], library: [], events: [], meta: {} }, Date.now())
const treino = (i: number) => buildSession(seedWorkouts()[i], ctx)

describe('"A seguir" na doca do descanso', () => {
  it('Cluster: o próximo minibloco da série, com a carga', () => {
    const s = treino(0)
    const l = s.blocks[0].exercises[0]
    l.sets.forEach((x) => (x.load = 22))
    l.sets[0].blocks = [true, false, false]
    expect(upNext(s)).toEqual({ name: 'Desenvolvimento com Halteres', detail: 'série 1 · bloco 2 · 22 kg' })
    // lista mais curta que a ficha (só os 2 primeiros marcados)
    l.sets[0].blocks = [true, true]
    expect(upNext(s)?.detail).toBe('série 1 · bloco 3 · 22 kg')
    l.sets[0].blocks = [true, true, true]
    l.sets[0].done = true
    expect(upNext(s)?.detail).toBe('série 2 · bloco 1 · 22 kg')
  })

  it('Cluster terminado sem RIR: o RIR vem antes do próximo bloco', () => {
    const s = treino(0)
    for (const x of s.blocks[0].exercises[0].sets) { x.done = true; x.blocks = [true, true, true] }
    expect(upNext(s)).toEqual({ name: 'Desenvolvimento com Halteres', detail: 'anotar o RIR' })
  })

  it('bloco terminado: passa para o próximo pendente (como o treino faz sozinho)', () => {
    const s = treino(0)
    const c = s.blocks[0].exercises[0]
    for (const x of c.sets) { x.done = true; x.blocks = [true, true, true] }
    c.rir = 2
    const [a1, a2] = s.blocks[1].exercises
    a1.sets.forEach((x) => (x.load = 20))
    a2.sets.forEach((x) => (x.load = null))
    // supersérie: a rodada 1 começa pelo A1
    expect(upNext(s)).toEqual({ name: 'Supino Inclinado com Halteres', detail: 'rodada 1 · 20 kg' })
    a1.sets[0].done = true
    // sem carga anotada: só a rodada
    expect(upNext(s)).toEqual({ name: 'Puxada Alta Pronada', detail: 'rodada 1' })
  })

  it('bloco aberto à mão continua sendo o de referência', () => {
    const s = treino(0)
    s.current = 2
    expect(upNext(s)).toEqual({ name: 'Elevação Lateral na Polia', detail: 'ativação' })
    const m = s.blocks[2].exercises[0]
    m.sets[0].done = true
    expect(upNext(s)?.detail).toBe('mini 1 de 4')
    m.sets[1].done = true
    expect(upNext(s)?.detail).toBe('mini 2 de 4')
  })

  it('tradicional e isometria: a série seguinte', () => {
    const s = treino(1)
    s.current = 0
    expect(upNext(s)).toEqual({ name: 'Cadeirinha na Parede (Wall Sit)', detail: 'série 1 · 40 s' })
    s.blocks[0].exercises[0].sets.forEach((x) => (x.done = true))
    // isometria não tem RIR: o próximo bloco é o Leg Press (Cluster)
    expect(upNext(s)?.name).toBe('Leg Press 45° (Pés Altos)')
    s.current = 2
    const stiff = s.blocks[2].exercises[0]
    stiff.sets.forEach((x) => (x.load = 62.5))
    stiff.sets[0].done = true
    expect(upNext(s)).toEqual({ name: 'Stiff (RDL)', detail: 'série 2 · 62,5 kg' })
  })

  it('tudo feito: nada a seguir', () => {
    const s = treino(0)
    for (const b of s.blocks) for (const e of b.exercises) {
      for (const x of e.sets) { x.done = true; if (e.def.type === 'cluster') x.blocks = [true, true, true] }
      e.rir = 1
    }
    expect(upNext(s)).toBeNull()
  })
})
