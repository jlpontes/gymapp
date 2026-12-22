import { describe, expect, it } from 'vitest'
import sampleText from '../../e2e/amostra/amostra-12-semanas.json?raw'
import { parseBackupText } from '../lib/backup'
import { finishedSessions } from '../lib/progress'
import type { AppState, Exercise } from '../types'
import { suggestContext, suggestLoad } from './suggest'

/** 12 semanas de exemplo (as mesmas das capturas e do e2e): A/B/C, Cluster, Myo, isometria e pausa de 3 semanas. */
const sample: AppState = parseBackupText(sampleText).state
const defs: Exercise[] = sample.workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises))
/** Datas em que o motor é consultado: o começo de cada treino do exemplo e o dia seguinte ao último. */
const chrono = [...finishedSessions(sample.sessions)].reverse()
const moments = [...chrono.map((s) => s.startedAt), new Date('2026-12-15T09:00:00-03:00').getTime()]
const ctxAt = (now: number) =>
  suggestContext({ ...sample, sessions: sample.sessions.filter((s) => s.finishedAt != null && s.startedAt < now) }, now)

describe('regra de ouro: as regras de progressão não mudaram', () => {
  it('o motor sugere exatamente as mesmas cargas de antes para as 12 semanas de exemplo', () => {
    // Uma linha por exercício: o que o motor sugeria no começo de cada treino (carga + origem; "·" = sem sugestão).
    // Se este teste quebrar, alguma regra de progressão mudou: isso é decisão do dono (docs/DECISOES.md).
    const lines = defs.map((def) => {
      const seq = moments.map((now) => {
        const s = suggestLoad(def, ctxAt(now))
        return s ? `${s.load}${s.source[0]}` : '·'
      })
      return `${def.id}: ${seq.join(' ')}`
    })
    expect(lines.join('\n')).toMatchInlineSnapshot(`
      "ex-desenv-halter: · 20p 20p 20p 22p 22p 22p 24p 24p 24p 26p 26p 26p · · · 26p 26p 20r 22r 22r 22r 22r 22r 22r
      ex-supino-incl-halter: · 24p 24p 24p 26p 26p 26p 28p 28p 28p · · · 28p 28p 28p 28p 28p 22r · · · 22r 22r 22r
      ex-puxada-pronada: · 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p 52.5p · · · 52.5p 52.5p 45r 42.5r 42.5r 42.5r 42.5r 42.5r 42.5r
      ex-elev-lat-polia: · · · · · · · 10p 10p 10p 12.5p 12.5p 12.5p · · · 12.5p 12.5p 7.5r 12.5p 12.5p 12.5p · · ·
      ex-wall-sit: · · · · · · · · · · · · · · · · · · · · · · · · ·
      ex-leg-press: · · 205p 205p 205p 205p 205p 205p 205p 205p 205p 210p 210p 210p · · · · 190r 190r 205r 205r 205r 205r 205r
      ex-stiff: · · · · · 62p 62p 62p 62p 62p 62p 62p 62p 62p · · · 62p 54r 54r 51r 51r 51r 51r 51r
      ex-rosca-incl: · 6s 12p 12p 12p 14p 14p 14p · · · · · · · · · · 12r 12r · · · · ·
      ex-triceps-frances: · 16s · · · 16p 16p 16p · · · · · · · · · · 14r 14r · · · 14.5r 14.5r
      ex-remada-triangulo: · 42.5s 42.5s · · · · · · 57.5p 57.5p 57.5p 60p 60p 60p 62.5p 62.5p 62.5p 52.5r 52.5r 52.5r 50r 50r 50r 52.5r
      ex-supino-maquina: · 47.5s 47.5s 52.5p 52.5p 52.5p · · · 55p 55p 55p 57.5p 57.5p 57.5p 57.5p 57.5p 57.5p 52.5r 52.5r 52.5r 55r 55r 55r 57.5r
      ex-rosca-w: · 20s 20s · · · 28p 28p 28p · · · 28p 28p 28p · · · 22r 22r 22r · · · 22r
      ex-triceps-testa: · 20s 20s · · · · · · 26p 26p 26p 28p 28p 28p 30p 30p 30p 26r 26r 26r 27r 27r 27r ·
      ex-elev-lat-halter: · 6s 6s 10p 10p 10p · · · 12p 12p 12p · · · · · · 10r 10r 10r · · · 12r
      ex-crucifixo-inv: · 22.5s 22.5s 37.5p 37.5p 37.5p · · · · · · 37.5p 37.5p 37.5p 37.5p 37.5p 37.5p 32.5r 32.5r 32.5r · · · ·"
    `)
  })
})
