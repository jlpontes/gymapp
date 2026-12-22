import type { TimerState } from '../types'
import { coachEndpoint, type CoachConfig } from './coach'

/**
 * Aviso de fim do descanso com o app fechado (iPhone bloqueado ou outro app na frente).
 * O iOS congela o app e o bipe não sai; então, se você ligar a opção em Ajustes › Timer, o app pede ao
 * Worker do Coach (gymcoach, rotas /v1/timer) para mandar a notificação "Descanso acabou" na hora do fim.
 * Contrato no gymcoach/README.md; explicação em docs/IOS.md ("Aviso com o app fechado").
 *
 * Regras (aprovadas pelo dono em 21/12/2026):
 * - só com a opção ligada e o Coach configurado; nada de dados do treino: só o horário do fim;
 * - "dispara e esquece": o treino nunca espera a rede, nenhum erro aparece no meio da série;
 * - app na tela no fim: o bipe do app toca e o aviso é cancelado antes (nada toca duas vezes).
 */

/** Opção ligada + a inscrição de push deste iPhone. Só no localStorage, fora do estado e do backup (como o token). */
export const TIMER_PUSH_KEY = 'gymapp:aviso-fechado'
/** Avisa as telas abertas quando a opção ou o resultado da última tentativa mudam. */
export const TIMER_PUSH_EVENT = 'gymapp:aviso-fechado'

/** Tempo máximo de cada pedido: curto, para não segurar nada (o Worker responde em milissegundos). */
export const TIMER_PUSH_TIMEOUT_MS = 5_000
/** Ligar a opção (buscar a chave do servidor): um pouco mais de folga, você está esperando em Ajustes. */
export const TIMER_PUSH_SETUP_TIMEOUT_MS = 10_000
/** App na tela: cancela o aviso quando faltam 5 s (o bipe 3-2-1 do app começa logo depois). */
export const CANCEL_BEFORE_END_MS = 5_000
/** App indo para o segundo plano: só vale agendar se ainda faltar mais que isso. */
export const MIN_LEAD_MS = 2_000
/** Descansos mais curtos que isso não ganham aviso (a micropausa do Myo-Reps tem 15 s). */
export const MIN_REST_S = 20
/** Voltou ao app mais de 3 s depois do fim, com o aviso ligado: a notificação já avisou, o bipe atrasado só confunde. */
export const LATE_FINISH_MS = 3_000

