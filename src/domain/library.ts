import type { Equipment, Exercise, LibraryExercise, MovementPattern, Muscle, Session, Workout } from '../types'
import { guessMuscles, libraryEntry } from './muscles'

/** Garante uma entrada na biblioteca para cada exercício das fichas e do histórico. */
export function buildLibrary(workouts: Workout[], sessions: Session[], existing: LibraryExercise[] = []): LibraryExercise[] {
  const lib = new Map(existing.map((e) => [e.id, e]))
  const add = (ex: Exercise) => {
    if (!lib.has(ex.id)) lib.set(ex.id, libraryEntry(ex.id, ex.name, ex.equipment))
  }
  for (const w of workouts) for (const b of w.blocks) b.exercises.forEach(add)
  for (const s of sessions) for (const b of s.blocks) for (const e of b.exercises) if (e.def) add({ ...e.def, id: e.exerciseId })
  return [...lib.values()]
}

export function libraryMap(lib: LibraryExercise[]) {
  return new Map(lib.map((e) => [e.id, e]))
}

/**
 * Cria ou atualiza uma entrada da biblioteca (draft do immer) e propaga o nome e o
 * equipamento para as fichas. O histórico guarda o nome da época e não é alterado.
 */
export function upsertLibrary(d: { library: LibraryExercise[]; workouts: Workout[] }, entry: LibraryExercise) {
  const i = d.library.findIndex((e) => e.id === entry.id)
  if (i === -1) d.library.push(entry)
  else d.library[i] = { ...d.library[i], ...entry }
  for (const w of d.workouts)
    for (const b of w.blocks)
      for (const ex of b.exercises)
        if (ex.id === entry.id) {
          ex.name = entry.name
          ex.equipment = entry.equipment
        }
}

/** Fichas que usam o exercício. */
export function usedIn(workouts: Workout[], id: string): string[] {
  return workouts.filter((w) => w.blocks.some((b) => b.exercises.some((e) => e.id === id))).map((w) => w.name)
}

// ── Perfil para a carga inicial (docs/CARGA-INICIAL.md) ──────────────────────────────

export const PATTERN_LABEL: Record<MovementPattern, string> = {
  push: 'Empurrar',
  pull: 'Puxar',
  knee: 'Joelho',
  hip: 'Quadril',
  calf: 'Panturrilha',
  core: 'Abdômen',
}

export const PATTERNS = Object.keys(PATTERN_LABEL) as MovementPattern[]

/** Exercício-âncora de cada padrão: proporção 1 (100%). */
export const PATTERN_ANCHOR: Record<MovementPattern, string> = {
  push: 'Supino Reto com Barra',
  pull: 'Remada Curvada com Barra',
  knee: 'Agachamento Livre com Barra',
  hip: 'Levantamento Terra',
  calf: 'Panturrilha em Pé na Máquina',
  core: 'Abdominal na Polia',
}

export interface ProfileGuess {
  pattern: MovementPattern
  /** null = não sei a proporção deste exercício (sem estimativa até você preencher) */
  ratio: number | null
  compound: boolean
}

type Eq = Equipment[] | null
type Rule = [RegExp, Eq, MovementPattern, number | null, boolean]
const D: Eq = ['dumbbell']
const B: Eq = ['barbell']
const C: Eq = ['cable']
const M: Eq = ['machine']
const L: Eq = ['legpress']

/**
 * Tabela de proporções (1RM do exercício ÷ 1RM da âncora do padrão), na convenção de carga do app:
 * halter = carga de UM halter; barra, polia, máquina e leg press = carga total.
 * A primeira regra que casa nome + equipamento vale; por isso as específicas vêm antes.
 * Quase tudo aqui é heurística de treinador (faixa larga), não dado de estudo: ver docs/CARGA-INICIAL.md.
 */
