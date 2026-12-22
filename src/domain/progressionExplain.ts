import type { Exercise, ExerciseLog, LoadSuggestion, SuggestionSource, Workout } from '../types'
import { findPrevLog } from '../lib/progress'
import { num } from '../lib/format'
import { pct } from './dayState'
import { buildLog } from './session'
import type { SuggestContext } from './suggest'

/**
 * Explicação da progressão: transforma em palavras o que o motor de carga JÁ decidiu
 * (`suggest.ts`, `lib/progress.ts`). Este arquivo nunca decide carga: a carga mostrada sai sempre de
 * `buildLog` (o mesmo que monta o treino) e a meta é conferida com a mesma regra de `metGoal`.
 * Os testes (`progressionExplain.test.ts`) travam as duas coisas: cargas iguais às do motor e
 * `goalGap(log).met === metGoal(log)` em todos os registros de exemplo.
 */

// ---------------------------------------------------------------------------------------------
// Meta da progressão: o que é e o que faltou

/** Uma coisa que faltou para bater a meta. Séries, miniblocos e minis contam a partir de 1. */
export type GapItem =
  | { kind: 'notDone'; unit: 'série' | 'mini' | 'ativação'; n: number }
  | { kind: 'reps'; set: number; missing: number }
  | { kind: 'blockNotDone'; set: number; block: number }
  | { kind: 'blockReps'; set: number; block: number; missing: number }
  | { kind: 'rir'; got: number | null; need: number }
  | { kind: 'activation'; got: number; need: number }
  | { kind: 'mini'; n: number; got: number; need: number }
  | { kind: 'isometric' }
  | { kind: 'noSets' }

export interface GoalGap {
  met: boolean
  items: GapItem[]
}

/** O que faltou para a meta neste registro. Mesma regra de `metGoal` (lib/progress.ts), item a item. */
export function goalGap(log: ExerciseLog): GoalGap {
  const { def, sets } = log
  const items: GapItem[] = []
  switch (def.type) {
    case 'traditional':
      if (!sets.length) items.push({ kind: 'noSets' })
      sets.forEach((s, i) => {
        if (!s.done) items.push({ kind: 'notDone', unit: 'série', n: i + 1 })
        else if ((s.reps ?? 0) < def.repMax) items.push({ kind: 'reps', set: i + 1, missing: def.repMax - (s.reps ?? 0) })
      })
      break
    case 'cluster':
      if (!sets.length) items.push({ kind: 'noSets' })
      sets.forEach((s, i) => {
        if (!s.done) return void items.push({ kind: 'notDone', unit: 'série', n: i + 1 })
        const blocks = s.blocks ?? []
        blocks.forEach((ok, j) => { if (!ok) items.push({ kind: 'blockNotDone', set: i + 1, block: j + 1 }) })
        def.miniBlocks.forEach((r, j) => {
          if (blocks[j] === false) return
          const got = s.blockReps?.[j] ?? r
          if (got < r) items.push({ kind: 'blockReps', set: i + 1, block: j + 1, missing: r - got })
        })
      })
      if ((log.rir ?? -1) < def.minRir) items.push({ kind: 'rir', got: log.rir, need: def.minRir })
      break
    case 'myo': {
      const [act, ...minis] = sets
      if (!act?.done) items.push({ kind: 'notDone', unit: 'ativação', n: 1 })
      else if ((act.reps ?? 0) < def.repMax) items.push({ kind: 'activation', got: act.reps ?? 0, need: def.repMax })
      for (let i = 0; i < def.miniSets; i++) {
        const m = minis[i]
        if (!m?.done) items.push({ kind: 'notDone', unit: 'mini', n: i + 1 })
        else if ((m.reps ?? 0) < def.miniReps) items.push({ kind: 'mini', n: i + 1, got: m.reps ?? 0, need: def.miniReps })
      }
      break
    }
    case 'isometric':
      items.push({ kind: 'isometric' })
  }
  return { met: items.length === 0, items }
}

const ordF = (n: number) => `${n}ª`
const ordM = (n: number) => `${n}º`
const reps = (n: number) => `${n} rep${n > 1 ? 's' : ''}`

function itemText(it: GapItem): string {
  switch (it.kind) {
    case 'notDone':
      return it.unit === 'ativação' ? 'a ativação não foi feita' : `a ${ordF(it.n)} ${it.unit} não foi feita`
    case 'reps':
      return `${it.missing > 1 ? 'faltaram' : 'faltou'} ${reps(it.missing)} na ${ordF(it.set)} série`
    case 'blockNotDone':
      return `o ${ordM(it.block)} minibloco da ${ordF(it.set)} série não foi feito`
    case 'blockReps':
      return `${it.missing > 1 ? 'faltaram' : 'faltou'} ${reps(it.missing)} no ${ordM(it.block)} minibloco da ${ordF(it.set)} série`
    case 'rir':
      return it.got == null ? 'faltou anotar o RIR (sem ele o Cluster não sobe)' : `RIR ${it.got} (precisa de ${it.need} ou mais)`
    case 'activation':
      return `ativação com ${it.got} de ${it.need} reps`
    case 'mini':
      return `${ordF(it.n)} mini com ${it.got} de ${it.need} reps`
    case 'isometric':
      return 'isometria progride pelo tempo'
    case 'noSets':
      return 'nenhuma série registrada'
  }
}

