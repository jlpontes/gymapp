import { describe, expect, it } from 'vitest'
import sampleText from '../../e2e/amostra/amostra-12-semanas.json?raw'
import { parseBackupText } from '../lib/backup'
import { coachContext } from '../lib/coach'
import { dateLabel } from '../lib/format'
import { findPrevLog, finishedSessions } from '../lib/progress'
import type { AppState, BodyEntry, DayCheckIn, Session } from '../types'
import { buildReport, monthlyReport, weeklyReport } from './analytics'
import { bodyCompositionFacts, bodyFactLines } from './composition'
import { exerciseFact, factLine } from './coachFacts'
import {
  ANALYSIS_REQUEST,
  bodyCoachContext,
  bodyPaceLine,
  canAnalyzeBody,
  canAnalyzeExercise,
  checkinSummary,
  exerciseCoachContext,
  periodCoachContext,
  previousPeriod,
} from './coachAnalyses'
import { compare, entriesFor } from './signals'

const sample: AppState = parseBackupText(sampleText).state
const NOW = new Date('2026-12-15T09:00:00-03:00').getTime() // terça
const DAY = 86_400_000
const SUPINO = 'ex-supino-incl-halter'
const WALL_SIT = 'ex-wall-sit'

const lines = (t: string) => t.split('\n')
const bullets = (t: string, section: string) => {
  const all = lines(t)
  const start = all.indexOf(section)
  const out: string[] = []
  for (let i = start + 1; i < all.length && all[i] !== ''; i++) if (all[i].startsWith('- ')) out.push(all[i])
  return out
}
/** A mesma expressão que o Coach usa para ler a linha "permitido" (gymcoach/src/fatos.ts). */
const PERMITIDO = /^- (.+?) \| permitido: ([a-z, ]+?) \| app: ([^|\n]+?)(?: \| ([^\n]*))?$/gm
const permitidoLines = (t: string) => [...t.matchAll(PERMITIDO)].map((m) => m[0])