const PROFILE_RULES: Rule[] = [
  // panturrilha
  [/panturrilha|gemeos|calf/, L, 'calf', 1.5, false],
  [/(panturrilha|gemeos|calf).*sentad|sentad.*(panturrilha|gemeos)|soleo/, null, 'calf', 0.6, false],
  [/panturrilha|gemeos|calf/, null, 'calf', 1, false],
  // abdômen
  [/abdom|crunch|obliqu|\bcore\b/, null, 'core', 1, false],
  // quadril (dobradiça, posterior, glúteo)
  [/elevacao pelvica|hip thrust|ponte/, B, 'hip', 1.1, true],
  [/elevacao pelvica|hip thrust|ponte/, null, 'hip', 1, true],
  [/mesa flexora|flexora deitad/, null, 'hip', 0.35, false],
  [/flexora|leg curl/, null, 'hip', 0.4, false],
  [/abdu|\badu/, null, 'hip', 0.5, false],
  [/gluteo|coice|kickback/, M, 'hip', 0.5, false],
  [/gluteo|coice|kickback/, null, 'hip', 0.15, false],
  [/stiff|rdl|romeno/, D, 'hip', 0.33, true],
  [/stiff|rdl|romeno/, null, 'hip', 0.75, true],
  [/good morning|bom dia/, null, 'hip', 0.45, true],
  [/terra|deadlift/, D, 'hip', 0.4, true],
  [/terra|deadlift/, null, 'hip', 1, true],
  // joelho
  [/extensora|leg extension/, null, 'knee', 0.65, false],
  [/leg ?press/, null, 'knee', 2, true],
  [/hack/, null, 'knee', 1.1, true],
  [/bulgaro|afundo|passada|avanco|lunge|split/, D, 'knee', 0.25, true],
  [/bulgaro|afundo|passada|avanco|lunge|split/, null, 'knee', 0.5, true],
  [/goblet|taca/, null, 'knee', 0.4, true],
  [/agachamento.*frontal|front squat/, null, 'knee', 0.8, true],
  [/agachamento|squat/, D, 'knee', 0.3, true],
  [/agachamento|squat/, null, 'knee', 1, true],
  // puxar: isolados primeiro
  [/crucifixo inv|voador inv|posterior de ombro|reverse fly/, D, 'pull', 0.1, false],
  [/crucifixo inv|voador inv|posterior de ombro|reverse fly/, null, 'pull', 0.6, false],
  [/face pull/, null, 'pull', 0.35, false],
  [/pullover|bracos estendidos|straight arm/, null, 'pull', 0.35, false],
  [/encolhimento|shrug/, D, 'pull', 0.6, false],
  [/encolhimento|shrug/, null, 'pull', 1.2, false],
  [/(rosca|curl).*(inclinad|concentrad)/, D, 'pull', 0.17, false],
  [/rosca|curl|biceps/, D, 'pull', 0.2, false],
  [/rosca|curl|biceps/, C, 'pull', 0.4, false],
  [/rosca|curl|biceps/, M, 'pull', 0.4, false],
  [/scott/, B, 'pull', 0.38, false],
  [/rosca|curl|biceps/, null, 'pull', 0.45, false],
  [/remada alta|upright/, D, 'pull', 0.2, true],
  [/remada alta|upright/, null, 'pull', 0.5, true],
  [/remada|serrote|\brow\b/, D, 'pull', 0.45, true],
  [/remada|\brow\b/, null, 'pull', 1, true],
  [/graviton|assistid/, null, 'pull', null, true], // a carga ajuda em vez de pesar: sem proporção
  [/puxada|pulldown|pull down/, null, 'pull', 0.9, true],
  [/barra fixa|pull ?up|chin ?up/, null, 'pull', null, true],
  // empurrar: isolados primeiro
  [/triceps.*(coice|kickback)/, null, 'push', 0.1, false],
  [/frances|testa|skull|triceps.*overhead/, D, 'push', 0.3, false],
  [/frances|testa|skull|triceps.*overhead/, null, 'push', 0.4, false],
  [/triceps/, D, 'push', 0.15, false],
  [/triceps|pushdown|corda/, null, 'push', 0.45, false],
  [/elevacao lateral|lateral raise/, D, 'push', 0.15, false],
  [/elevacao lateral|lateral raise/, C, 'push', 0.12, false],
  [/elevacao lateral|lateral raise/, null, 'push', 0.35, false],
  [/elevacao frontal|front raise/, D, 'push', 0.15, false],
  [/elevacao frontal|front raise/, null, 'push', 0.3, false],
  [/crucifixo|\bfly\b|voador|peck|crossover|cross over/, D, 'push', 0.17, false],
  [/crucifixo|\bfly\b|voador|peck|crossover|cross over/, C, 'push', 0.3, false],
  [/crucifixo|\bfly\b|voador|peck|crossover|cross over/, null, 'push', 0.6, false],
  [/supino.*inclinad|inclinad.*supino/, D, 'push', 0.33, true],
  [/supino.*inclinad|inclinad.*supino/, null, 'push', 0.8, true],
  [/supino.*declinad/, D, 'push', 0.42, true],
  [/supino.*declinad/, null, 'push', 1, true],
  [/supino.*fechad|close grip/, null, 'push', 0.85, true],
  [/supino|bench|chest press/, D, 'push', 0.4, true],
  [/supino|bench|chest press/, M, 'push', 0.9, true],
  [/supino|bench|chest press/, C, 'push', 0.6, true],
  [/supino|bench|chest press/, null, 'push', 1, true],
  [/desenvolvimento|militar|arnold|overhead press|shoulder press/, D, 'push', 0.25, true],
  [/desenvolvimento|militar|arnold|overhead press|shoulder press/, M, 'push', 0.6, true],
  [/desenvolvimento|militar|arnold|overhead press|shoulder press/, null, 'push', 0.62, true],
  [/mergulho|paralela|dips|flexao|push ?up/, null, 'push', null, true],
]

