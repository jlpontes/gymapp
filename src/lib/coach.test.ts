import { describe, expect, it } from 'vitest'
import {
  COACH_CONFIG_KEY,
  CoachError,
  coachContext,
  coachEndpoint,
  coachRequestBody,
  gymcoachProvider,
  parseCoachAnalysis,
  readCoachConfig,
  saveCoachConfig,
  type CoachAnalysis,
} from './coach'
import { initialState } from './defaults'

const ANALYSIS: CoachAnalysis = {
  resumo: 'Bom treino.',
  exercicios: [{ nome: 'Supino Inclinado com Halteres', acao: 'subir', motivo: '3×8 com RIR 1.' }],
  alertas: ['Dor no ombro: observe.'],
}
const CONFIG = { url: 'https://gymcoach.exemplo.workers.dev', token: 'token-de-teste-1234567890' }

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  }
}

function fakeFetch(res: Response | Error) {
  const calls: { url: string; init: RequestInit }[] = []
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    if (res instanceof Error) throw res
    return res
  }) as unknown as typeof fetch
  return { fn, calls }
}

describe('coachEndpoint', () => {
  it.each([
    ['https://gymcoach.x.workers.dev', 'https://gymcoach.x.workers.dev/v1/analise'],
    ['  https://gymcoach.x.workers.dev/  ', 'https://gymcoach.x.workers.dev/v1/analise'],
    ['https://gymcoach.x.workers.dev/v1/analise', 'https://gymcoach.x.workers.dev/v1/analise'],
    ['https://gymcoach.x.workers.dev/v1/analise?x=1#a', 'https://gymcoach.x.workers.dev/v1/analise'],
  ])('%s', (raw, expected) => {
    expect(coachEndpoint(raw)).toBe(expected)
  })

  it.each(['http://gymcoach.x.workers.dev', 'gymcoach.x.workers.dev', '', 'https://user:senha@x.dev'])('recusa %s', (raw) => {
    expect(coachEndpoint(raw)).toBeNull()
  })
})

describe('configuração do Coach', () => {
  it('guarda e lê do armazenamento do aparelho, na chave própria', () => {
    const s = memoryStorage()
    expect(readCoachConfig(s)).toBeNull()
    expect(saveCoachConfig({ url: ` ${CONFIG.url} `, token: ` ${CONFIG.token} ` }, s)).toBe(true)
    expect(readCoachConfig(s)).toEqual(CONFIG)
    expect([...s.m.keys()]).toEqual([COACH_CONFIG_KEY])
    saveCoachConfig(null, s)
    expect(readCoachConfig(s)).toBeNull()
  })

  it('ignora configuração quebrada ou sem https', () => {
    const s = memoryStorage()
    s.setItem(COACH_CONFIG_KEY, '{quebrado')
    expect(readCoachConfig(s)).toBeNull()
    s.setItem(COACH_CONFIG_KEY, JSON.stringify({ url: 'http://x.dev', token: 'abc' }))
    expect(readCoachConfig(s)).toBeNull()
  })
})

describe('parseCoachAnalysis', () => {
  it('aceita o formato combinado', () => {
    expect(parseCoachAnalysis(ANALYSIS)).toEqual(ANALYSIS)
  })
  it.each([
    ['sem resumo', { ...ANALYSIS, resumo: undefined }],
    ['ação desconhecida', { ...ANALYSIS, exercicios: [{ nome: 'x', acao: 'aumentar', motivo: 'y' }] }],
    ['alerta que não é texto', { ...ANALYSIS, alertas: [1] }],
    ['nada', null],
  ])('recusa: %s', (_n, x) => {
    expect(parseCoachAnalysis(x)).toBeNull()
  })
})