describe('análise de um exercício (tipo "exercicio")', () => {
  const text = exerciseCoachContext(sample, SUPINO, NOW)!

  it('começa pelo pedido do tipo, com o mesmo cabeçalho do treino, e a seção de fatos', () => {
    const [first, blank, facts, when] = lines(text)
    expect(first).toBe(`${ANALYSIS_REQUEST.prefix}Analise a evolução deste exercício: o que está travando, o que falta para subir e o que fazer no próximo treino.`)
    expect(coachContext(sample, undefined, NOW).startsWith(ANALYSIS_REQUEST.prefix)).toBe(true)
    expect(blank).toBe('')
    expect(facts).toBe('# Fatos calculados pelo app')
    expect(when).toBe('Contas exatas do GymApp em 15/12/2026. Use estes números, não recalcule.')
  })

  it('traz as linhas obrigatórias do contrato, na ordem', () => {
    const order = ['- Exercício: Supino Inclinado com Halteres (3× 6-8)', '- Registros: ', '- Recorde: ', '- 1RM estimado (Epley, melhor série da sessão): ', '- Sessões sem superar a melhor marca: ']
    const idx = order.map((p) => lines(text).findIndex((l) => l.startsWith(p)))
    expect(idx.every((i) => i > 0)).toBe(true)
    expect([...idx].sort((a, b) => a - b)).toEqual(idx)
    expect(text).toMatch(/^- (Sem pausa recente|Pausa: |Volta de pausa: |Modo retorno)/m)
  })

  it('a linha "permitido" é exatamente a da análise de treino, e só uma', () => {
    const expected = factLine(exerciseFact(sample, findPrevLog(sample.sessions, SUPINO)!, NOW))
    expect(permitidoLines(text)).toEqual([expected])
    const all = lines(text)
    const i = all.indexOf('## Próximo treino deste exercício (motor de carga do app)')
    expect(all[i + 1]).toBe('Formato: nome | ações permitidas ao Coach | decisão do app | observações.')
    expect(all[i + 2]).toBe(expected)
    // a mesma linha que vai no treino em que o exercício foi feito
    const s = finishedSessions(sample.sessions).find((x) => x.blocks.some((b) => b.exercises.some((e) => e.exerciseId === SUPINO)))!
    expect(coachContext(sample, s, NOW)).toContain(expected)
  })

  it('histórico: até 12 sessões, mais recente primeiro, com 1RM e o sinal do app', () => {
    const hist = bullets(text, '# Histórico do exercício (mais recente primeiro)')
    const entries = entriesFor(sample.sessions, SUPINO)
    expect(hist.length).toBe(Math.min(12, entries.length))
    const last = entries[entries.length - 1]
    const sign = { load_up: '▲', reps_up: '▲', same: '=', down: '▼', first: '' }[compare(last, entries[entries.length - 2]).signal]
    expect(hist[0].startsWith(`- ${dateLabel(last.ts)} · `)).toBe(true)
    expect(hist[0]).toContain(`1RM est. ${String(last.bestE1rm).replace('.', ',')} kg`)
    expect(hist[0]).toContain(` · ${sign}`)
    expect(hist[0]).toMatch(/kg×\d/)
    // a volta da pausa de 3 semanas aparece na sessão da volta
    expect(hist.some((l) => /volta de pausa \(\d+ dias parado\)/.test(l))).toBe(true)
  })

  it('a primeira sessão de todas não tem sinal; nota sem quebra de linha; etiqueta Dor com o rótulo', () => {
    const st: AppState = structuredClone(sample)
    const logs = finishedSessions(st.sessions).flatMap((s) => s.blocks.flatMap((b) => b.exercises)).filter((e) => e.exerciseId === SUPINO)
    logs[0].def = { ...logs[0].def, note: 'Banco no 3\nsegurar 2 s' }
    logs[0].tags = ['dor']
    const t = exerciseCoachContext(st, SUPINO, NOW)!
    const hist = bullets(t, '# Histórico do exercício (mais recente primeiro)')
    expect(hist[0]).toContain(' · etiquetas: Dor · nota: Banco no 3 segurar 2 s')
    // dor no último treino tira o "subir", como no treino
    expect(permitidoLines(t)[0]).toContain('| permitido: manter, reduzir |')
    const few: AppState = { ...st, sessions: finishedSessions(st.sessions).slice(-3) }
    const h = bullets(exerciseCoachContext(few, SUPINO, NOW)!, '# Histórico do exercício (mais recente primeiro)')
    expect(h.at(-1)).not.toMatch(/ · [▲=▼]( ·|$)/)
  })

  it('isometria: duração, sem 1RM; como aquecimento não entra', () => {
    expect(exerciseCoachContext(sample, WALL_SIT, NOW)).toBeNull() // na amostra o wall sit é aquecimento
    const st: AppState = structuredClone(sample)
    for (const s of st.sessions) for (const b of s.blocks) if (b.exercises.some((e) => e.exerciseId === WALL_SIT)) b.warmup = false
    const t = exerciseCoachContext(st, WALL_SIT, NOW)!
    const hist = bullets(t, '# Histórico do exercício (mais recente primeiro)')
    expect(hist[0]).toMatch(/ · \d+s(, \d+s)*( ·|$)/)
    expect(t).not.toContain('1RM est.')
    expect(permitidoLines(t)[0]).toContain('| permitido: manter |')
  })

  it('só com 2 sessões ou mais; exercício sem registro não tem análise', () => {
    expect(canAnalyzeExercise(sample.sessions, SUPINO)).toBe(true)
    const one = finishedSessions(sample.sessions).slice(-1)
    const id = one[0].blocks[0].exercises[0].exerciseId
    expect(canAnalyzeExercise(one, id)).toBe(false)
    expect(exerciseCoachContext(sample, 'nao-existe', NOW)).toBeNull()
  })

  it('nada de dados pessoais', () => {
    expect(text).not.toMatch(/foto|e-mail|@|altura/i)
  })
})

