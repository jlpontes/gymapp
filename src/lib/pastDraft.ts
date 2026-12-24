import type { PastDraft } from '../domain/freeWorkout'

/**
 * Rascunho do "Registrar treino que já fiz": fechar a folha ou o app sem querer não perde o que foi digitado.
 * Fica só neste aparelho (localStorage), fora do banco e do backup, e some ao salvar.
 */
export const PAST_DRAFT_KEY = 'gymapp:treino-passado'

export function parsePastDraft(raw: string | null): PastDraft | null {
  if (!raw) return null
  try {
    const d = JSON.parse(raw) as Partial<PastDraft> | null
    if (!d || typeof d.day !== 'number' || !Number.isFinite(d.day) || !Array.isArray(d.exercises)) return null
    const exercises = d.exercises.filter((e) => typeof e?.lib?.id === 'string' && typeof e.lib.name === 'string' && Array.isArray(e.sets) && e.sets.every((s) => s && typeof s === 'object'))
    return { day: d.day, minutes: typeof d.minutes === 'number' ? d.minutes : null, note: typeof d.note === 'string' ? d.note : '', exercises }
  } catch {
    return null
  }
}

export function loadPastDraft(): PastDraft | null {
  try {
    return parsePastDraft(localStorage.getItem(PAST_DRAFT_KEY))
  } catch {
    return null
  }
}

/** Guarda o rascunho (null = apaga). Sem espaço ou sem acesso, só não guarda. */
export function storePastDraft(d: PastDraft | null): void {
  try {
    if (d) localStorage.setItem(PAST_DRAFT_KEY, JSON.stringify(d))
    else localStorage.removeItem(PAST_DRAFT_KEY)
  } catch {
    // o que foi digitado continua na tela, só não fica guardado
  }
}
