import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createTimerPushSync,
  disableTimerPush,
  enableTimerPush,
  fetchServerKey,
  lateFinish,
  nextSeq,
  parseTimerPushConfig,
  pushPlan,
  readTimerPushConfig,
  recordTimerPushResult,
  refreshSubscription,
  saveTimerPushConfig,
  sendTimerRequest,
  testTimerPush,
  TIMER_PUSH_KEY,
  timerEndpoint,
  TimerPushError,
  type PushInput,
  type PushPlatform,
  type TimerPushConfig,
} from './timerPush'

const COACH = { url: 'https://coach.exemplo.dev', token: 'token-de-teste-1234567890' }
const SUB = { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) } }
const CONFIG: TimerPushConfig = { inscricao: SUB }
// 65 bytes em base64url (chave pública P-256 não comprimida)
const SERVER_KEY = 'B' + 'A'.repeat(86)

function memoryStore() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    raw: m,
  }
}

const T0 = 1_000_000_000_000
const rest = (endAt: number, total = 90) => ({ endAt, total, kind: 'rest' as const })
const base: PushInput = { enabled: true, timer: null, visible: true, now: T0, scheduled: null, shortcutAuto: false }

describe('endereços', () => {
  it('usa o mesmo Worker do Coach', () => {
    expect(timerEndpoint('https://coach.exemplo.dev')).toBe('https://coach.exemplo.dev/v1/timer')
    expect(timerEndpoint('https://coach.exemplo.dev/v1/analise', '/chave')).toBe('https://coach.exemplo.dev/v1/timer/chave')
    expect(timerEndpoint('https://coach.exemplo.dev/', '/inscricao')).toBe('https://coach.exemplo.dev/v1/timer/inscricao')
    expect(timerEndpoint('http://coach.exemplo.dev')).toBeNull()
  })
})

describe('pushPlan: quando agendar e quando cancelar', () => {
  it('descanso começa: agenda o fim', () => {
    expect(pushPlan({ ...base, timer: rest(T0 + 90_000) })).toEqual({ scheduled: T0 + 90_000, request: { method: 'PUT', fimEm: T0 + 90_000 } })
  })

  it('mesmo descanso já agendado: não pede de novo', () => {
    expect(pushPlan({ ...base, timer: rest(T0 + 90_000), scheduled: T0 + 90_000 })).toEqual({ scheduled: T0 + 90_000, request: null })
  })

  it('−15/+15: agenda o fim novo (o PUT substitui o anterior)', () => {
    expect(pushPlan({ ...base, timer: rest(T0 + 105_000), scheduled: T0 + 90_000 }).request).toEqual({ method: 'PUT', fimEm: T0 + 105_000 })
  })

  it('Pular, finalizar ou descartar (timer some): cancela o marcado', () => {
    expect(pushPlan({ ...base, scheduled: T0 + 90_000 })).toEqual({ scheduled: null, request: { method: 'DELETE', fimEm: T0 + 90_000 } })
  })

  it('app na tela a 5 s do fim: cancela (o bipe do app toca)', () => {
    const end = T0 + 5_000
    expect(pushPlan({ ...base, timer: rest(end), scheduled: end })).toEqual({ scheduled: null, request: { method: 'DELETE', fimEm: end } })
    // a 6 s ainda fica marcado
    expect(pushPlan({ ...base, timer: rest(T0 + 6_000), scheduled: T0 + 6_000 }).request).toBeNull()
  })

  it('app vai para o segundo plano depois do cancelamento: agenda de novo se faltar mais de 2 s', () => {
    expect(pushPlan({ ...base, visible: false, timer: rest(T0 + 4_000) }).request).toEqual({ method: 'PUT', fimEm: T0 + 4_000 })
    expect(pushPlan({ ...base, visible: false, timer: rest(T0 + 2_000) }).request).toBeNull()
  })

  it('descanso já acabou: não pede nada (o aviso já foi)', () => {
    expect(pushPlan({ ...base, timer: rest(T0 - 1_000), scheduled: T0 - 1_000 })).toEqual({ scheduled: null, request: null })
    expect(pushPlan({ ...base, scheduled: T0 - 10 })).toEqual({ scheduled: null, request: null })
  })

  it('micropausa do Myo, isometria e descanso curto não ganham aviso', () => {
    expect(pushPlan({ ...base, timer: { endAt: T0 + 15_000, total: 15, kind: 'micro' } }).request).toBeNull()
    expect(pushPlan({ ...base, timer: { endAt: T0 + 45_000, total: 45, kind: 'work' } }).request).toBeNull()
    expect(pushPlan({ ...base, timer: rest(T0 + 15_000, 15) }).request).toBeNull()
  })

  it('atalho GymTimer abriu sozinho: o Timer do relógio avisa, o servidor não', () => {
    expect(pushPlan({ ...base, timer: rest(T0 + 120_000, 120), shortcutAuto: true }).request).toBeNull()
  })

  it('opção desligada ou sem Coach: nada', () => {
    expect(pushPlan({ ...base, enabled: false, timer: rest(T0 + 90_000) })).toEqual({ scheduled: null, request: null })
    expect(pushPlan({ ...base, enabled: false, scheduled: T0 + 90_000 })).toEqual({ scheduled: null, request: null })
  })
})