describe('gymcoachProvider', () => {
  it('envia o texto com o token e devolve a análise', async () => {
    const { fn, calls } = fakeFetch(Response.json(ANALYSIS))
    const out = await gymcoachProvider(CONFIG, fn).analyze('# Treino de hoje\n...')
    expect(out).toEqual(ANALYSIS)
    expect(calls[0]!.url).toBe('https://gymcoach.exemplo.workers.dev/v1/analise')
    expect(calls[0]!.init.method).toBe('POST')
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(`Bearer ${CONFIG.token}`)
    expect(JSON.parse(calls[0]!.init.body as string)).toEqual({ contexto: '# Treino de hoje\n...' })
    expect(calls[0]!.init.credentials).toBe('omit')
  })

  it.each([
    [401, 'auth', /Token errado/],
    [429, 'limit', /Limite/],
    [403, 'forbidden', /recusou/],
    [413, 'too_large', /grande demais/],
    [502, 'server', /não conseguiu/],
    [503, 'server', /não conseguiu/],
  ])('HTTP %i vira erro "%s" com mensagem clara', async (status, kind, text) => {
    const { fn } = fakeFetch(Response.json({ erro: 'x' }, { status }))
    const err = await gymcoachProvider(CONFIG, fn).analyze('x').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(CoachError)
    expect((err as CoachError).kind).toBe(kind)
    expect((err as CoachError).message).toMatch(text)
  })

  it('HTTP 503 com codigo cota_da_ia vira erro "quota": avisa que volta em até 24 horas', async () => {
    const { fn } = fakeFetch(Response.json({ erro: 'x', codigo: 'cota_da_ia' }, { status: 503, headers: { 'Retry-After': '3600' } }))
    const err = await gymcoachProvider(CONFIG, fn).analyze('x').catch((e: unknown) => e)
    expect((err as CoachError).kind).toBe('quota')
    expect((err as CoachError).message).toBe('A cota grátis de IA acabou. O Coach volta em até 24 horas.')
  })

  it('HTTP 503 sem corpo JSON continua erro "server"', async () => {
    const { fn } = fakeFetch(new Response('<html>erro</html>', { status: 503 }))
    const err = await gymcoachProvider(CONFIG, fn).analyze('x').catch((e: unknown) => e)
    expect((err as CoachError).kind).toBe('server')
  })

  it('falha de rede e demora viram mensagens próprias', async () => {
    const rede = await gymcoachProvider(CONFIG, fakeFetch(new TypeError('Load failed')).fn).analyze('x').catch((e: CoachError) => e.kind)
    expect(rede).toBe('network')
    const demora = Object.assign(new Error('t'), { name: 'TimeoutError' })
    expect(await gymcoachProvider(CONFIG, fakeFetch(demora).fn).analyze('x').catch((e: CoachError) => e.kind)).toBe('timeout')
  })

  it('análises novas levam o `tipo`; a de treino continua só com `contexto` (como o app 0.4.2)', async () => {
    const calls: RequestInit[] = []
    const fn = (async (_url: string, init: RequestInit) => {
      calls.push(init)
      return Response.json(ANALYSIS)
    }) as unknown as typeof fetch
    const p = gymcoachProvider(CONFIG, fn)
    await p.analyze('texto do treino', 'treino')
    await p.analyze('texto do treino')
    await p.analyze('texto do exercício', 'exercicio')
    await p.analyze('texto do período', 'periodo')
    await p.analyze('texto do corpo', 'corpo')
    const bodies = calls.map((c) => JSON.parse(c.body as string))
    expect(bodies).toEqual([
      { contexto: 'texto do treino' },
      { contexto: 'texto do treino' },
      { contexto: 'texto do exercício', tipo: 'exercicio' },
      { contexto: 'texto do período', tipo: 'periodo' },
      { contexto: 'texto do corpo', tipo: 'corpo' },
    ])
    expect(coachRequestBody('x', 'treino')).toBe(JSON.stringify({ contexto: 'x' }))
  })

  it('HTTP 400 (texto recusado pelo Coach) tem mensagem própria', async () => {
    const { fn } = fakeFetch(Response.json({ erro: 'x', codigo: 'entrada_invalida' }, { status: 400 }))
    const err = await gymcoachProvider(CONFIG, fn).analyze('x', 'corpo').catch((e: unknown) => e)
    expect((err as CoachError).kind).toBe('bad_request')
    expect((err as CoachError).message).toMatch(/não aceitou o texto/)
  })

  it('aceita resposta com a lista de exercícios vazia (análise do corpo)', async () => {
    const { fn } = fakeFetch(Response.json({ resumo: 'Peso no ritmo.', exercicios: [], alertas: [] }))
    expect(await gymcoachProvider(CONFIG, fn).analyze('x', 'corpo')).toEqual({ resumo: 'Peso no ritmo.', exercicios: [], alertas: [] })
  })

  it('resposta fora do formato vira erro "invalid"', async () => {
    const { fn } = fakeFetch(Response.json({ resumo: 'só isso' }))
    expect(await gymcoachProvider(CONFIG, fn).analyze('x').catch((e: CoachError) => e.kind)).toBe('invalid')
  })
})

describe('coachContext', () => {
  it('diz que o RIR é o da última série (como o app pede), não o da série mais pesada', () => {
    const text = coachContext(initialState(), undefined, Date.UTC(2026, 11, 21))
    expect(text).toContain('RIR anotado só uma vez, depois da última série.')
    expect(text).not.toContain('mais pesada')
  })
})
