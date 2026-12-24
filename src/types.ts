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
  /** Carga inicial: padrão de movimento (adivinhado pelo nome, editável). */
  pattern?: MovementPattern
  /** Carga inicial: proporção em relação ao exercício-âncora do padrão (mesma convenção de carga do app). */
  ratio?: number
  /** Carga inicial: multiarticular (true) ou isolado (false). */
  compound?: boolean
}

/** Padrão de movimento, para estimar a carga de um exercício novo a partir de outro parecido. */
export type MovementPattern = 'push' | 'pull' | 'knee' | 'hip' | 'calf' | 'core'

/** Parte do corpo (lesão, dor do dia). */
export type BodyPart = 'hand' | 'wrist' | 'elbow' | 'shoulder' | 'neck' | 'back' | 'hip' | 'knee' | 'ankle'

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
  /** RIR anotado uma vez, depois da última série do exercício (decisão do dono: não é por série) */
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
  /** Sugestão de carga do motor (src/domain/suggest.ts). Só vale se você tocar. */
  suggestion?: LoadSuggestion
}

/** De onde veio a sugestão de carga. */
export type SuggestionSource = 'progress' | 'return' | 'start' | 'day'

/** "Com quanto eu começo este exercício hoje?" Sempre um botão, nunca aplicada sozinha. */
export interface LoadSuggestion {
  /** Carga sugerida (mesma convenção do exercício: 1 halter, ou total) */
  load: number
  source: SuggestionSource
  /** Uma linha explicando o porquê (ex: "5 semanas parado: −20% sobre 26 kg") */
  reason: string
  /** Estimativa fraca (isolado → multiarticular, máquina): mostrar com cautela */
  weak?: boolean
  /** Ajuste do dia aplicado por cima (fração, ex: -0.05) */
  dayFactor?: number
  /** Dia de risco: não sugerir subir carga nem tentar recorde */
  noPR?: boolean
  /** Treino leve hoje: mesma carga com menos séries ou RIR mais alto */
  light?: boolean
  /** Aviso curto do dia (técnica, equilíbrio, não treinar com febre) */
  warning?: string
  /** Recorde do exercício, como referência ("seu recorde: 26 kg × 8") */
  pr?: { load: number; reps: number }
  /** Você tocou e aplicou */
  applied?: boolean
}

export interface BlockLog {
  blockId: string
  rest: number
  warmup?: boolean
  /** Fora da ficha: exercício do treino livre ou acrescentado na hora. Não vira "última vez" da ficha (docs/DECISOES.md) */
  extra?: boolean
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
  /** Como você estava (check-in opcional antes do treino) */
  checkin?: DayCheckIn
  blocks: BlockLog[]
}

/** Adversidades do dia. */
export type Adversity =
  | 'hungry' | 'headache' | 'tired' | 'poorSleep' | 'high' | 'hangover'
  | 'sick' | 'stress' | 'heat' | 'sore' | 'pain' | 'other'

/** Check-in "como estou hoje". Ausente = não respondeu; ok = "Estou bem". */
export interface DayCheckIn {
  at: number
  ok?: boolean
  items: Adversity[]
  /** Body Battery do Garmin (0–100), digitado */
  bodyBattery?: number
  /** Dor/lesão de hoje: parte do corpo */
  painPart?: BodyPart
  /** Campo livre */
  note?: string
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
  /** Altura (cm), digitada uma vez em Ajustes › Corpo. Usada na estimativa de gordura (0.5). */
  heightCm?: number
  /** Sexo, só para a estimativa de gordura pela fita (a fórmula da Marinha muda entre homens e mulheres) */
  sex?: Sex
  /** Meta de peso atual (Ajustes › Corpo) */
  bodyGoal?: BodyGoal
}

export type Sex = 'm' | 'f'

export type BodyGoalKind = 'gain' | 'maintain' | 'lose'

export interface BodyGoal {
  kind: BodyGoalKind
  /** Ritmo-alvo em % do peso por semana, sempre positivo (o sentido vem de `kind`). Manter: ignorado (faixa ±0,2%). */
  ratePct: number
  /** Peso-alvo (kg), opcional */
  targetWeight?: number
  /** Início da meta (ms) */
  since: number
}

/** Como o % de gordura foi medido (o gráfico nunca mistura métodos). A estimativa pela fita é calculada, não guardada. */
export type BodyFatMethod = 'bioimpedance' | 'caliper' | 'dexa' | 'other'

/** Registro do corpo. Tudo opcional; pesos em kg, medidas em cm (protocolo em "Como medir"). */
export interface BodyEntry {
  id: string
  /** Início do dia, hora local (ms). Um registro por dia é o normal; as contas toleram dois. */
  date: number
  weight?: number
  /** Cintura na altura do umbigo */
  waist?: number
  chest?: number
  /** Braço direito contraído, na maior volta */
  arm?: number
  thigh?: number
  hip?: number
  /** Pescoço, logo abaixo do pomo de adão (0.5) */
  neck?: number
  /** Ombros, a maior volta pelos deltoides (0.5) */
  shoulders?: number
  /** Antebraço, a maior volta (0.5) */
  forearm?: number
  /** Panturrilha, a maior volta (0.5) */
  calf?: number
  /** % de gordura medido por um aparelho ou adipômetro (0.5) */
  bodyFat?: number
  /** Método do % de gordura; ausente = 'other' (0.5) */
  bodyFatMethod?: BodyFatMethod
  note?: string
}

export interface TimelineEvent {
  id: string
  date: number
  title: string
  note?: string
  /** Tipo do marco. Ausente = marco comum. */
  kind?: 'injury'
  /** Lesão: parte do corpo */
  bodyPart?: BodyPart
  /** Lesão: houve imobilização (gesso, tala) */
  immobilized?: boolean
  /** Lesão: data de liberação para treinar */
  clearedAt?: number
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
  /** Último backup completo, com fotos (ZIP) (ms) */
  lastPhotoBackupAt?: number
  /** Nome e início da versão atual das fichas */
  routineName?: string
  routineStartedAt?: number
  /** Relatórios já dispensados (chave da semana/mês) */
  dismissedReports?: string[]
  /** Modo retorno manual: voltar ao normal em N semanas a partir de startedAt */
  returnPlan?: { startedAt: number; weeks: number }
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
