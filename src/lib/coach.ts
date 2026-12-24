import type { Session } from '../types'
import { finishedSessions, metGoal, sessionVolume, sideWarmup } from './progress'
import { dateLabel, duration, prescription } from './format'
import { coachFacts, setsText, type CoachFactsState } from '../domain/coachFacts'
import type { CoachKind } from '../domain/coachAnalyses'

/**
 * Análise dos treinos por IA. Os dois caminhos usam o mesmo texto (`coachContext`):
 * - `clipboardProvider`: copia o texto para colar no app do Claude (grátis, nada sai sozinho);
 * - `gymcoachProvider`: envia o texto para a API do Coach (projeto gymcoach) e recebe uma análise.
 * Nenhum dos dois muda dados do app: só aconselham (ver docs/COACH.md).
 */
export interface CoachProvider<R = string | void> {
  id: string
  /** `kind`: qual análise (sem ele ou "treino" = análise de treino, como sempre foi) */
  analyze(context: string, kind?: CoachKind): Promise<R>
}

export const clipboardProvider: CoachProvider = {
  id: 'clipboard',
  async analyze(context) {
    await navigator.clipboard.writeText(context)
  },
}

export function sessionText(s: Session): string {
  const lines: string[] = []
  const time = s.finishedAt ? ` · ${duration(s.finishedAt - s.startedAt)}` : ''
  lines.push(`## ${s.workoutName} — ${dateLabel(s.startedAt)}${time} · volume ${sessionVolume(s)} kg`)
  for (const b of s.blocks) {
    const ss = b.exercises.length > 1
    b.exercises.forEach((e, i) => {
      const tag = ss ? `[Supersérie ${String.fromCharCode(65 + i)}] ` : ''
      const rir = e.rir != null ? ` · RIR ${e.rir === 3 ? '3+' : e.rir}` : ''
      const goal = metGoal(e) ? ' · ✅ meta batida' : ''
      const note = e.def.note ? ` · nota: ${e.def.note}` : ''
      const warm = sideWarmup(s, b, e.exerciseId) ? ' [aquecimento]' : ''
      lines.push(`- ${tag}${e.def.name}${warm} (${prescription(e.def)}): ${setsText(e) || 'não feito'}${rir}${goal}${note}`)
    })
  }
  return lines.join('\n')
}

/**
 * Texto dos treinos para a IA: pedido, fatos calculados pelo app (src/domain/coachFacts.ts),
 * treino em foco e os anteriores. `now` vem de quem chama (no toque do botão, nunca no render).
 */
export function coachContext(state: CoachFactsState, focus: Session | undefined, now: number, count = 6): string {
  const recent = finishedSessions(state.sessions).slice(0, count)
  const head =
    'Sou praticante de musculação focado em hipertrofia (Cluster Sets, Superséries Antagonistas e Myo-Reps). ' +
    'Halteres: carga de 1 halter. RIR anotado só uma vez, depois da última série. ' +
    'Analise meu treino, aponte onde subir ou manter carga e qualquer sinal de estagnação.'
  const parts = [head, '', coachFacts(state, focus, now), '']
  if (focus) parts.push('# Treino de hoje', sessionText(focus), '')
  const others = recent.filter((s) => s.id !== focus?.id)
  if (others.length) parts.push('# Treinos anteriores', ...others.map(sessionText))
  return parts.join('\n')
}

// ---------------------------------------------------------------------------------------------
// Coach (IA): API do projeto gymcoach (POST /v1/analise). Contrato em docs/COACH.md.

export type CoachAction = 'subir' | 'manter' | 'reduzir'

export interface CoachExercise {
  nome: string
  acao: CoachAction
  motivo: string
}

export interface CoachAnalysis {
  resumo: string
  exercicios: CoachExercise[]
  alertas: string[]
}

export interface CoachConfig {
  url: string
  token: string
}

/**
 * Endereço e token ficam no localStorage deste aparelho, FORA do estado do app:
 * não entram no backup (JSON ou ZIP) nem mudam o formato dos dados.
 */
export const COACH_CONFIG_KEY = 'gymapp:coach'
/** Avisa as telas abertas quando a configuração muda. */
export const COACH_CONFIG_EVENT = 'gymapp:coach-config'

/** Tempo máximo de espera: o modelo costuma levar de 5 a 30 s. */
export const COACH_TIMEOUT_MS = 90_000

/** Endereço completo de /v1/analise a partir do que foi digitado, ou null se não for https. */
export function coachEndpoint(raw: string): string | null {
  let u: URL
  try {
    u = new URL(raw.trim())
  } catch {
    return null
  }
  if (u.protocol !== 'https:' || u.username || u.password) return null
  const path = u.pathname.replace(/\/+$/, '')
  u.pathname = path.endsWith('/v1/analise') ? path : `${path}/v1/analise`
  u.search = ''
  u.hash = ''
  return u.toString()
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storage(): KeyValue | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function parseCoachConfig(raw: string | null): CoachConfig | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<CoachConfig>
    if (typeof v.url !== 'string' || typeof v.token !== 'string' || !v.token || !coachEndpoint(v.url)) return null
    return { url: v.url, token: v.token }
  } catch {
    return null
  }
}

export function readCoachConfig(store: KeyValue | null = storage()): CoachConfig | null {
  try {
    return parseCoachConfig(store?.getItem(COACH_CONFIG_KEY) ?? null)
  } catch {
    return null
  }
}

