import type { Equipment, LibraryExercise, Muscle } from '../types'

export const MUSCLE_LABEL: Record<Muscle, string> = {
  chest: 'Peito',
  back: 'Costas',
  shoulders: 'Ombros',
  biceps: 'Bíceps',
  triceps: 'Tríceps',
  quads: 'Quadríceps',
  hamstrings: 'Posterior de coxa',
  glutes: 'Glúteos',
  calves: 'Panturrilha',
  core: 'Abdômen',
}

export const MUSCLES = Object.keys(MUSCLE_LABEL) as Muscle[]

/** Grupos musculares das fichas iniciais. */
const SEED: Record<string, [Muscle, Muscle[]]> = {
  'ex-desenv-halter': ['shoulders', ['triceps']],
  'ex-supino-incl-halter': ['chest', ['shoulders', 'triceps']],
  'ex-puxada-pronada': ['back', ['biceps']],
  'ex-elev-lat-polia': ['shoulders', []],
  'ex-wall-sit': ['quads', []],
  'ex-leg-press': ['quads', ['glutes']],
  'ex-stiff': ['hamstrings', ['glutes']],
  'ex-rosca-incl': ['biceps', []],
  'ex-triceps-frances': ['triceps', []],
  'ex-remada-triangulo': ['back', ['biceps']],
  'ex-supino-maquina': ['chest', ['triceps']],
  'ex-rosca-w': ['biceps', []],
  'ex-triceps-testa': ['triceps', []],
  'ex-elev-lat-halter': ['shoulders', []],
  'ex-crucifixo-inv': ['shoulders', ['back']],
}

const RULES: [RegExp, Muscle, Muscle[]][] = [
  [/supino|crucifixo(?! inv)|peck|fly|flex[aã]o/i, 'chest', ['triceps']],
  [/crucifixo inv|face pull|posterior de ombro/i, 'shoulders', ['back']],
  [/remada|puxada|pulldown|barra fixa|pull/i, 'back', ['biceps']],
  [/desenvolvimento|eleva[cç][aã]o lateral|eleva[cç][aã]o frontal|arnold/i, 'shoulders', []],
  [/rosca|curl|b[ií]ceps/i, 'biceps', []],
  [/tr[ií]ceps|franc[eê]s|testa|mergulho|dips/i, 'triceps', []],
  [/stiff|rdl|mesa flexora|flexora|good morning/i, 'hamstrings', ['glutes']],
  [/agachamento|leg press|extensora|hack|afundo|passada|cadeirinha|wall sit|búlgaro|bulgaro/i, 'quads', ['glutes']],
  [/gl[uú]teo|eleva[cç][aã]o p[eé]lvica|hip thrust|abdu/i, 'glutes', []],
  [/panturrilha|g[eê]meos|calf/i, 'calves', []],
  [/abdom|prancha|core|crunch/i, 'core', []],
]

export function guessMuscles(id: string, name: string): [Muscle, Muscle[]] {
  if (SEED[id]) return SEED[id]
  for (const [re, m, sec] of RULES) if (re.test(name)) return [m, sec]
  return ['core', []]
}

export function libraryEntry(id: string, name: string, equipment: Equipment): LibraryExercise {
  const [muscle, secondary] = guessMuscles(id, name)
  return { id, name, equipment, muscle, secondary, perSide: equipment === 'dumbbell' }
}
