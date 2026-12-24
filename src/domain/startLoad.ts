import type { Equipment, Exercise, ExerciseLog, LoadSuggestion } from '../types'
import { e1rm, finishedSessions, setReps, sideWarmup } from '../lib/progress'
import { exerciseProfile, type ExerciseProfile } from './library'
import type { SuggestContext } from './suggest'

/**
 * Carga inicial de um exercício novo (sem histórico), a partir de exercícios parecidos.
 * Especificação, tabela e fontes: docs/CARGA-INICIAL.md.
 *
 * Passos:
 *   1. perfil do exercício novo (padrão de movimento, proporção, multiarticular/isolado);
 *   2. fontes: 1RM estimado recente (melhor dos 3 últimos registros, nos últimos 90 dias)
 *      de exercícios do MESMO padrão — nunca cruza padrões;
 *   3. 1RM do novo = 1RM da fonte × (proporção do novo ÷ proporção da fonte) × desconto,
 *      ou × a SUA proporção real, se você já tem histórico nos dois;
 *   4. carga de trabalho para sobrar 2–3 reps: Epley invertido com (topo da faixa + 2) reps,
 *      arredondada PARA BAIXO no incremento do exercício.
 */

const DAY = 86_400_000
/** Só conta o que você levantou nos últimos 90 dias. */
export const START_WINDOW_DAYS = 90
/** Melhor 1RM estimado entre os 3 últimos registros de cada fonte. */
const LAST_LOGS = 3
/** Reps "de sobra" na primeira sessão (mira RIR 2–3). */
export const START_RIR_MARGIN = 2

/**
 * Desconto por direção (heurística de treinador, docs/CARGA-INICIAL.md):
 * personal = sua proporção real; down = multiarticular → isolado; same = mesmo tipo;
 * up = isolado → multiarticular (só sem outra fonte).
 */
export const START_FACTOR = { personal: 1, down: 0.9, same: 0.85, up: 0.7 } as const
export type StartCategory = keyof typeof START_FACTOR
/** Da categoria mais confiável para a menos. */
const CATEGORY_ORDER: StartCategory[] = ['personal', 'down', 'same', 'up']

/** Equipamentos cuja carga depende da marca (alavanca, polias, peso do carrinho). */
const BRAND_DEPENDENT: Equipment[] = ['machine', 'legpress', 'cable']

interface Point {
  t: number
  v: number
}

interface SourceInfo {
  id: string
  name: string
  equipment: Equipment
  points: Point[]
}

/** 1RM estimado (Epley) de um registro: melhor série válida. Myo-Reps: só a ativação. */
export function logE1rm(log: ExerciseLog): number | null {
  const def = log.def
  if (!def || def.type === 'isometric' || def.equipment === 'bodyweight') return null
  const sets = (def.type === 'myo' ? log.sets.slice(0, 1) : log.sets).filter((s) => s.done && s.load != null && s.load > 0)
  let best = 0
  for (const s of sets) {
    const reps = setReps(s, def)
    if (reps > 0) best = Math.max(best, e1rm(s.load as number, reps))
  }
  return best > 0 ? best : null
}

/** Reps usadas no Epley invertido: topo da faixa + 2. Cluster: soma dos miniblocos + 2. */
export function startReps(def: Exercise): number {
  const top = def.type === 'cluster' ? def.miniBlocks.reduce((a, b) => a + b, 0) : def.repMax
  return Math.max(1, top) + START_RIR_MARGIN
}

/** Arredonda para BAIXO no incremento do exercício (ex: 2, 2,5 ou 5 kg). */
export function roundDownTo(load: number, increment: number): number {
  const step = increment > 0 ? increment : 1
  return Math.round(Math.floor(load / step + 1e-9) * step * 100) / 100
}

/** Histórico por exercício (mais recente primeiro), só treinos finalizados até `now`. */
function historyById(ctx: SuggestContext): Map<string, SourceInfo> {
  const map = new Map<string, SourceInfo>()
  for (const s of finishedSessions(ctx.sessions)) {
    if (s.id === ctx.excludeSessionId || s.startedAt > ctx.now) continue
    for (const b of s.blocks)
      for (const log of b.exercises) {
        const v = logE1rm(log)
        if (v == null || sideWarmup(s, b, log.exerciseId)) continue
        let info = map.get(log.exerciseId)
        if (!info) {
          // nome e equipamento do registro mais recente; a biblioteca, se tiver, vale mais (abaixo)
          info = { id: log.exerciseId, name: log.def.name, equipment: log.def.equipment, points: [] }
          map.set(log.exerciseId, info)
        }
        info.points.push({ t: s.startedAt, v })
      }
  }
  return map
}

