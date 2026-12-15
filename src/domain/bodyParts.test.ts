import { describe, expect, it } from 'vitest'
import { seedWorkouts } from '../data/seed'
import { buildLibrary } from './library'
import { exerciseBodyParts, usesBodyPart } from './bodyParts'

describe('partes do corpo de cada exercício', () => {
  const lib = buildLibrary(seedWorkouts(), [])
  const uses = (part: 'hand' | 'knee' | 'shoulder') => lib.filter((e) => usesBodyPart(e, part)).map((e) => e.id).sort()

  it('dedo/mão: halter, barra, puxada, remada e rosca; leg press e polia/máquina de empurrar não', () => {
    expect(uses('hand')).toEqual(
      [
        'ex-desenv-halter', 'ex-supino-incl-halter', 'ex-puxada-pronada', 'ex-stiff', 'ex-rosca-incl', 'ex-triceps-frances',
        'ex-remada-triangulo', 'ex-rosca-w', 'ex-triceps-testa', 'ex-elev-lat-halter',
      ].sort(),
    )
  })

  it('joelho: só pernas', () => {
    expect(uses('knee')).toEqual(['ex-leg-press', 'ex-wall-sit'])
  })

  it('ombro: exercícios de tronco e braço', () => {
    expect(uses('shoulder')).toContain('ex-elev-lat-polia')
    expect(uses('shoulder')).not.toContain('ex-leg-press')
  })

  it('exercício novo sem músculo cadastrado: adivinha pelo nome', () => {
    expect(exerciseBodyParts({ name: 'Rosca Martelo na Polia', equipment: 'cable' })).toContain('hand')
    expect(exerciseBodyParts({ name: 'Cadeira Extensora', equipment: 'machine', muscle: 'quads' })).toEqual(['knee'])
  })
})
