import type { Block, Equipment, Exercise, Workout } from '../types'

export const DEFAULT_INCREMENT: Record<Equipment, number> = {
  dumbbell: 2,
  barbell: 2,
  cable: 2.5,
  machine: 2.5,
  legpress: 5,
  bodyweight: 0,
}

export function newId(): string {
  return crypto.randomUUID()
}

export function blankExercise(over: Partial<Exercise> = {}): Exercise {
  const equipment = over.equipment ?? 'dumbbell'
  return {
    id: newId(),
    name: '',
    type: 'traditional',
    equipment,
    increment: DEFAULT_INCREMENT[equipment],
    note: '',
    sets: 3,
    repMin: 6,
    repMax: 8,
    miniBlocks: [2, 2, 2],
    microRest: 15,
    miniSets: 4,
    miniReps: 4,
    duration: 40,
    minRir: 1,
    ...over,
  }
}

const trad = (id: string, name: string, equipment: Equipment, sets: number, repMin: number, repMax: number) =>
  blankExercise({ id, name, equipment, sets, repMin, repMax, increment: DEFAULT_INCREMENT[equipment] })

const cluster = (id: string, name: string, equipment: Equipment, miniBlocks: number[]) =>
  blankExercise({ id, name, equipment, type: 'cluster', sets: 3, miniBlocks, microRest: 15, increment: DEFAULT_INCREMENT[equipment] })

const myo = (id: string, name: string, equipment: Equipment) =>
  blankExercise({
    id, name, equipment, type: 'myo', repMin: 12, repMax: 15, miniSets: 4, miniReps: 4, microRest: 15,
    increment: DEFAULT_INCREMENT[equipment],
  })

const block = (id: string, rest: number, ...exercises: Exercise[]): Block => ({ id, rest, exercises })

export function seedWorkouts(): Workout[] {
  return [
    {
      id: 'w-a',
      name: 'Treino A — Ombros e Tronco',
      blocks: [
        block('a1', 120, cluster('ex-desenv-halter', 'Desenvolvimento com Halteres', 'dumbbell', [2, 2, 2])),
        block('a2', 120,
          trad('ex-supino-incl-halter', 'Supino Inclinado com Halteres', 'dumbbell', 3, 6, 8),
          trad('ex-puxada-pronada', 'Puxada Alta Pronada', 'cable', 3, 6, 8)),
        block('a3', 90, myo('ex-elev-lat-polia', 'Elevação Lateral na Polia', 'cable')),
      ],
    },
    {
      id: 'w-b',
      name: 'Treino B — Pernas e Braços',
      blocks: [
        { ...block('b1', 60, blankExercise({
          id: 'ex-wall-sit', name: 'Cadeirinha na Parede (Wall Sit)', type: 'isometric', equipment: 'bodyweight',
          sets: 2, duration: 40, increment: 0,
        })), warmup: true },
        block('b2', 120, cluster('ex-leg-press', 'Leg Press 45° (Pés Altos)', 'legpress', [3, 3, 3])),
        block('b3', 120, trad('ex-stiff', 'Stiff (RDL)', 'barbell', 3, 6, 8)),
        block('b4', 90,
          trad('ex-rosca-incl', 'Rosca Inclinada 45°', 'dumbbell', 4, 8, 10),
          trad('ex-triceps-frances', 'Tríceps Francês', 'dumbbell', 4, 8, 10)),
      ],
    },
    {
      id: 'w-c',
      name: 'Treino C — Costas, Ombros e Braços',
      blocks: [
        block('c1', 120,
          trad('ex-remada-triangulo', 'Remada Baixa Triângulo', 'cable', 3, 6, 8),
          trad('ex-supino-maquina', 'Supino Máquina', 'machine', 3, 6, 8)),
        block('c2', 90,
          trad('ex-rosca-w', 'Rosca Direta Barra W', 'barbell', 4, 8, 10),
          trad('ex-triceps-testa', 'Tríceps Testa', 'barbell', 4, 8, 10)),
        block('c3', 90, myo('ex-elev-lat-halter', 'Elevação Lateral com Halteres', 'dumbbell')),
        block('c4', 90, myo('ex-crucifixo-inv', 'Crucifixo Inverso Máquina', 'machine')),
      ],
    },
  ]
}