const best = (pts: Point[]) => Math.max(...pts.map((p) => p.v))

/** 1RM recente: melhor dos 3 últimos registros dentro da janela de 90 dias. */
function recentE1rm(points: Point[], now: number): number | null {
  const recent = points.filter((p) => p.t >= now - START_WINDOW_DAYS * DAY).slice(0, LAST_LOGS)
  return recent.length ? best(recent) : null
}

/**
 * Sua proporção real entre dois exercícios (1RM do alvo ÷ 1RM da fonte), medida na mesma época:
 * os 3 últimos registros do alvo e os 3 registros da fonte mais próximos deles (até 90 dias).
 */
export function personalRatio(source: Point[], target: Point[]): number | null {
  if (!target.length || !source.length) return null
  const tgt = target.slice(0, LAST_LOGS)
  const tT = tgt[0].t
  const near = source
    .filter((p) => Math.abs(p.t - tT) <= START_WINDOW_DAYS * DAY)
    .sort((a, b) => Math.abs(a.t - tT) - Math.abs(b.t - tT))
    .slice(0, LAST_LOGS)
  if (!near.length) return null
  return best(tgt) / best(near)
}

interface Candidate {
  category: StartCategory
  oneRm: number
  source: SourceInfo
  sourceOneRm: number
  weak: boolean
  /** Fonte e alvo em equipamentos diferentes, e um deles depende da marca */
  brandGap: boolean
}

function categoryOf(src: ExerciseProfile, tgt: ExerciseProfile): Exclude<StartCategory, 'personal'> {
  if (src.compound === tgt.compound) return 'same'
  return src.compound ? 'down' : 'up'
}

const kg = (x: number) => `${Math.round(x)} kg`

function reasonOf(c: Candidate): string {
  const base = `Baseado em ${c.source.name}, 1RM est. ${kg(c.sourceOneRm)}`
  if (c.category === 'personal') return `${base}, e na sua proporção real entre os dois.`
  if (c.category === 'up') return `${base} (isolado); desconto grande.`
  if (c.brandGap) return `${base}; máquinas variam, comece leve.`
  return `${base}; estimativa conservadora.`
}

export function suggestStartLoad(def: Exercise, ctx: SuggestContext): LoadSuggestion | null {
  if (def.type === 'isometric' || def.equipment === 'bodyweight') return null
  const lib = new Map(ctx.library.map((e) => [e.id, e]))
  const own = lib.get(def.id)
  const target = exerciseProfile({ ...own, id: def.id, name: def.name, equipment: def.equipment })
  if (target.ratio == null) return null

  const history = historyById(ctx)
  const targetPoints = history.get(def.id)?.points ?? []
  const candidates: Candidate[] = []
  for (const info of history.values()) {
    if (info.id === def.id) continue
    const entry = lib.get(info.id)
    if (entry) {
      info.name = entry.name
      info.equipment = entry.equipment
    }
    if (info.equipment === 'bodyweight') continue
    const recent = recentE1rm(info.points, ctx.now)
    if (recent == null) continue
    const src = exerciseProfile({ ...entry, id: info.id, name: info.name, equipment: info.equipment })
    if (src.pattern !== target.pattern) continue // nunca cruza padrões
    const brandGap = info.equipment !== def.equipment && (BRAND_DEPENDENT.includes(info.equipment) || BRAND_DEPENDENT.includes(def.equipment))
    const mine = personalRatio(info.points, targetPoints)
    if (mine != null) {
      candidates.push({ category: 'personal', oneRm: recent * mine, source: info, sourceOneRm: recent, weak: false, brandGap })
      continue
    }
    if (src.ratio == null) continue
    const category = categoryOf(src, target)
    const oneRm = recent * (target.ratio / src.ratio) * START_FACTOR[category]
    candidates.push({ category, oneRm, source: info, sourceOneRm: recent, weak: category === 'up' || brandGap, brandGap })
  }
  // Melhor categoria disponível; dentro dela, a estimativa mais conservadora.
  const category = CATEGORY_ORDER.find((c) => candidates.some((x) => x.category === c))
  if (!category) return null
  const pick = candidates.filter((x) => x.category === category).reduce((a, b) => (b.oneRm < a.oneRm ? b : a))

  const load = roundDownTo(pick.oneRm / (1 + startReps(def) / 30), def.increment)
  if (!(load > 0)) return null
  return {
    load,
    source: 'start',
    reason: reasonOf(pick),
    ...(pick.weak ? { weak: true } : {}),
  }
}
