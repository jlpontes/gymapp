import type { BodyPart, Equipment, LibraryExercise, Muscle } from '../types'

export const BODY_PART_LABEL: Record<BodyPart, string> = {
  hand: 'Mão / dedos',
  wrist: 'Punho',
  elbow: 'Cotovelo',
  shoulder: 'Ombro',
  neck: 'Pescoço',
  back: 'Coluna / lombar',
  hip: 'Quadril',
  knee: 'Joelho',
  ankle: 'Tornozelo',
}

export const BODY_PARTS = Object.keys(BODY_PART_LABEL) as BodyPart[]

/** Rótulo curto, em minúsculas, para frases ("lesão na mão"). */
export const BODY_PART_SHORT: Record<BodyPart, string> = {
  hand: 'mão',
  wrist: 'punho',
  elbow: 'cotovelo',
  shoulder: 'ombro',
  neck: 'pescoço',
  back: 'coluna',
  hip: 'quadril',
  knee: 'joelho',
  ankle: 'tornozelo',
}

/** Com artigo, para frases ("exercícios que usam a mão"). */
export const BODY_PART_ARTICLE: Record<BodyPart, string> = {
  hand: 'a mão',
  wrist: 'o punho',
  elbow: 'o cotovelo',
  shoulder: 'o ombro',
  neck: 'o pescoço',
  back: 'a coluna',
  hip: 'o quadril',
  knee: 'o joelho',
  ankle: 'o tornozelo',
}

/** O que precisamos de um exercício para saber quais partes do corpo ele usa. */
export interface BodyPartInput {
  name: string
  equipment: Equipment
  muscle?: Muscle
  secondary?: Muscle[]
}

/** Puxar, remar ou flexionar o braço segurando algo: depende da pegada mesmo na polia ou máquina. */
const GRIP_NAME = /rosca|curl|remada|puxada|pulldown|row|barra fixa|pull|terra|deadlift|stiff|rdl|encolhimento|shrug|farmer|b[ií]ceps/i
const ELBOW_NAME = /rosca|curl|tr[ií]ceps|franc[eê]s|testa|mergulho|dips|supino|desenvolvimento|flex[aã]o|remada|puxada|pulldown|barra fixa/i
const BACK_NAME = /terra|deadlift|stiff|rdl|good morning|agachamento|squat|remada curvada|levantamento/i
const KNEE_NAME = /agachamento|squat|leg press|extensora|flexora|hack|afundo|passada|lunge|cadeirinha|wall sit|b[uú]lgaro|step/i
const ANKLE_NAME = /panturrilha|g[eê]meos|calf|agachamento|squat|afundo|passada|lunge|b[uú]lgaro|step|salto/i
const HIP_NAME = /agachamento|squat|leg press|stiff|rdl|terra|deadlift|hip thrust|eleva[cç][aã]o p[eé]lvica|gl[uú]teo|abdu|adu|afundo|passada|b[uú]lgaro|good morning/i
const NECK_NAME = /encolhimento|shrug|pesco[cç]o/i

const UPPER: Muscle[] = ['chest', 'back', 'shoulders', 'biceps', 'triceps']

/**
 * Partes do corpo que um exercício usa, para a lesão pesar só onde importa.
 * Regra de pegada (dedo quebrado): halter e barra sempre; polia e máquina só quando puxa,
 * rema ou flexiona o braço (puxada, remada, rosca). Ex: leg press e elevação lateral na polia não.
 */
export function exerciseBodyParts(ex: BodyPartInput): BodyPart[] {
  const parts = new Set<BodyPart>()
  const muscles = [ex.muscle, ...(ex.secondary ?? [])].filter(Boolean) as Muscle[]
  const upper = muscles.some((m) => UPPER.includes(m)) || (!ex.muscle && ELBOW_NAME.test(ex.name))
  const grip =
    ex.equipment === 'dumbbell' ||
    ex.equipment === 'barbell' ||
    ((ex.equipment === 'cable' || ex.equipment === 'machine') && (GRIP_NAME.test(ex.name) || ex.muscle === 'biceps' || ex.muscle === 'back'))
  if (grip) {
    parts.add('hand')
    parts.add('wrist')
  }
  if (upper) {
    if (ex.muscle !== 'core') parts.add('shoulder')
    if (ELBOW_NAME.test(ex.name) || muscles.includes('biceps') || muscles.includes('triceps')) parts.add('elbow')
  }
  if (BACK_NAME.test(ex.name) || ex.muscle === 'hamstrings') parts.add('back')
  if (KNEE_NAME.test(ex.name) || ex.muscle === 'quads') parts.add('knee')
  if (ANKLE_NAME.test(ex.name) || ex.muscle === 'calves') parts.add('ankle')
  if (HIP_NAME.test(ex.name) || ex.muscle === 'glutes' || ex.muscle === 'hamstrings') parts.add('hip')
  if (NECK_NAME.test(ex.name)) parts.add('neck')
  return BODY_PARTS.filter((p) => parts.has(p))
}

export function usesBodyPart(ex: BodyPartInput, part: BodyPart): boolean {
  return exerciseBodyParts(ex).includes(part)
}

/** Junta a definição do treino com a biblioteca (que sabe o músculo). */
export function bodyPartInput(def: { id: string; name: string; equipment: Equipment }, library: LibraryExercise[]): BodyPartInput {
  const lib = library.find((l) => l.id === def.id)
  return { name: def.name, equipment: def.equipment, muscle: lib?.muscle, secondary: lib?.secondary }
}