/** Frases do que faltou, juntando o que é do mesmo tipo ("faltaram 2 reps na 2ª série e 1 na 3ª"). */
function gapPhrases(items: GapItem[]): string[] {
  const out: string[] = []
  const repItems = items.filter((i) => i.kind === 'reps')
  if (repItems.length > 2) {
    out.push(`faltaram ${reps(repItems.reduce((n, i) => n + i.missing, 0))} em ${repItems.length} séries`)
  } else if (repItems.length) {
    out.push([itemText(repItems[0]), ...repItems.slice(1).map((i) => `${i.missing} na ${ordF(i.set)}`)].join(' e '))
  }
  for (const unit of ['série', 'mini'] as const) {
    const nd = items.filter((i) => i.kind === 'notDone' && i.unit === unit) as Extract<GapItem, { kind: 'notDone' }>[]
    if (nd.length === 1) out.push(itemText(nd[0]))
    else if (nd.length > 1) out.push(`${nd.map((i) => `a ${ordF(i.n)}`).join(', ').replace(/, (a [^,]+)$/, ' e $1')} ${unit}s não foram feitas`)
  }
  for (const it of items) if (it.kind !== 'reps' && !(it.kind === 'notDone' && it.unit !== 'ativação')) out.push(itemText(it))
  return out
}

/** O que faltou, em poucas palavras (até 2 frases): "faltou 1 rep na 3ª série". Vazio se a meta foi batida. */
export function gapText(gap: GoalGap): string {
  const p = gapPhrases(gap.items)
  if (p.length <= 2) return p.join('; ')
  return `${p.slice(0, 2).join('; ')} (e mais ${p.length - 2})`
}

/** A meta do exercício em palavras: "8 reps em todas as 3 séries". */
export function goalText(def: Exercise): string {
  switch (def.type) {
    case 'cluster':
      return `todos os miniblocos (${def.miniBlocks.join('+')}) nas ${def.sets} séries, com RIR ≥ ${def.minRir}`
    case 'myo':
      return `${def.repMax} reps na ativação + ${def.miniSets} minis de ${def.miniReps}`
    case 'isometric':
      return `${def.duration} s em ${def.sets} séries (progride pelo tempo)`
    default:
      return `${def.repMax} reps em todas as ${def.sets} séries`
  }
}

/** A meta em forma curta, como se fala na academia: "3×8", "15 + 4×4". */
export function goalShort(def: Exercise): string {
  switch (def.type) {
    case 'cluster':
      return `${def.miniBlocks.join('+')} nas ${def.sets} séries com RIR ≥ ${def.minRir}`
    case 'myo':
      return `${def.repMax} + ${def.miniSets}×${def.miniReps}`
    case 'isometric':
      return `${def.sets}×${def.duration} s`
    default:
      return `${def.sets}×${def.repMax}`
  }
}

// ---------------------------------------------------------------------------------------------
// Próxima vez: o que o app vai sugerir, e por quê

/** up = vai subir · same = repete a carga · down = carga menor (volta de pausa ou check-in) · start = exercício novo · none = sem carga */
export type NextKind = 'up' | 'same' | 'down' | 'start' | 'none'

export interface NextLoad {
  exerciseId: string
  kind: NextKind
  /** Carga com que o exercício começa: a da sugestão (se você tocar) ou, sem sugestão, a já preenchida da última vez */
  load: number | null
  /** Maior carga feita da última vez */
  from: number | null
  /** Origem da sugestão do motor; null = sem botão de sugestão */
  source: SuggestionSource | null
  /** A sugestão exatamente como o treino vai trazer */
  suggestion: LoadSuggestion | null
  /** Por quê, numa frase: "Bateu 3×8 com 24 kg." */
  why: string
  /** Por quê, em poucas palavras, para listas: "bateu 3×8" */
  short: string
  /** O que faltou para a meta (quando repete por não ter batido) */
  gap?: GoalGap
}

function topLoad(log: ExerciseLog | null): number | null {
  const loads = (log?.sets ?? []).filter((s) => s.done && s.load != null).map((s) => s.load as number)
  return loads.length ? Math.max(...loads) : null
}

const sentence = (s: string) => {
  const t = s.trim()
  return t ? `${t[0].toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? '' : '.'}` : ''
}