describe('análise da semana ou do mês (tipo "periodo")', () => {
  const week = weeklyReport(sample.sessions, sample.library, NOW, sample.events)
  const wText = periodCoachContext(sample, week, NOW)!
  const month = monthlyReport(sample.sessions, sample.library, NOW, sample.events)
  const mText = periodCoachContext(sample, month, NOW)!

  it('período anterior: semana anterior e mês anterior (de calendário)', () => {
    expect(previousPeriod(week)).toEqual({ from: week.from - 7 * DAY, to: week.from })
    const nov = new Date(2026, 10, 1).getTime()
    expect(previousPeriod({ period: 'month', from: nov, to: new Date(2026, 11, 1).getTime() })).toEqual({ from: new Date(2026, 9, 1).getTime(), to: nov })
  })

  it('semana: pedido e linha do período no formato do contrato', () => {
    expect(lines(wText)[0]).toBe(`${ANALYSIS_REQUEST.prefix}Analise a minha semana de treino comparando com a anterior: o que melhorou, o que travou e o que ajustar.`)
    expect(wText).toContain('\n- Período: semana de 07/12 a 13/12/2026; comparada com a semana de 30/11 a 06/12.\n')
  })

  it('semana: treinos, séries e reps iguais aos do relatório do app', () => {
    const prev = buildReport(sample.sessions, sample.library, week.from - 7 * DAY, week.from, week.from - 14 * DAY)
    expect(wText).toContain(`\n- Treinos: ${week.workouts} (anterior: ${week.prevWorkouts}). Frequência: ${week.workouts} de 3 planejados (100%; meta 3 por semana).\n`)
    expect(wText).toContain(`\n- Séries válidas: ${week.sets} (anterior: ${prev.sets}). Repetições: ${week.reps} (anterior: ${prev.reps}).\n`)
    expect(wText).toMatch(/\n- Séries por semana, por músculo \(principal = 1, secundário = 0,5; anterior entre parênteses\): Peito \d+(,5)? \(\d+(,5)?\)/)
    expect(wText).toMatch(/\n- Recordes no período: (nenhum\.|\d+ — .+\(\d\d\/\d\d\)(; .+\(\d\d\/\d\d\))*\.)\n/)
    expect(wText).toContain('\n- Sem pausa no período.\n')
  })

  it('mês: novembro comparado com outubro, com a pausa de 3 semanas', () => {
    expect(lines(mText)[0]).toContain('Analise o meu mês de treino comparando com o anterior: o que melhorou, o que travou e o que ajustar.')
    expect(mText).toContain('\n- Período: mês de novembro de 2026 (01/11 a 30/11); comparado com outubro de 2026 (01/10 a 31/10).\n')
    expect(mText).toMatch(/\n- Pausa no período: \d+ dias sem treinar \(de \d\d\/\d\d a \d\d\/\d\d\)\.\n/)
    expect(mText).toMatch(/\(\d+%; meta 3 por semana\), com \d+ dias de pausa\.\n/)
    expect(mText).not.toContain('- Sem pausa no período.')
  })

  it('maior queda depois de afastamento é marcada como esperada', () => {
    const t = periodCoachContext(sample, month, NOW)!
    if (month.worst?.afterBreak) expect(t).toContain(`- Maior queda: ${month.worst.name} (${month.worst.detail}); depois de afastamento: queda esperada, não é regressão.`)
    else if (month.worst) expect(t).toContain(`- Maior queda: ${month.worst.name} (${month.worst.detail}).`)
    if (month.best) expect(t).toContain(`- Melhor evolução: ${month.best.name} (${month.best.detail}).`)
  })

  it('uma linha "permitido" por exercício feito no período, igual à do treino, na ordem das fichas', () => {
    const facts = bullets(wText, '## Exercícios do período (motor de carga do app)')
    expect(lines(wText)[lines(wText).indexOf('## Exercícios do período (motor de carga do app)') + 1]).toBe(
      'Formato: nome | ações permitidas ao Coach | decisão do app | observações.',
    )
    const ids = new Set(
      finishedSessions(sample.sessions)
        .filter((s) => s.startedAt >= week.from && s.startedAt < week.to)
        .flatMap((s) => s.blocks.flatMap((b) => b.exercises.filter((e) => e.sets.some((x) => x.done)).map((e) => e.exerciseId))),
    )
    expect(facts.length).toBe(ids.size)
    expect(permitidoLines(wText)).toEqual(facts)
    const order = sample.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises.map((e) => e.name)))
    const names = facts.map((f) => f.slice(2, f.indexOf(' | ')))
    expect([...names].sort((a, b) => order.indexOf(a) - order.indexOf(b))).toEqual(names)
    const supinoLine = factLine(exerciseFact(sample, findPrevLog(sample.sessions, SUPINO)!, NOW))
    expect(facts).toContain(supinoLine)
  })

  it('peso: média de 7 dias no fim do período e no fim do anterior', () => {
    const st: AppState = { ...sample, body: [...sample.body, { id: 'x1', date: new Date(2026, 11, 12).getTime(), weight: 80 }, { id: 'x2', date: new Date(2026, 11, 13).getTime(), weight: 81 }] }
    const t = periodCoachContext(st, weeklyReport(st.sessions, st.library, NOW, st.events), NOW)!
    expect(t).toMatch(/\n- Peso corporal \(média de 7 dias\): [\d,]+ kg no fim do período \(anterior: [\d,]+ kg\)\.\n/)
  })

  it('período sem treino não tem análise', () => {
    const empty = buildReport(sample.sessions, sample.library, NOW + 7 * DAY, NOW + 14 * DAY, NOW, { period: 'week' })
    expect(periodCoachContext(sample, empty, NOW)).toBeNull()
  })
})

describe('resumo dos check-ins', () => {
  const s = (checkin?: DayCheckIn) => ({ checkin }) as Session
  it('conta, ordena do mais frequente, diz onde doeu e a média do Body Battery', () => {
    const t = checkinSummary([
      s({ at: 0, items: ['tired', 'poorSleep'], bodyBattery: 30 }),
      s({ at: 0, items: ['poorSleep', 'pain'], painPart: 'shoulder', bodyBattery: 45 }),
      s({ at: 0, items: ['poorSleep'] }),
      s(),
    ])
    expect(t).toBe('3 respondidos; Dormi mal 3 · Cansaço 1 · Dor ou lesão 1 (ombro); Body Battery médio 38')
  })
  it('todos "Estou bem"; nenhum check-in = nada', () => {
    expect(checkinSummary([s({ at: 0, ok: true, items: [] }), s({ at: 0, ok: true, items: [] })])).toBe('2 respondidos; todos "Estou bem"')
    expect(checkinSummary([s(), s()])).toBeNull()
  })
})