/** Grava (ou apaga, com null) a configuração. Retorna false se o aparelho não deixou gravar. */
export function saveCoachConfig(cfg: CoachConfig | null, store: KeyValue | null = storage()): boolean {
  try {
    if (!store) return false
    if (cfg) store.setItem(COACH_CONFIG_KEY, JSON.stringify({ url: cfg.url.trim(), token: cfg.token.trim() }))
    else store.removeItem(COACH_CONFIG_KEY)
  } catch {
    return false
  }
  globalThis.dispatchEvent?.(new Event(COACH_CONFIG_EVENT))
  return true
}

export type CoachErrorKind =
  | 'offline'
  | 'network'
  | 'timeout'
  | 'auth'
  | 'limit'
  | 'quota'
  | 'forbidden'
  | 'too_large'
  | 'server'
  | 'invalid'
  | 'bad_request'

export const COACH_ERROR_TEXT: Record<CoachErrorKind, string> = {
  offline: 'Sem internet. Conecte-se e tente de novo.',
  network: 'Não foi possível falar com o Coach. Confira o endereço em Ajustes › Coach (IA) e a internet.',
  timeout: 'O Coach demorou demais para responder. Tente de novo em instantes.',
  auth: 'Token errado. Confira em Ajustes › Coach (IA).',
  limit: 'Limite de análises do dia atingido. Volta à meia-noite.',
  quota: 'A cota grátis de IA acabou. O Coach volta em até 24 horas.',
  forbidden: 'O Coach recusou o pedido deste site.',
  too_large: 'Texto dos treinos grande demais para o Coach.',
  server: 'O Coach não conseguiu responder agora. Tente de novo em instantes.',
  invalid: 'O Coach respondeu num formato inesperado. Tente de novo.',
  bad_request: 'O Coach não aceitou o texto desta análise. Atualize o app (Ajustes) e tente de novo.',
}

export class CoachError extends Error {
  readonly kind: CoachErrorKind
  constructor(kind: CoachErrorKind, detail?: string) {
    super(detail ?? COACH_ERROR_TEXT[kind])
    this.name = 'CoachError'
    this.kind = kind
  }
}

const ACTIONS: readonly CoachAction[] = ['subir', 'manter', 'reduzir']

/** Confere a resposta da API: só aceita o formato combinado (o app nunca mostra lixo). */
export function parseCoachAnalysis(x: unknown): CoachAnalysis | null {
  if (typeof x !== 'object' || x === null) return null
  const r = x as Record<string, unknown>
  if (typeof r.resumo !== 'string' || !Array.isArray(r.exercicios) || !Array.isArray(r.alertas)) return null
  const exercicios: CoachExercise[] = []
  for (const e of r.exercicios as unknown[]) {
    const v = e as Partial<CoachExercise> | null
    if (!v || typeof v.nome !== 'string' || typeof v.motivo !== 'string' || !ACTIONS.includes(v.acao as CoachAction)) return null
    exercicios.push({ nome: v.nome, acao: v.acao as CoachAction, motivo: v.motivo })
  }
  if (!(r.alertas as unknown[]).every((a) => typeof a === 'string')) return null
  return { resumo: r.resumo, exercicios, alertas: r.alertas as string[] }
}

const isOffline = () => globalThis.navigator?.onLine === false

/** O `codigo` do corpo de erro da API (`{ erro, codigo }`), se houver. */
async function errorCode(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as { codigo?: unknown } | null
    return typeof body?.codigo === 'string' ? body.codigo : null
  } catch {
    return null
  }
}

function kindForStatus(status: number): CoachErrorKind {
  if (status === 401) return 'auth'
  if (status === 429) return 'limit'
  if (status === 403) return 'forbidden'
  if (status === 413) return 'too_large'
  if (status === 400) return 'bad_request'
  return 'server'
}

/**
 * Corpo do pedido (docs/COACH.md, gymcoach/docs/CONTRATO-TIPOS.md). A análise de treino vai só com `contexto`,
 * exatamente como antes; as análises novas levam também o `tipo`.
 */
export function coachRequestBody(context: string, kind: CoachKind = 'treino'): string {
  return JSON.stringify(kind === 'treino' ? { contexto: context } : { contexto: context, tipo: kind })
}

/** Envia o texto para a API do Coach. Só lê: a resposta nunca muda dados do app. */
export function gymcoachProvider(cfg: CoachConfig, fetchFn: typeof fetch = (...a) => fetch(...a)): CoachProvider<CoachAnalysis> {
  return {
    id: 'gymcoach',
    async analyze(context, kind = 'treino') {
      const endpoint = coachEndpoint(cfg.url)
      if (!endpoint) throw new CoachError('network')
      if (isOffline()) throw new CoachError('offline')
      let res: Response
      try {
        res = await fetchFn(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` },
          body: coachRequestBody(context, kind),
          signal: AbortSignal.timeout(COACH_TIMEOUT_MS),
          cache: 'no-store',
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        })
      } catch (e) {
        if ((e as Error).name === 'TimeoutError') throw new CoachError('timeout')
        throw new CoachError(isOffline() ? 'offline' : 'network')
      }
      if (!res.ok) {
        // A cota grátis de IA da Cloudflare acabou: a API avisa com o código `cota_da_ia`
        if (res.status === 503 && (await errorCode(res)) === 'cota_da_ia') throw new CoachError('quota')
        throw new CoachError(kindForStatus(res.status))
      }
      let body: unknown
      try {
        body = await res.json()
      } catch {
        throw new CoachError('invalid')
      }
      const analysis = parseCoachAnalysis(body)
      if (!analysis) throw new CoachError('invalid')
      return analysis
    },
  }
}