/** Explica um registro recém-montado por `buildLog` (carga preenchida + sugestão), dado o registro da última vez. */
function explainBuilt(def: Exercise, log: ExerciseLog, prev: ExerciseLog | null): NextLoad {
  const s = log.suggestion ?? null
  const from = topLoad(prev)
  const filled = log.sets.map((x) => x.load).filter((x): x is number => x != null)
  const base = { exerciseId: def.id, from, suggestion: s, source: s?.source ?? null }

  if (def.type === 'isometric' || def.equipment === 'bodyweight')
    return {
      ...base, kind: 'none', load: null,
      why: def.type === 'isometric' ? 'Isometria: progride pelo tempo, sem sugestão de carga.' : 'Peso do corpo: progride nas reps, sem sugestão de carga.',
      short: def.type === 'isometric' ? 'progride pelo tempo' : 'peso do corpo',
    }

  if (s) {
    const kind: NextKind =
      s.source === 'progress' ? 'up'
      : s.source === 'start' || from == null ? 'start'
      : s.load > from ? 'up' : s.load < from ? 'down' : 'same'
    if (s.source === 'progress' && prev)
      return { ...base, kind, load: s.load, why: `Bateu ${goalShort(prev.def)} com ${num(from ?? s.load)} kg.`, short: `bateu ${goalShort(prev.def)}` }
    const short =
      s.source === 'return' ? 'volta de pausa'
      : s.source === 'start' ? (s.weak ? 'estimativa fraca' : 'estimativa')
      : s.dayFactor ? `check-in de hoje: ${pct(s.dayFactor)}`
      : s.light ? 'check-in de hoje: treino leve'
      : 'check-in de hoje'
    return { ...base, kind, load: s.load, why: sentence(s.reason), short }
  }

  // Sem sugestão: o treino começa com as cargas da última vez já preenchidas.
  const load = filled.length ? Math.max(...filled) : null
  if (!prev) return { ...base, kind: 'none', load: null, why: 'Primeira vez: sem exercício parecido para estimar a carga.', short: 'primeira vez' }
  if (load == null) return { ...base, kind: 'none', load: null, why: 'Sem carga anotada da última vez.', short: 'sem carga anotada' }
  const gap = goalGap(prev)
  if (gap.met)
    return { ...base, kind: 'same', load, gap, why: 'Meta batida, mas o exercício está sem incremento de carga na ficha.', short: 'sem incremento na ficha' }
  const text = gapText(gap)
  const onlyRir = gap.items.length === 1 && gap.items[0].kind === 'rir' && gap.items[0].got == null
  // "Faltou 1 rep na 3ª série para subir." quando é só falta de reps; senão "Não sobe: …"
  const why = onlyRir ? 'Faltou anotar o RIR: sem ele o Cluster não sobe.'
    : /^falt/.test(text) && !/[;(]/.test(text) ? sentence(`${text} para subir`)
    : sentence(`Não sobe: ${text}`)
  return { ...base, kind: 'same', load, gap, why, short: text }
}

/**
 * O que o app vai sugerir para este exercício no próximo treino, com o porquê.
 * Usa `buildLog`, o mesmo que monta o treino ao tocar "Começar": a carga é sempre a do motor.
 */
export function nextLoad(def: Exercise, ctx: SuggestContext): NextLoad {
  const log = buildLog(def, ctx)
  return explainBuilt(def, log, findPrevLog(ctx.sessions, def.id, ctx.excludeSessionId))
}

/** Prévia das cargas de uma ficha, bloco a bloco (nada é aplicado: o treino ainda nem começou). */
export function previewWorkout(workout: Workout, ctx: SuggestContext): NextLoad[][] {
  return workout.blocks.map((b) => b.exercises.map((def) => nextLoad(def, ctx)))
}

export type PreviewCounts = Record<NextKind, number>

export function previewCounts(preview: NextLoad[][]): PreviewCounts {
  const c: PreviewCounts = { up: 0, same: 0, down: 0, start: 0, none: 0 }
  for (const b of preview) for (const n of b) c[n.kind]++
  return c
}

/** "2 sobem · 3 repetem · 1 com carga menor" */
export function previewSummary(c: PreviewCounts): string {
  const parts: string[] = []
  if (c.up) parts.push(`${c.up} ${c.up > 1 ? 'sobem' : 'sobe'}`)
  if (c.same) parts.push(`${c.same} ${c.same > 1 ? 'repetem' : 'repete'}`)
  if (c.down) parts.push(`${c.down} com carga menor`)
  if (c.start) parts.push(`${c.start} ${c.start > 1 ? 'novos' : 'novo'}`)
  return parts.join(' · ')
}

/** Rótulo curto da carga: símbolo (decorativo), o que o VoiceOver fala antes e o número. */
export function nextLabel(n: NextLoad): { symbol: string; spoken: string; text: string } {
  const text = n.load != null ? `${num(n.load)} kg` : '—'
  switch (n.kind) {
    case 'up':
      return { symbol: '▲', spoken: 'sobe para', text }
    case 'same':
      return { symbol: '=', spoken: 'repete', text }
    case 'down':
      return { symbol: '▼', spoken: n.source === 'return' ? 'volta com' : 'hoje com', text }
    case 'start':
      return { symbol: '≈', spoken: 'começa com cerca de', text }
    case 'none':
      return { symbol: '', spoken: 'sem carga', text }
  }
}
