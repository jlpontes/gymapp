import type { Equipment, Exercise } from '../types'

export const kg = (n: number | null | undefined) =>
  n == null ? '–' : `${Number.isInteger(n) ? n : n.toFixed(1).replace('.', ',')} kg`

export const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

export function parseNum(s: string): number | null {
  const t = s.trim().replace(',', '.')
  if (t === '') return null
  const n = Number(t)
  return Number.isFinite(n) ? n : null
}

export const clock = (sec: number) => {
  const s = Math.max(0, Math.ceil(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const duration = (ms: number) => {
  const min = Math.round(ms / 60000)
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)}h${String(min % 60).padStart(2, '0')}`
}

export const dateLabel = (ts: number) =>
  new Date(ts).toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: 'short' })

export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  dumbbell: 'Halteres (peso de 1 halter)',
  barbell: 'Barra',
  cable: 'Polia',
  machine: 'Máquina',
  legpress: 'Leg Press',
  bodyweight: 'Peso corporal',
}

export const TYPE_LABEL = {
  traditional: 'Tradicional',
  cluster: 'Cluster Set',
  myo: 'Myo-Reps',
  isometric: 'Isometria',
} as const

export function prescription(ex: Exercise): string {
  switch (ex.type) {
    case 'traditional':
      return `${ex.sets}× ${ex.repMin}-${ex.repMax}`
    case 'cluster':
      return `${ex.sets}× (${ex.miniBlocks.join('+')}) · micro ${ex.microRest}s`
    case 'myo':
      return `1× ${ex.repMin}-${ex.repMax} + ${ex.miniSets}× ${ex.miniReps} · pausa ${ex.microRest}s`
    case 'isometric':
      return `${ex.sets}× ${ex.duration}s`
  }
}

/** Prescrição curta para listas (sem pausas). */
export function shortPrescription(ex: Exercise): string {
  switch (ex.type) {
    case 'traditional':
      return `${ex.sets} × ${ex.repMin}-${ex.repMax}`
    case 'cluster':
      return `${ex.sets} × (${ex.miniBlocks.join('+')})`
    case 'myo':
      return `${ex.repMin}-${ex.repMax} + ${ex.miniSets}×${ex.miniReps}`
    case 'isometric':
      return `${ex.sets} × ${ex.duration}s`
  }
}

/** Data para `<input type="date">` (AAAA-MM-DD, hora local). */
export const toInputDate = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** Início do dia (hora local) de um valor de `<input type="date">`. */
export const fromInputDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}