/** O mesmo que `PushSubscription.toJSON()` (só o que o servidor precisa). */
export interface PushSubscriptionData {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

export interface TimerPushConfig {
  inscricao: PushSubscriptionData
  /** Quando a última tentativa de falar com o servidor falhou (ausente = deu certo). Mostrado discretamente em Ajustes. */
  falhouEm?: number
}

type KeyValue = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

function storage(): KeyValue | null {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function parseSubscription(x: unknown): PushSubscriptionData | null {
  const v = x as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null
  if (typeof v !== 'object' || v === null || typeof v.endpoint !== 'string' || !v.endpoint.startsWith('https://')) return null
  const { p256dh, auth } = v.keys ?? {}
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || !p256dh || !auth) return null
  return { endpoint: v.endpoint, keys: { p256dh, auth } }
}

export function parseTimerPushConfig(raw: string | null): TimerPushConfig | null {
  if (!raw) return null
  try {
    const v = JSON.parse(raw) as Partial<TimerPushConfig>
    const inscricao = parseSubscription(v.inscricao)
    if (!inscricao) return null
    return typeof v.falhouEm === 'number' ? { inscricao, falhouEm: v.falhouEm } : { inscricao }
  } catch {
    return null
  }
}

export function readTimerPushConfig(store: KeyValue | null = storage()): TimerPushConfig | null {
  try {
    return parseTimerPushConfig(store?.getItem(TIMER_PUSH_KEY) ?? null)
  } catch {
    return null
  }
}

/** Grava (ou apaga, com null). Retorna false se o aparelho não deixou gravar. */
export function saveTimerPushConfig(cfg: TimerPushConfig | null, store: KeyValue | null = storage()): boolean {
  try {
    if (!store) return false
    if (cfg) store.setItem(TIMER_PUSH_KEY, JSON.stringify(cfg))
    else store.removeItem(TIMER_PUSH_KEY)
  } catch {
    return false
  }
  globalThis.dispatchEvent?.(new Event(TIMER_PUSH_EVENT))
  return true
}

/** Anota se a última tentativa deu certo. Só grava quando muda (não escreve a cada descanso). */
export function recordTimerPushResult(ok: boolean, now: number, store: KeyValue | null = storage()) {
  const cfg = readTimerPushConfig(store)
  if (!cfg) return
  if (ok && cfg.falhouEm === undefined) return
  if (!ok && cfg.falhouEm !== undefined) return
  saveTimerPushConfig(ok ? { inscricao: cfg.inscricao } : { ...cfg, falhouEm: now }, store)
}

/** Endereço das rotas do timer no mesmo Worker do Coach (`…/v1/analise` → `…/v1/timer`). */
export function timerEndpoint(coachUrl: string, path: '' | '/chave' | '/inscricao' = ''): string | null {
  const analise = coachEndpoint(coachUrl)
  if (!analise) return null
  return analise.replace(/\/v1\/analise$/, `/v1/timer${path}`)
}

// ---------------------------------------------------------------------------------------------
// Quando agendar e quando cancelar (função pura)

export interface PushInput {
  /** Opção ligada e Coach configurado */
  enabled: boolean
  timer: Pick<TimerState, 'endAt' | 'kind' | 'total'> | null
  /** App na tela (document.visibilityState === 'visible') */
  visible: boolean
  now: number
  /** Fim do descanso que o servidor tem marcado (pelo que este app pediu), ou null */
  scheduled: number | null
  /** O atalho GymTimer abre sozinho neste descanso: o Timer do relógio já avisa */
  shortcutAuto: boolean
}

export type PushRequest = { method: 'PUT' | 'DELETE'; fimEm: number }

export interface PushStep {
  /** O que fica marcado no servidor depois deste passo */
  scheduled: number | null
  /** O pedido a fazer agora (null = nada) */
  request: PushRequest | null
}

/** Horário do fim que deve ficar marcado no servidor agora, ou null (nenhum aviso). */
export function wantedEnd(i: Omit<PushInput, 'scheduled'>): number | null {
  const t = i.timer
  // Só descanso: a micropausa do Myo é curta e a isometria você faz com o app na mão (o texto do aviso é "Descanso acabou")
  if (!i.enabled || !t || t.kind !== 'rest' || t.total < MIN_REST_S || i.shortcutAuto) return null
  const left = t.endAt - i.now
  // App na tela nos últimos 5 s: quem avisa é o bipe do app
  return left > (i.visible ? CANCEL_BEFORE_END_MS : MIN_LEAD_MS) ? t.endAt : null
}

/**
 * O próximo passo: agendar (PUT, também ao ajustar −15/+15), cancelar (DELETE) ou nada.
 * - Pular, finalizar, descartar ou app na tela a 5 s do fim → cancela.
 * - O descanso já acabou → não pede nada (o aviso já foi ou não vai mais).
 * - Opção desligada ou sem Coach → não pede nada (desligar já apaga a inscrição no servidor).
 */
export function pushPlan(i: PushInput): PushStep {
  const want = wantedEnd(i)
  if (want === i.scheduled) return { scheduled: want, request: null }
  if (want !== null) return { scheduled: want, request: { method: 'PUT', fimEm: want } }
  if (!i.enabled || i.scheduled === null || i.scheduled <= i.now) return { scheduled: null, request: null }
  return { scheduled: null, request: { method: 'DELETE', fimEm: i.scheduled } }
}

/** Número de ordem crescente (o servidor ignora um pedido mais velho que chegou atrasado). */
export function nextSeq(last: number, now: number): number {
  return Math.max(last + 1, Math.floor(now))
}

/** Com o aviso ligado, o bipe do fim não toca se o app só percebeu o fim muito depois (voltou do segundo plano). */
export function lateFinish(endAt: number, now: number): boolean {
  return now - endAt > LATE_FINISH_MS
}

// ---------------------------------------------------------------------------------------------
// Rede: dispara e esquece

type FetchFn = typeof fetch
const defaultFetch: FetchFn = (...a) => fetch(...a)
const isOffline = () => globalThis.navigator?.onLine === false

function baseInit(coach: CoachConfig, timeoutMs: number): RequestInit {
  return {
    headers: { Authorization: `Bearer ${coach.token}` },
    signal: AbortSignal.timeout(timeoutMs),
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
  }
}

/**
 * Manda um pedido de agendar/cancelar. Nunca lança e nunca é esperado pelo treino.
 * `keepalive`: o pedido continua mesmo se o iPhone congelar o app logo depois (indo para o segundo plano).
 * O `fetch` é chamado já (sem `await` antes), para sair antes do congelamento.
 */
export function sendTimerRequest(
  req: PushRequest,
  ctx: { coach: CoachConfig; inscricao: PushSubscriptionData; seq: number; keepalive?: boolean; fetchFn?: FetchFn },
): Promise<boolean> {
  const url = timerEndpoint(ctx.coach.url)
  if (!url || isOffline()) return Promise.resolve(false)
  const body = req.method === 'PUT' ? { inscricao: ctx.inscricao, fimEm: req.fimEm, seq: ctx.seq } : { fimEm: req.fimEm, seq: ctx.seq }
  const init = baseInit(ctx.coach, TIMER_PUSH_TIMEOUT_MS)
  try {
    return (ctx.fetchFn ?? defaultFetch)(url, {
      ...init,
      method: req.method,
      headers: { ...(init.headers as Record<string, string>), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(ctx.keepalive ? { keepalive: true } : {}),
    }).then(
      (res) => res.ok,
      () => false,
    )
  } catch {
    return Promise.resolve(false)
  }
}

/**
 * Guarda o que está marcado no servidor e o número de ordem, e faz o pedido que `pushPlan` mandar.
 * Marca como feito mesmo que o pedido falhe: sem rede, não fica repetindo a cada segundo.
 */
export function createTimerPushSync(deps: { fetchFn?: FetchFn; store?: KeyValue | null; onResult?: (ok: boolean) => void } = {}) {
  let scheduled: number | null = null
  let seq = 0
  return {
    get scheduled() {
      return scheduled
    },
    sync(i: Omit<PushInput, 'scheduled' | 'enabled'> & { coach: CoachConfig | null; config: TimerPushConfig | null }): PushRequest | null {
      const enabled = !!i.coach && !!i.config
      const step = pushPlan({ ...i, enabled, scheduled })
      scheduled = step.scheduled
      if (!step.request || !i.coach || !i.config) return null
      seq = nextSeq(seq, i.now)
      const store = deps.store === undefined ? storage() : deps.store
      void sendTimerRequest(step.request, {
        coach: i.coach,
        inscricao: i.config.inscricao,
        seq,
        keepalive: !i.visible,
        fetchFn: deps.fetchFn,
      }).then((ok) => {
        recordTimerPushResult(ok, i.now, store)
        deps.onResult?.(ok)
      })
      return step.request
    },
  }
}

// ---------------------------------------------------------------------------------------------
// Ligar e desligar (Ajustes › Timer)

export type TimerPushSetupError = 'unsupported' | 'denied' | 'offline' | 'network' | 'auth' | 'server' | 'subscribe'

export const TIMER_PUSH_ERROR_TEXT: Record<TimerPushSetupError, string> = {
  unsupported: 'Este navegador não recebe notificações. No iPhone, abra o GymApp pelo ícone da Tela de Início (iOS 16.4 ou mais novo).',
  denied: 'As notificações do GymApp estão desligadas. Ligue em Ajustes do iPhone › Notificações › GymApp e tente de novo.',
  offline: 'Sem internet. Conecte-se e tente de novo.',
  network: 'Não foi possível falar com o Coach. Confira o endereço em Ajustes › Coach (IA) e a internet.',
  auth: 'Token errado. Confira em Ajustes › Coach (IA).',
  server: 'O Coach não conseguiu responder agora. Tente de novo em instantes.',
  subscribe: 'O iPhone não deixou ligar as notificações agora. Tente de novo.',
}

export class TimerPushError extends Error {
  readonly kind: TimerPushSetupError
  constructor(kind: TimerPushSetupError) {
    super(TIMER_PUSH_ERROR_TEXT[kind])
    this.name = 'TimerPushError'
    this.kind = kind
  }
}

/** O que o app usa do navegador para ligar o aviso (dá para simular nos testes). */
export interface PushPlatform {
  permission(): NotificationPermission
  requestPermission(): Promise<NotificationPermission>
  /** O registro do service worker (null se não houver em pouco tempo). */
  registration(): Promise<Pick<ServiceWorkerRegistration, 'pushManager'> | null>
}

/** Este navegador recebe push? (no iPhone: só o app da Tela de Início, iOS 16.4+) */
export function pushSupported(g: typeof globalThis = globalThis): boolean {
  return !!g.navigator?.serviceWorker && 'PushManager' in g && 'Notification' in g
}

/** Aberto pelo ícone da Tela de Início (e não numa aba do Safari)? */
export function isStandalone(g: typeof globalThis = globalThis): boolean {
  try {
    return !!(g.navigator as Navigator & { standalone?: boolean })?.standalone || !!g.matchMedia?.('(display-mode: standalone)').matches
  } catch {
    return false
  }
}

export function browserPushPlatform(): PushPlatform {
  return {
    permission: () => Notification.permission,
    requestPermission: () => Notification.requestPermission(),
    registration: () =>
      Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((ok) => setTimeout(() => ok(null), TIMER_PUSH_SETUP_TIMEOUT_MS)),
      ]),
  }
}