describe('número de ordem e bipe atrasado', () => {
  it('seq sempre cresce, mesmo com o relógio parado', () => {
    expect(nextSeq(0, T0)).toBe(T0)
    expect(nextSeq(T0, T0)).toBe(T0 + 1)
    expect(nextSeq(T0 + 5, T0)).toBe(T0 + 6)
  })

  it('bipe do fim só fica de fora com mais de 3 s de atraso', () => {
    expect(lateFinish(T0, T0 + 200)).toBe(false)
    expect(lateFinish(T0, T0 + 3_000)).toBe(false)
    expect(lateFinish(T0, T0 + 3_001)).toBe(true)
  })
})

describe('configuração no localStorage (fora do backup)', () => {
  it('grava, lê e apaga', () => {
    const store = memoryStore()
    expect(readTimerPushConfig(store)).toBeNull()
    expect(saveTimerPushConfig(CONFIG, store)).toBe(true)
    expect(readTimerPushConfig(store)).toEqual(CONFIG)
    saveTimerPushConfig(null, store)
    expect(store.raw.has(TIMER_PUSH_KEY)).toBe(false)
  })

  it('recusa lixo', () => {
    expect(parseTimerPushConfig('{')).toBeNull()
    expect(parseTimerPushConfig(JSON.stringify({ inscricao: { endpoint: 'http://x', keys: SUB.keys } }))).toBeNull()
    expect(parseTimerPushConfig(JSON.stringify({ inscricao: { endpoint: SUB.endpoint } }))).toBeNull()
  })

  it('anota a falha e apaga quando volta a dar certo, gravando só quando muda', () => {
    const store = memoryStore()
    saveTimerPushConfig(CONFIG, store)
    const set = vi.spyOn(store, 'setItem')
    recordTimerPushResult(true, T0, store)
    expect(set).not.toHaveBeenCalled()
    recordTimerPushResult(false, T0, store)
    recordTimerPushResult(false, T0 + 1, store)
    expect(set).toHaveBeenCalledTimes(1)
    expect(readTimerPushConfig(store)?.falhouEm).toBe(T0)
    recordTimerPushResult(true, T0 + 2, store)
    expect(readTimerPushConfig(store)).toEqual(CONFIG)
  })
})

type Call = { url: string; init: RequestInit }
function fakeFetch(reply: (c: Call) => Response | Promise<Response> = () => new Response('{}', { status: 200 })) {
  const calls: Call[] = []
  const fn = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    const c = { url: String(url), init: init ?? {} }
    calls.push(c)
    return reply(c)
  })
  return { fn: fn as unknown as typeof fetch, calls }
}

