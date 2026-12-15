export type ExerciseType = 'traditional' | 'cluster' | 'myo' | 'isometric'
export type Equipment = 'dumbbell' | 'barbell' | 'cable' | 'machine' | 'legpress' | 'bodyweight'

export interface Exercise {
  id: string
  name: string
  type: ExerciseType
  equipment: Equipment
  /** Incremento sugerido ao bater a meta (kg) */
  increment: number
  /** Nota fixa do exercício (ex: "altura do banco 3") */
  note: string
  /** Tradicional, Cluster e Isometria: número de séries */
  sets: number
  /** Tradicional: faixa de reps. Myo-Reps: faixa da série de ativação */
  repMin: number
  repMax: number
  /** Cluster: reps de cada minibloco, ex [2,2,2] */
  miniBlocks: number[]
  /** Cluster: micropausa. Myo-Reps: pausa entre mini-séries (s) */
  microRest: number
  /** Myo-Reps: quantidade e reps alvo das mini-séries */
  miniSets: number
  miniReps: number
  /** Isometria: duração (s) */
  duration: number
  /** Cluster: RIR mínimo na última série para liberar "Subir carga" */
  minRir: number
}

export interface Block {
  id: string
  /** 1 exercício = normal; 2 = supersérie (A1 + A2) */
  exercises: Exercise[]
  /** Descanso completo após a série (ou após a rodada da supersérie) */
  rest: number
  /** Marca de aquecimento, apenas visual */
  warmup?: boolean
}

export interface Workout {
  id: string
  name: string
  blocks: Block[]
}

export interface SetLog {
  load: number | null
  reps: number | null
  done: boolean
  /** Cluster: miniblocos concluídos */
  blocks?: boolean[]
}

export interface ExerciseLog {
  exerciseId: string
  /** Cópia da prescrição no momento do treino */
  def: Exercise
  /** Myo-Reps: sets[0] = ativação, demais = mini-séries */
  sets: SetLog[]
  /** RIR da série mais pesada / última série válida */
  rir: number | null
  myoEnded?: boolean
  /** Sessão anterior bateu a meta: carga sugerida (só aplicada se você tocar) */
  suggestUp?: number
  /** A sugestão de subir carga foi aplicada nesta sessão */
  suggestApplied?: boolean
}

export interface BlockLog {
  blockId: string
  rest: number
  warmup?: boolean
  exercises: ExerciseLog[]
}

export interface Session {
  id: string
  workoutId: string
  workoutName: string
  startedAt: number
  finishedAt?: number
  /** Modo foco: bloco aberto no momento */
  current?: number
  blocks: BlockLog[]
}

export interface SetRef {
  b: number
  e: number
  s: number
}

export interface TimerState {
  endAt: number
  total: number
  label: string
  kind: 'rest' | 'micro' | 'work'
  /** Isometria: série a marcar como feita quando o tempo acabar */
  pending?: SetRef
}

export interface Settings {
  sound: boolean
  shortcutEnabled: boolean
  shortcutName: string
  /** Mostrar botão do atalho só em descansos >= este valor (s) */
  shortcutMinRest: number
  autoShortcut: boolean
}

export interface Meta {
  /** Último backup exportado (ms) */
  lastBackupAt?: number
}

export const SCHEMA_VERSION = 2

export interface AppState {
  version: typeof SCHEMA_VERSION
  workouts: Workout[]
  sessions: Session[]
  active: Session | null
  timer: TimerState | null
  settings: Settings
  meta: Meta
}
