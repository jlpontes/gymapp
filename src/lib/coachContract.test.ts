import { describe, expect, it } from 'vitest'
import sampleText from '../../e2e/amostra/amostra-12-semanas.json?raw'
import { parseBackupText } from './backup'
import { coachContext, coachRequestBody } from './coach'
import { finishedSessions } from './progress'
import type { AppState, Session } from '../types'
import { monthlyReport, weeklyReport } from '../domain/analytics'
import { bodyCoachContext, exerciseCoachContext, periodCoachContext, type CoachKind } from '../domain/coachAnalyses'

/*
 * Teste de contrato: o pedido que o app monta passa na conferência de entrada do Coach.
 * Cópia fiel das regras de gymcoach/src/validacao.ts (`validarEntrada`), gymcoach/src/fatos.ts (linha "permitido")
 * e gymcoach/src/config.ts (`MAX_CONTEXTO`), conforme gymcoach/docs/CONTRATO-TIPOS.md. Mudou lá? Mude aqui.
 * Nada aqui chama o Coach de verdade.
 */
const MAX_CONTEXTO = 20_000
const TIPOS = ['treino', 'exercicio', 'periodo', 'corpo']
const MARCA: Record<Exclude<CoachKind, 'treino'>, RegExp> = {
  exercicio: /^# Histórico do exercício/m,
  periodo: /^- Período: (semana|mês) /m,
  corpo: /^- Peso \(média de 7 dias\): /m,
}
const LINHA = /^- (.+?) \| permitido: ([a-z, ]+?) \| app: ([^|\n]+?)(?: \| ([^\n]*))?$/gm
const ACOES = ['subir', 'manter', 'reduzir']

function fatos(contexto: string) {
  if (!contexto.includes('# Fatos calculados pelo app')) return []
  return [...contexto.matchAll(LINHA)]
    .map((m) => ({ nome: m[1]!.trim(), permitidas: m[2]!.split(',').map((a) => a.trim()).filter((a) => ACOES.includes(a)) }))
    .filter((f) => f.permitidas.length)
}

/** Devolve null se o Coach aceitaria o corpo do pedido; senão, o motivo (como o Worker diria). */
function validarEntrada(body: string): string | null {
  const corpo = JSON.parse(body) as Record<string, unknown>
  const extras = Object.keys(corpo).filter((k) => k !== 'contexto' && k !== 'tipo')
  if (extras.length) return `Campo não esperado: ${extras.join(', ')}`
  if (typeof corpo.contexto !== 'string') return 'Falta o campo "contexto"'
  if (corpo.tipo !== undefined && !TIPOS.includes(corpo.tipo as string)) return 'tipo desconhecido'
  const tipo = (corpo.tipo ?? 'treino') as CoachKind
  const limpo = corpo.contexto.trim()
  if (limpo.length < 20) return 'curto demais'
  if (limpo.length > MAX_CONTEXTO) return `passou de ${MAX_CONTEXTO} caracteres (${limpo.length})`
  if (tipo !== 'treino') {
    if (!MARCA[tipo].test(limpo)) return `falta a marca do tipo ${tipo}`
    if (tipo === 'exercicio' && fatos(limpo).length !== 1) return `exercício precisa de exatamente 1 linha "permitido" (tem ${fatos(limpo).length})`
  }
  return null
}

const sample: AppState = parseBackupText(sampleText).state
const NOW = new Date('2026-12-15T09:00:00-03:00').getTime()
const DAY = 86_400_000

/** ~5 anos de treinos: as 12 semanas da amostra repetidas para trás (780+ treinos), com check-in e notas longas. */
function fiveYears(): AppState {
  const st: AppState = structuredClone(sample)
  const base = finishedSessions(sample.sessions)
  const span = 12 * 7 * DAY
  const out: Session[] = []
  for (let k = 0; k < 33; k++)
    for (const s of base) {
      const c: Session = structuredClone(s)
      c.id = `${s.id}-${k}`
      c.startedAt -= k * span
      c.finishedAt = (c.finishedAt ?? c.startedAt) - k * span
      c.checkin = { at: c.startedAt, items: ['poorSleep', 'tired', 'pain'], painPart: 'shoulder', bodyBattery: 40, note: 'x'.repeat(300) }
      for (const b of c.blocks) for (const e of b.exercises) e.def = { ...e.def, note: 'Nota longa do exercício. '.repeat(8) }
      out.push(c)
    }
  st.sessions = out
  return st
}

function requests(st: AppState) {
  const week = weeklyReport(st.sessions, st.library, NOW, st.events)
  const month = monthlyReport(st.sessions, st.library, NOW, st.events)
  const out: { tipo: CoachKind; nome: string; contexto: string }[] = [
    { tipo: 'treino', nome: 'treino', contexto: coachContext(st, finishedSessions(st.sessions)[0], NOW) },
    { tipo: 'periodo', nome: 'semana', contexto: periodCoachContext(st, week, NOW)! },
    { tipo: 'periodo', nome: 'mês', contexto: periodCoachContext(st, month, NOW)! },
    { tipo: 'corpo', nome: 'corpo', contexto: bodyCoachContext(st, NOW)! },
  ]
  for (const ex of st.library) {
    const t = exerciseCoachContext(st, ex.id, NOW)
    if (t) out.push({ tipo: 'exercicio', nome: ex.name, contexto: t })
  }
  return out
}

describe('contrato com o Coach: o pedido passa na conferência de entrada da API', () => {
  it.each([
    ['12 semanas de exemplo', sample],
    ['5 anos de treinos', fiveYears()],
  ])('%s: todos os tipos são aceitos e cabem nos 20 mil caracteres', (_, st) => {
    const all = requests(st)
    expect(all.filter((r) => r.tipo === 'exercicio').length).toBeGreaterThan(5)
    for (const r of all) {
      expect(r.contexto, r.nome).toBeTruthy()
      const body = coachRequestBody(r.contexto, r.tipo)
      expect(validarEntrada(body), `${r.tipo} — ${r.nome}`).toBeNull()
      expect(Object.keys(JSON.parse(body)).sort(), r.nome).toEqual(r.tipo === 'treino' ? ['contexto'] : ['contexto', 'tipo'])
      // as linhas "permitido" só trazem ações conhecidas
      for (const f of fatos(r.contexto)) expect(f.permitidas.every((a) => ACOES.includes(a))).toBe(true)
    }
  })

  it('os textos novos são montados rápido mesmo com 5 anos de dados', () => {
    const st = fiveYears()
    const t0 = performance.now()
    requests(st)
    // 4 textos + 1 por exercício da biblioteca; folga grande para a máquina do CI
    expect(performance.now() - t0).toBeLessThan(2000)
  })

  it('a conferência copiada recusa o que o Coach recusa', () => {
    expect(validarEntrada(JSON.stringify({ contexto: 'x'.repeat(30), tipo: 'exercicio' }))).toMatch(/marca/)
    expect(validarEntrada(JSON.stringify({ contexto: 'x'.repeat(30), tipo: 'outro' }))).toMatch(/tipo/)
    expect(validarEntrada(JSON.stringify({ contexto: 'x'.repeat(30), extra: 1 }))).toMatch(/Campo/)
    expect(validarEntrada(JSON.stringify({ contexto: 'x'.repeat(MAX_CONTEXTO + 1) }))).toMatch(/passou/)
  })
})