const PATTERN_BY_MUSCLE: Record<Muscle, MovementPattern> = {
  chest: 'push',
  shoulders: 'push',
  triceps: 'push',
  back: 'pull',
  biceps: 'pull',
  quads: 'knee',
  hamstrings: 'hip',
  glutes: 'hip',
  calves: 'calf',
  core: 'core',
}

const normName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Padrão, proporção e tipo adivinhados pelo nome e equipamento (como guessMuscles). */
export function guessProfile(id: string, name: string, equipment: Equipment): ProfileGuess {
  const n = normName(name)
  for (const [re, eq, pattern, ratio, compound] of PROFILE_RULES) {
    if (eq && !eq.includes(equipment)) continue
    if (re.test(n)) return { pattern, ratio: equipment === 'bodyweight' ? null : ratio, compound }
  }
  if (equipment === 'legpress') return { pattern: 'knee', ratio: 2, compound: true }
  const [muscle] = guessMuscles(id, name)
  return { pattern: PATTERN_BY_MUSCLE[muscle], ratio: null, compound: !['biceps', 'triceps', 'calves', 'core'].includes(muscle) }
}

export interface ExerciseProfile extends ProfileGuess {
  /** Quais campos vieram do palpite (true) e quais você preencheu (false) */
  auto: { pattern: boolean; ratio: boolean; compound: boolean }
}

type ProfileSource = Pick<LibraryExercise, 'id' | 'name' | 'equipment'> & Partial<Pick<LibraryExercise, 'pattern' | 'ratio' | 'compound'>>

/**
 * Perfil efetivo: o que você editou na biblioteca vale; o que falta vem do palpite pelo nome.
 * O palpite não é gravado, então melhorar a tabela melhora todos os exercícios "automáticos"
 * sem nunca mexer no que você preencheu.
 */
export function exerciseProfile(e: ProfileSource): ExerciseProfile {
  const guess = guessProfile(e.id, e.name, e.equipment)
  const pattern = e.pattern ?? guess.pattern
  const ownRatio = e.ratio != null && Number.isFinite(e.ratio) && e.ratio > 0 ? e.ratio : undefined
  // Proporção adivinhada só vale se o padrão também for o adivinhado (é relativa à âncora dele).
  const ratio = ownRatio ?? (pattern === guess.pattern ? guess.ratio : null)
  return {
    pattern,
    ratio: e.equipment === 'bodyweight' ? null : ratio,
    compound: e.compound ?? guess.compound,
    auto: { pattern: e.pattern == null, ratio: ownRatio == null, compound: e.compound == null },
  }
}
