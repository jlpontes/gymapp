import { describe, expect, it } from 'vitest'
import sampleText from '../../e2e/amostra/amostra-12-semanas.json?raw'
import { parseBackupText } from './backup'
import { coachContext } from './coach'
import { finishedSessions } from './progress'
import type { AppState, Session } from '../types'

/*
 * Regra de ouro da análise de TREINO (pedido sem `tipo`): o texto enviado ao Coach não pode mudar.
 * Os arquivos em __golden__/ foram gravados ANTES das análises novas (exercício, período, corpo) e o
 * Coach só garante a mesma resposta de antes se o texto for idêntico byte a byte.
 * Se este teste quebrar, alguma mudança mexeu no texto do treino: desfaça, ou combine com o dono
 * (e com o prompt/casos do gymcoach) antes de gravar de novo.
 */

const sample: AppState = parseBackupText(sampleText).state
const NOW = new Date('2026-12-15T09:00:00-03:00').getTime()
const DAY = 86_400_000

/** A amostra com check-in, nota, lesão aberta e cintura: passa por todas as linhas gerais dos fatos. */
function richer(): AppState {
  const st: AppState = structuredClone(sample)
  const done = finishedSessions(st.sessions)
  const last = done[0]
  last.checkin = { at: last.startedAt, items: ['poorSleep', 'pain'], painPart: 'shoulder', bodyBattery: 34, note: 'Ombro direito\nincomodou no supino' }
  last.note = 'Treino corrido; academia cheia.'
  const supino = last.blocks.flatMap((b) => b.exercises).find((e) => e.exerciseId === 'ex-supino-incl-halter')
  if (supino) supino.tags = ['dor']
  st.events.push({ id: 'g-inj', date: NOW - 10 * DAY, title: 'Ombro direito', kind: 'injury', bodyPart: 'shoulder' })
  st.body.push({ id: 'g-w', date: NOW - DAY, weight: 80.4, waist: 86.5 })
  return st
}

describe('análise de treino: texto idêntico ao de antes das análises novas', () => {
  it('treino mais recente (resumo do treino)', async () => {
    const latest = finishedSessions(sample.sessions)[0]
    await expect(coachContext(sample, latest, NOW)).toMatchFileSnapshot('./__golden__/treino-recente.txt')
  })

  it('Histórico geral (sem treino escolhido)', async () => {
    await expect(coachContext(sample, undefined, NOW)).toMatchFileSnapshot('./__golden__/treino-historico.txt')
  })

  it('treino antigo aberto no Histórico (antes da pausa)', async () => {
    const old: Session = finishedSessions(sample.sessions)[8]
    await expect(coachContext(sample, old, NOW)).toMatchFileSnapshot('./__golden__/treino-antigo.txt')
  })

  it('com check-in, dor, nota, lesão e cintura', async () => {
    const st = richer()
    await expect(coachContext(st, finishedSessions(st.sessions)[0], NOW)).toMatchFileSnapshot('./__golden__/treino-completo.txt')
  })
})
