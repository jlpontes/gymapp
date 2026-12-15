export type ExerciseType = 'traditional' | 'cluster' | 'myo' | 'isometric'
export type Equipment = 'dumbbell' | 'barbell' | 'cable' | 'machine' | 'legpress' | 'bodyweight'

export type Muscle =
  | 'chest' | 'back' | 'shoulders' | 'biceps' | 'triceps'
  | 'quads' | 'hamstrings' | 'glutes' | 'calves' | 'core'

/** Exercício da biblioteca: identidade estável usada pelo histórico. */
export interface LibraryExercise {
  id: string
  name: string
  equipment: Equipment
  muscle: Muscle
  secondary: Muscle[]
  /** Carga anotada é de um lado só (ex: 1 halter). O volume conta em dobro. */
  perSide: boolean
  archived?: boolean
}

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
  /** Cluster: reps reais de cada minibloco, quando diferente do previsto (ex: 2+2+1) */
  blockReps?: (number | null)[]
  /** Quando a série foi concluída (ms), para medir o descanso real */
  doneAt?: number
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
  /** Etiquetas rápidas (dor, técnica ruim, ótimo) */
  tags?: string[]
  /** Exercício da ficha que foi trocado por este só nesta sessão */
  substitutedFrom?: { id: string; name: string }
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
  /** Nota do dia */
  note?: string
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
  /** Meta de treinos por semana (consistência) */
  weeklyGoal: number
  /** Mostrar "Colar do Saúde" no peso (atalho que copia o último peso do app Saúde) */
  healthPaste?: boolean
}

export interface BodyEntry {
  id: string
  date: number
  weight?: number
  waist?: number
  chest?: number
  arm?: number
  thigh?: number
  hip?: number
  note?: string
}

export interface TimelineEvent {
  id: string
  date: number
  title: string
  note?: string
}

/** Versão arquivada das fichas (mesociclo). */
export interface RoutineVersion {
  id: string
  name: string
  startedAt: number
  endedAt: number
  workouts: Workout[]
}

export interface Meta {
  /** Último backup exportado (ms) */
  lastBackupAt?: number
  /** Nome e início da versão atual das fichas */
  routineName?: string
  routineStartedAt?: number
  /** Relatórios já dispensados (chave da semana/mês) */
  dismissedReports?: string[]
}

export const SCHEMA_VERSION = 3

export interface AppState {
  version: typeof SCHEMA_VERSION
  workouts: Workout[]
  sessions: Session[]
  active: Session | null
  timer: TimerState | null
  settings: Settings
  meta: Meta
  library: LibraryExercise[]
  body: BodyEntry[]
  events: TimelineEvent[]
  routines: RoutineVersion[]
}