export function base64urlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  const out = new Uint8Array(new ArrayBuffer(bin.length))
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function sameKey(a: ArrayBuffer | null | undefined, b: Uint8Array): boolean {
  if (!a) return false
  const x = new Uint8Array(a)
  return x.length === b.length && x.every((v, i) => v === b[i])
}

function setupError(status: number): TimerPushError {
  return new TimerPushError(status === 401 ? 'auth' : status === 403 || status === 404 ? 'network' : 'server')
}

/** A chave pública do servidor (`GET /v1/timer/chave`), para o iPhone se inscrever. */
export async function fetchServerKey(coach: CoachConfig, fetchFn: FetchFn = defaultFetch): Promise<string> {
  const url = timerEndpoint(coach.url, '/chave')
  if (!url) throw new TimerPushError('network')
  if (isOffline()) throw new TimerPushError('offline')
  let res: Response
  try {
    res = await fetchFn(url, { ...baseInit(coach, TIMER_PUSH_SETUP_TIMEOUT_MS), method: 'GET' })
  } catch {
    throw new TimerPushError(isOffline() ? 'offline' : 'network')
  }
  if (!res.ok) throw setupError(res.status)
  try {
    const body = (await res.json()) as { chavePublica?: unknown }
    if (typeof body.chavePublica === 'string' && /^[A-Za-z0-9_-]{80,100}$/.test(body.chavePublica)) return body.chavePublica
  } catch {
    /* cai no erro abaixo */
  }
  throw new TimerPushError('server')
}

