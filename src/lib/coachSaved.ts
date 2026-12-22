import { parseCoachAnalysis, type CoachAnalysis } from './coach'

/**
 * Última análise do Coach de cada lugar (pedido do dono em 22/12/2026): reabrir sem gastar a cota.
 * Fica só neste aparelho (localStorage), fora do banco e do backup: é uma cópia de leitura, nunca muda dados.
 * Chaves: "treino" (Histórico), "treino:<id do treino>", "exercicio:<id>", "periodo:week:<início>",
 * "periodo:month:<início>" e "corpo".
 */
export const COACH_SAVED_KEY = 'gymapp:coach-ultimas'
/** Quantos lugares guardar no máximo; os mais antigos saem primeiro. */
export const COACH_SAVED_MAX = 60

export interface SavedAnalysis {
  /** Quando a resposta chegou (ms) */
  at: number
  analysis: CoachAnalysis
}

export type SavedMap = Record<string, SavedAnalysis>

/** Lê o mapa guardado; qualquer coisa estranha é ignorada (nunca quebra a tela). */
export function parseSaved(raw: string | null): SavedMap {
  if (!raw) return {}
  let x: unknown
  try {
    x = JSON.parse(raw)
  } catch {
    return {}
  }
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return {}
  const out: SavedMap = {}
  for (const [key, v] of Object.entries(x as Record<string, unknown>)) {
    const item = v as Partial<SavedAnalysis> | null
    const analysis = item ? parseCoachAnalysis(item.analysis) : null
    if (analysis && typeof item?.at === 'number' && Number.isFinite(item.at)) out[key] = { at: item.at, analysis }
  }
  return out
}

/** Mapa com a análise nova no lugar `key`, mantendo só os `max` mais recentes. */
export function withSaved(map: SavedMap, key: string, item: SavedAnalysis, max = COACH_SAVED_MAX): SavedMap {
  const entries = Object.entries({ ...map, [key]: item }).sort((a, b) => b[1].at - a[1].at)
  return Object.fromEntries(entries.slice(0, max))
}

export function loadSaved(key: string): SavedAnalysis | null {
  try {
    return parseSaved(localStorage.getItem(COACH_SAVED_KEY))[key] ?? null
  } catch {
    return null
  }
}

/** Guarda a análise; se o aparelho recusar (sem espaço, modo privado), só não guarda. */
export function storeSaved(key: string, item: SavedAnalysis): void {
  try {
    const map = parseSaved(localStorage.getItem(COACH_SAVED_KEY))
    localStorage.setItem(COACH_SAVED_KEY, JSON.stringify(withSaved(map, key, item)))
  } catch {
    // sem espaço ou sem acesso: a análise continua na tela, só não fica guardada
  }
}

/** "22/12 às 21:40" (hora local). */
export function savedWhen(at: number): string {
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())}/${p(d.getMonth() + 1)} às ${p(d.getHours())}:${p(d.getMinutes())}`
}