describe('análise do corpo (tipo "corpo")', () => {
  const text = bodyCoachContext(sample, NOW)!

  it('pedido do corpo e as linhas do corpo do app, sem mudar nada', () => {
    expect(lines(text)[0]).toBe('Sou praticante de musculação focado em hipertrofia. Analise a evolução do meu corpo (peso, medidas e gordura estimada) e se ela combina com o meu treino.')
    expect(lines(text)[2]).toBe('# Fatos calculados pelo app')
    for (const l of bodyFactLines(bodyCompositionFacts(sample.body, sample.settings, NOW))) expect(text).toContain(`\n${l}\n`)
    expect(text).toMatch(/\n- Peso \(média de 7 dias\): /)
  })

  it('treino nas mesmas 12 semanas e pausa com as palavras do treino', () => {
    expect(text).toMatch(/\n- Treino nas mesmas 12 semanas: \d+ de \d+ treinos planejados \(\d+%\)(, com \d+ dias de pausa)?; (\d+ recordes?|nenhum recorde); 1RM estimado subindo em \d+ de \d+ exercícios com 2\+ sessões/)
    expect(text).toMatch(/\n- (Sem pausa recente|Volta de pausa: |Pausa: )/)
  })

  it('nunca leva altura em cm nem fotos', () => {
    const st: AppState = { ...sample, settings: { ...sample.settings, heightCm: 178, sex: 'm' } }
    const t = bodyCoachContext(st, NOW)!
    expect(t).not.toMatch(/178|altura \d|foto/i)
  })

  it('menos de 3 pesagens em 4 semanas: sem análise', () => {
    expect(canAnalyzeBody(sample, NOW)).toBe(true)
    const st: AppState = { ...sample, body: sample.body.filter((b) => b.date < NOW - 28 * DAY) }
    expect(canAnalyzeBody(st, NOW)).toBe(false)
    expect(bodyCoachContext(st, NOW)).toBeNull()
  })
})

describe('situação do ritmo do peso: a mesma do cartão Peso', () => {
  const day = (i: number) => new Date(2026, 11, 15).getTime() - i * DAY
  const weights = (perWeekPct: number): BodyEntry[] =>
    Array.from({ length: 35 }, (_, i) => ({ id: `w${i}`, date: day(34 - i), weight: Math.round(80 * (1 + (perWeekPct / 100) * (i / 7)) * 100) / 100 }))
  const now = new Date(2026, 11, 15, 9).getTime()

  it('ganhar 0,5%/sem e ganhando ~0,1%/sem = devagar (faixa do cartão +0,25 a +0,75)', () => {
    const t = bodyPaceLine(weights(0.1), { kind: 'gain', ratePct: 0.5, since: 0 }, now)!
    expect(t).toMatch(/^- Situação do ritmo no app \(cartão Peso\): devagar\. Meta: ganhar 0,5% do peso por semana; faixa do cartão: \+0,25 a \+0,75%\/semana; ritmo das pesagens dos últimos 28 dias: \+0,1\d?%\/semana\. Use esta situação, não recalcule com outra faixa\.$/)
  })
  it('perder 0,5%/sem e perdendo 1%/sem = rápido demais; manter = fora da faixa: descendo', () => {
    expect(bodyPaceLine(weights(-1), { kind: 'lose', ratePct: 0.5, since: 0 }, now)).toContain('(cartão Peso): rápido demais.')
    expect(bodyPaceLine(weights(-1), { kind: 'maintain', ratePct: 0, since: 0 }, now)).toContain('(cartão Peso): fora da faixa: descendo. Meta: manter o peso (±0,2% por semana);')
  })
  it('sem meta ou sem ritmo ainda: sem linha', () => {
    expect(bodyPaceLine(weights(0.3), undefined, now)).toBeNull()
    expect(bodyPaceLine(weights(0.3).slice(-2), { kind: 'gain', ratePct: 0.5, since: 0 }, now)).toBeNull()
  })
  it('vai no texto do corpo logo depois do ritmo', () => {
    const st: AppState = { ...sample, body: weights(0.1), settings: { ...sample.settings, bodyGoal: { kind: 'gain', ratePct: 0.5, since: 0 } } }
    const t = lines(bodyCoachContext(st, now)!)
    const i = t.findIndex((l) => l.startsWith('- Situação do ritmo no app'))
    expect(t[i - 1]).toMatch(/^- Ritmo do peso: /)
    expect(t[i + 1]).toMatch(/^- Pesagens: /)
  })
})