/**
 * Liga o aviso. Chame direto do toque (o iOS só pergunta "Permitir notificações?" dentro de um toque):
 * pede a permissão PRIMEIRO, depois busca a chave do servidor e inscreve o iPhone.
 * Guarda a inscrição no localStorage (fora do backup). Lança `TimerPushError` com a mensagem para Ajustes.
 */
export async function enableTimerPush(
  coach: CoachConfig,
  platform: PushPlatform,
  deps: { fetchFn?: FetchFn; store?: KeyValue | null } = {},
): Promise<TimerPushConfig> {
  let permission = platform.permission()
  if (permission === 'default') permission = await platform.requestPermission()
  if (permission !== 'granted') throw new TimerPushError('denied')
  const reg = await platform.registration()
  if (!reg) throw new TimerPushError('unsupported')
  const key = base64urlToBytes(await fetchServerKey(coach, deps.fetchFn))
  let sub: PushSubscription | null
  try {
    sub = await reg.pushManager.getSubscription()
    // Inscrição antiga com outra chave do servidor: o servidor não conseguiria assinar o aviso
    if (sub && !sameKey(sub.options?.applicationServerKey, key)) {
      await sub.unsubscribe()
      sub = null
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  } catch {
    throw new TimerPushError(platform.permission() === 'denied' ? 'denied' : 'subscribe')
  }
  const inscricao = parseSubscription(sub.toJSON())
  if (!inscricao) throw new TimerPushError('subscribe')
  const cfg = { inscricao }
  if (!saveTimerPushConfig(cfg, deps.store === undefined ? storage() : deps.store)) throw new TimerPushError('unsupported')
  return cfg
}

/**
 * Desliga o aviso: apaga a inscrição no servidor (`DELETE /v1/timer/inscricao`), cancela a inscrição no iPhone
 * e esquece a opção. Desliga mesmo sem internet (o servidor perde a inscrição quando a Apple disser que ela não vale mais).
 */
export async function disableTimerPush(
  coach: CoachConfig | null,
  platform: Pick<PushPlatform, 'registration'> | null,
  deps: { fetchFn?: FetchFn; store?: KeyValue | null } = {},
): Promise<void> {
  saveTimerPushConfig(null, deps.store === undefined ? storage() : deps.store)
  const url = coach && timerEndpoint(coach.url, '/inscricao')
  const forget =
    url && !isOffline()
      ? (deps.fetchFn ?? defaultFetch)(url, { ...baseInit(coach, TIMER_PUSH_TIMEOUT_MS), method: 'DELETE' }).catch(() => null)
      : Promise.resolve(null)
  const unsubscribe = (async () => {
    try {
      const sub = await (await platform?.registration())?.pushManager.getSubscription()
      await sub?.unsubscribe()
    } catch {
      /* já não havia inscrição */
    }
  })()
  await Promise.all([forget, unsubscribe])
}

/**
 * Ao abrir o app: confere se a inscrição guardada ainda é a do iPhone (a Apple pode trocar).
 * Trocou: guarda a nova. Sumiu (notificações desligadas no iPhone): anota a falha para Ajustes avisar.
 */
export async function refreshSubscription(
  platform: Pick<PushPlatform, 'registration'>,
  now: number,
  store: KeyValue | null = storage(),
): Promise<void> {
  const cfg = readTimerPushConfig(store)
  if (!cfg) return
  try {
    const sub = await (await platform.registration())?.pushManager.getSubscription()
    const current = sub ? parseSubscription(sub.toJSON()) : null
    if (!current) recordTimerPushResult(false, now, store)
    else if (current.endpoint !== cfg.inscricao.endpoint || current.keys.p256dh !== cfg.inscricao.keys.p256dh) {
      saveTimerPushConfig({ ...cfg, inscricao: current }, store)
    }
  } catch {
    /* sem service worker agora: confere na próxima abertura */
  }
}

/** "Testar aviso": marca um aviso para daqui a 10 s (dá tempo de bloquear o iPhone). */
export const TEST_DELAY_MS = 10_000

export function testTimerPush(coach: CoachConfig, config: TimerPushConfig, now: number, fetchFn?: FetchFn): Promise<boolean> {
  return sendTimerRequest({ method: 'PUT', fimEm: now + TEST_DELAY_MS }, { coach, inscricao: config.inscricao, seq: Math.floor(now), fetchFn })
}