describe('sendTimerRequest: dispara e esquece', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('PUT leva a inscrição, o fim e o número de ordem; nada do treino', async () => {
    const f = fakeFetch()
    expect(await sendTimerRequest({ method: 'PUT', fimEm: T0 + 90_000 }, { coach: COACH, inscricao: SUB, seq: 7, fetchFn: f.fn })).toBe(true)
    const [c] = f.calls
    expect(c!.url).toBe('https://coach.exemplo.dev/v1/timer')
    expect(c!.init.method).toBe('PUT')
    expect((c!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${COACH.token}`)
    expect(JSON.parse(c!.init.body as string)).toEqual({ inscricao: SUB, fimEm: T0 + 90_000, seq: 7 })
    expect(c!.init.signal).toBeInstanceOf(AbortSignal)
    expect(c!.init.keepalive).toBeUndefined()
  })

  it('DELETE leva só o fim e o número de ordem; keepalive ao ir para o segundo plano', async () => {
    const f = fakeFetch()
    await sendTimerRequest({ method: 'DELETE', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 8, keepalive: true, fetchFn: f.fn })
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ fimEm: T0, seq: 8 })
    expect(f.calls[0]!.init.keepalive).toBe(true)
  })

  it('erro de rede, erro do servidor e sem internet: nunca lança, só diz false', async () => {
    const down = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')))
    expect(await sendTimerRequest({ method: 'PUT', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 1, fetchFn: down.fn })).toBe(false)
    const err = fakeFetch(() => new Response('{}', { status: 500 }))
    expect(await sendTimerRequest({ method: 'PUT', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 1, fetchFn: err.fn })).toBe(false)
    const throws = (() => { throw new Error('síncrono') }) as unknown as typeof fetch
    expect(await sendTimerRequest({ method: 'PUT', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 1, fetchFn: throws })).toBe(false)
    vi.stubGlobal('navigator', { onLine: false })
    const off = fakeFetch()
    expect(await sendTimerRequest({ method: 'PUT', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 1, fetchFn: off.fn })).toBe(false)
    expect(off.calls).toHaveLength(0)
  })

  it('chama o fetch na hora (antes de qualquer await): sai antes de o iPhone congelar o app', () => {
    const f = fakeFetch()
    void sendTimerRequest({ method: 'PUT', fimEm: T0 }, { coach: COACH, inscricao: SUB, seq: 1, keepalive: true, fetchFn: f.fn })
    expect(f.calls).toHaveLength(1)
  })
})

describe('createTimerPushSync: sequência de um descanso', () => {
  it('começa, ajusta, cancela a 5 s com o app na tela, agenda de novo ao bloquear, e pula', async () => {
    const store = memoryStore()
    saveTimerPushConfig(CONFIG, store)
    const f = fakeFetch()
    const sync = createTimerPushSync({ fetchFn: f.fn, store })
    const run = (now: number, timer: ReturnType<typeof rest> | null, visible = true) =>
      sync.sync({ now, timer, visible, shortcutAuto: false, coach: COACH, config: CONFIG })

    expect(run(T0, rest(T0 + 90_000))).toEqual({ method: 'PUT', fimEm: T0 + 90_000 })
    expect(run(T0 + 1_000, rest(T0 + 90_000))).toBeNull() // nada mudou
    expect(run(T0 + 2_000, rest(T0 + 105_000))).toEqual({ method: 'PUT', fimEm: T0 + 105_000 }) // +15
    expect(run(T0 + 100_000, rest(T0 + 105_000))).toEqual({ method: 'DELETE', fimEm: T0 + 105_000 }) // 5 s do fim
    expect(run(T0 + 101_000, rest(T0 + 105_000), false)).toEqual({ method: 'PUT', fimEm: T0 + 105_000 }) // bloqueou
    expect(run(T0 + 102_000, null, true)).toEqual({ method: 'DELETE', fimEm: T0 + 105_000 }) // voltou e pulou
    await Promise.resolve()

    const seqs = f.calls.map((c) => JSON.parse(c.init.body as string).seq as number)
    expect(seqs).toHaveLength(5)
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs) // sempre crescente
    expect(new Set(seqs).size).toBe(5)
    expect(f.calls.map((c) => c.init.keepalive ?? false)).toEqual([false, false, false, true, false])
  })

  it('pedido falhou: não repete a cada segundo e anota a falha para Ajustes', async () => {
    const store = memoryStore()
    saveTimerPushConfig(CONFIG, store)
    const f = fakeFetch(() => Promise.reject(new TypeError('offline')))
    const results: boolean[] = []
    const sync = createTimerPushSync({ fetchFn: f.fn, store, onResult: (ok) => results.push(ok) })
    sync.sync({ now: T0, timer: rest(T0 + 90_000), visible: true, shortcutAuto: false, coach: COACH, config: CONFIG })
    sync.sync({ now: T0 + 1_000, timer: rest(T0 + 90_000), visible: true, shortcutAuto: false, coach: COACH, config: CONFIG })
    await vi.waitFor(() => expect(results).toEqual([false]))
    expect(f.calls).toHaveLength(1)
    expect(readTimerPushConfig(store)?.falhouEm).toBe(T0)
  })

  it('sem Coach ou sem a opção: nenhum pedido', () => {
    const f = fakeFetch()
    const sync = createTimerPushSync({ fetchFn: f.fn, store: memoryStore() })
    sync.sync({ now: T0, timer: rest(T0 + 90_000), visible: true, shortcutAuto: false, coach: null, config: CONFIG })
    sync.sync({ now: T0, timer: rest(T0 + 90_000), visible: true, shortcutAuto: false, coach: COACH, config: null })
    expect(f.calls).toHaveLength(0)
    expect(sync.scheduled).toBeNull()
  })
})

/** Navegador falso: permissão e inscrição de push. */
function fakePlatform(opts: { permission?: NotificationPermission; answer?: NotificationPermission; existing?: { key: Uint8Array } | null; noRegistration?: boolean; subscribeFails?: boolean } = {}) {
  let permission = opts.permission ?? 'default'
  const unsubscribed: string[] = []
  let current: PushSubscription | null = null
  const makeSub = (endpoint: string, key: Uint8Array) =>
    ({
      endpoint,
      options: { applicationServerKey: key.buffer, userVisibleOnly: true },
      toJSON: () => ({ endpoint, keys: SUB.keys }),
      unsubscribe: async () => { unsubscribed.push(endpoint); current = null; return true },
    }) as unknown as PushSubscription
  if (opts.existing) current = makeSub('https://web.push.apple.com/antiga', opts.existing.key)
  const subscribe = vi.fn(async (o: PushSubscriptionOptionsInit) => {
    if (opts.subscribeFails) throw new DOMException('não', 'NotAllowedError')
    current = makeSub(SUB.endpoint, new Uint8Array(o.applicationServerKey as ArrayBuffer))
    return current
  })
  const requestPermission = vi.fn(async () => (permission = opts.answer ?? 'granted'))
  const platform: PushPlatform = {
    permission: () => permission,
    requestPermission,
    registration: async () => (opts.noRegistration ? null : ({ pushManager: { getSubscription: async () => current, subscribe } } as unknown as ServiceWorkerRegistration)),
  }
  return { platform, subscribe, requestPermission, unsubscribed, current: () => current }
}

const keyReply = () => new Response(JSON.stringify({ chavePublica: SERVER_KEY }), { status: 200 })

describe('ligar o aviso', () => {
  it('pede a permissão primeiro, busca a chave e guarda a inscrição', async () => {
    const store = memoryStore()
    const f = fakeFetch(keyReply)
    const p = fakePlatform()
    const cfg = await enableTimerPush(COACH, p.platform, { fetchFn: f.fn, store })
    expect(p.requestPermission).toHaveBeenCalledTimes(1)
    expect(p.requestPermission.mock.invocationCallOrder[0]).toBeLessThan((f.fn as unknown as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0]!)
    expect(f.calls[0]!.url).toBe('https://coach.exemplo.dev/v1/timer/chave')
    expect(p.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    expect(cfg).toEqual(CONFIG)
    expect(readTimerPushConfig(store)).toEqual(CONFIG)
  })

  it('permissão negada: não liga e não chama o servidor', async () => {
    const f = fakeFetch(keyReply)
    await expect(enableTimerPush(COACH, fakePlatform({ answer: 'denied' }).platform, { fetchFn: f.fn, store: memoryStore() })).rejects.toMatchObject({ kind: 'denied' })
    await expect(enableTimerPush(COACH, fakePlatform({ permission: 'denied' }).platform, { fetchFn: f.fn, store: memoryStore() })).rejects.toMatchObject({ kind: 'denied' })
    expect(f.calls).toHaveLength(0)
  })

  it('reaproveita a inscrição com a mesma chave; troca a de chave diferente', async () => {
    const same = fakePlatform({ permission: 'granted', existing: { key: (await import('./timerPush')).base64urlToBytes(SERVER_KEY) } })
    await enableTimerPush(COACH, same.platform, { fetchFn: fakeFetch(keyReply).fn, store: memoryStore() })
    expect(same.subscribe).not.toHaveBeenCalled()

    const other = fakePlatform({ permission: 'granted', existing: { key: new Uint8Array(65).fill(4) } })
    await enableTimerPush(COACH, other.platform, { fetchFn: fakeFetch(keyReply).fn, store: memoryStore() })
    expect(other.unsubscribed).toEqual(['https://web.push.apple.com/antiga'])
    expect(other.subscribe).toHaveBeenCalledTimes(1)
  })

  it('erros com mensagem clara: token, servidor, rede, chave estranha, sem service worker, inscrição recusada', async () => {
    const granted = () => fakePlatform({ permission: 'granted' }).platform
    const run = (reply: () => Response | Promise<Response>, platform = granted()) =>
      enableTimerPush(COACH, platform, { fetchFn: fakeFetch(reply).fn, store: memoryStore() })
    await expect(run(() => new Response('{}', { status: 401 }))).rejects.toMatchObject({ kind: 'auth' })
    await expect(run(() => new Response('{}', { status: 500 }))).rejects.toMatchObject({ kind: 'server' })
    await expect(run(() => Promise.reject(new TypeError('x')))).rejects.toMatchObject({ kind: 'network' })
    await expect(run(() => new Response(JSON.stringify({ chavePublica: 'curta' })))).rejects.toMatchObject({ kind: 'server' })
    await expect(run(keyReply, fakePlatform({ permission: 'granted', noRegistration: true }).platform)).rejects.toMatchObject({ kind: 'unsupported' })
    await expect(run(keyReply, fakePlatform({ permission: 'granted', subscribeFails: true }).platform)).rejects.toMatchObject({ kind: 'subscribe' })
    await expect(fetchServerKey({ url: 'http://x', token: 't' })).rejects.toBeInstanceOf(TimerPushError)
  })
})

describe('desligar e conferir a inscrição', () => {
  it('desligar apaga no servidor, cancela no iPhone e esquece a opção', async () => {
    const store = memoryStore()
    saveTimerPushConfig(CONFIG, store)
    const p = fakePlatform({ permission: 'granted' })
    await enableTimerPush(COACH, p.platform, { fetchFn: fakeFetch(keyReply).fn, store })
    const f = fakeFetch()
    await disableTimerPush(COACH, p.platform, { fetchFn: f.fn, store })
    expect(f.calls.map((c) => [c.init.method, c.url])).toEqual([['DELETE', 'https://coach.exemplo.dev/v1/timer/inscricao']])
    expect(p.unsubscribed).toEqual([SUB.endpoint])
    expect(readTimerPushConfig(store)).toBeNull()
  })

  it('desliga mesmo sem servidor', async () => {
    const store = memoryStore()
    saveTimerPushConfig(CONFIG, store)
    await disableTimerPush(COACH, null, { fetchFn: fakeFetch(() => Promise.reject(new TypeError('x'))).fn, store })
    expect(readTimerPushConfig(store)).toBeNull()
  })

  it('inscrição trocada pela Apple é atualizada; inscrição sumida vira aviso em Ajustes', async () => {
    const store = memoryStore()
    saveTimerPushConfig({ inscricao: { ...SUB, endpoint: 'https://web.push.apple.com/velha' } }, store)
    const p = fakePlatform({ permission: 'granted' })
    await enableTimerPush(COACH, p.platform, { fetchFn: fakeFetch(keyReply).fn, store: memoryStore() })
    await refreshSubscription(p.platform, T0, store)
    expect(readTimerPushConfig(store)).toEqual(CONFIG)

    await refreshSubscription(fakePlatform({ permission: 'granted' }).platform, T0, store)
    expect(readTimerPushConfig(store)?.falhouEm).toBe(T0)
  })
})

describe('testar aviso', () => {
  it('marca um aviso para daqui a 10 s', async () => {
    const f = fakeFetch()
    expect(await testTimerPush(COACH, CONFIG, T0, f.fn)).toBe(true)
    expect(f.calls[0]!.init.method).toBe('PUT')
    expect(JSON.parse(f.calls[0]!.init.body as string)).toEqual({ inscricao: SUB, fimEm: T0 + 10_000, seq: T0 })
  })
})
