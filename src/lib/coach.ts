import type { Session } from '../types'
import { finishedSessions, metGoal, sessionVolume, setReps } from './progress'
import { dateLabel, duration, num, prescription } from './format'

/**
 * Integração com o Claude.
 * v1: gera um texto e copia para colar no app do Claude (grátis).
 * Para ligar um coach dentro do app depois (opção b), basta criar outro
 * CoachProvider que envie o mesmo contexto para a API da Anthropic.
 */
export interface CoachProvider {
  id: string
  analyze(context: string): Promise<string | void>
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
      const done = e.sets.filter((x) => x.done)
      const parts = done.map((x, idx) => {
        if (e.def.type === 'isometric') return `${e.def.duration}s`
        const label = e.def.type === 'myo' ? (idx === 0 ? 'ativ ' : '') : ''
        const blocks = e.def.type === 'cluster' ? ` (${(x.blocks ?? []).filter(Boolean).length}/${e.def.miniBlocks.length} blocos)` : ''
        return `${label}${num(x.load ?? 0)}kg×${setReps(x, e.def)}${blocks}`
      })
      const rir = e.rir != null ? ` · RIR ${e.rir === 3 ? '3+' : e.rir}` : ''
      const goal = metGoal(e) ? ' · ✅ meta batida' : ''
      const note = e.def.note ? ` · nota: ${e.def.note}` : ''
      lines.push(`- ${tag}${e.def.name} (${prescription(e.def)}): ${parts.join(', ') || 'não feito'}${rir}${goal}${note}`)
    })
  }
  return lines.join('\n')
}

export function coachContext(sessions: Session[], focus?: Session, count = 6): string {
  const recent = finishedSessions(sessions).slice(0, count)
  const head =
    'Sou praticante de musculação focado em hipertrofia (Cluster Sets, Superséries Antagonistas e Myo-Reps). ' +
    'Halteres: carga de 1 halter. RIR anotado só na série mais pesada. ' +
    'Analise meu treino, aponte onde subir ou manter carga e qualquer sinal de estagnação.'
  const parts = [head, '']
  if (focus) parts.push('# Treino de hoje', sessionText(focus), '')
  const others = recent.filter((s) => s.id !== focus?.id)
  if (others.length) parts.push('# Treinos anteriores', ...others.map(sessionText))
  return parts.join('\n')
}
