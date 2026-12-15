// Gera 12 semanas de treino A/B/C realistas (com afastamento de 3 semanas por dedo quebrado).
import { seedWorkouts } from '../../src/data/seed'
import { buildLibrary } from '../../src/domain/library'
import { writeFileSync } from 'node:fs'

const workouts = seedWorkouts()
const DAY = 86400000
const today = new Date('2026-12-14T10:00:00-03:00').getTime() // segunda
let rnd = 42
const r = () => ((rnd = (rnd * 1103515245 + 12345) % 2 ** 31) / 2 ** 31)
const base: Record<string, number> = {
  'ex-desenv-halter': 18, 'ex-supino-incl-halter': 22, 'ex-puxada-pronada': 50, 'ex-elev-lat-polia': 7.5,
  'ex-leg-press': 200, 'ex-stiff': 60, 'ex-rosca-incl': 10, 'ex-triceps-frances': 14,
  'ex-remada-triangulo': 55, 'ex-supino-maquina': 50, 'ex-rosca-w': 26, 'ex-triceps-testa': 24,
  'ex-elev-lat-halter': 8, 'ex-crucifixo-inv': 35,
}
const grip = new Set(['ex-desenv-halter','ex-supino-incl-halter','ex-puxada-pronada','ex-stiff','ex-rosca-incl','ex-triceps-frances','ex-remada-triangulo','ex-rosca-w','ex-triceps-testa','ex-elev-lat-halter'])
const load: Record<string, number> = { ...base }
const sessions: any[] = []
const days: number[] = []
for (let w = 11; w >= 0; w--) for (const d of [0, 2, 4]) days.push(today - w * 7 * DAY - (7 - d) * DAY + 7 * DAY)
// afastamento: semanas 6,7,8 (a partir do início) sem treino
const gapStart = days[18], gapEnd = days[27]
let i = 0, afterGap = false
for (const t of days) {
  if (t > today - 2 * DAY) continue
  if (t >= gapStart && t < gapEnd) continue
  if (t >= gapEnd && !afterGap) { afterGap = true; for (const k in load) load[k] = Math.round(load[k] * (grip.has(k) ? 0.75 : 0.88) / 2.5) * 2.5 }
  const wk = workouts[i++ % 3]
  let clock = t + 9 * 3600000
  const blocks = wk.blocks.map((b) => ({
    blockId: b.id, rest: b.rest, warmup: b.warmup,
    exercises: b.exercises.map((e) => {
      const L = load[e.id] ?? null
      const sets: any[] = []
      const hit = r() > 0.35
      if (e.type === 'isometric') for (let s = 0; s < e.sets; s++) sets.push({ load: null, reps: e.duration, done: true, doneAt: (clock += 100000) })
      else if (e.type === 'cluster') for (let s = 0; s < e.sets; s++) {
        const partial = !hit && s === e.sets - 1
        sets.push({ load: L, reps: null, done: true, blocks: e.miniBlocks.map(() => true), ...(partial ? { blockReps: e.miniBlocks.map((m, j) => j === e.miniBlocks.length - 1 ? m - 1 : m) } : {}), doneAt: (clock += 120000) })
      } else if (e.type === 'myo') {
        sets.push({ load: L, reps: hit ? 15 : 13, done: true, doneAt: (clock += 60000) })
        for (let s = 0; s < 4; s++) sets.push({ load: L, reps: hit || s < 3 ? 4 : 3, done: true, doneAt: (clock += 20000) })
      } else for (let s = 0; s < e.sets; s++) {
        const reps = hit ? e.repMax : e.repMax - 1 - (s === e.sets - 1 ? 1 : 0)
        sets.push({ load: L, reps, done: true, doneAt: (clock += 110000) })
      }
      if (hit && L != null) load[e.id] = L + e.increment * (r() > 0.5 ? 1 : 0)
      return { exerciseId: e.id, def: e, sets, rir: e.type === 'isometric' ? null : hit ? 2 : 1, ...(r() > 0.92 ? { tags: ['pain'] } : {}) }
    }),
  }))
  sessions.push({ id: `s${i}`, workoutId: wk.id, workoutName: wk.name, startedAt: t + 9 * 3600000, finishedAt: clock + 60000, blocks })
}
const body = [] as any[]
for (let w = 0; w < 12; w++) body.push({ id: `b${w}`, date: days[w * 3], weight: +(83.5 - w * 0.25 + (r() - 0.5) * 0.6).toFixed(1), ...(w % 4 === 0 ? { waist: 90 - w * 0.3, chest: 104, arm: 37 + w * 0.05, thigh: 58, hip: 100 } : {}) })
const events = [
  { id: 'e1', date: days[0], title: 'Início da ficha 1' },
  { id: 'e2', date: gapStart, title: 'Quebrei o dedo', note: 'Tala por 3 semanas' },
  { id: 'e3', date: gapEnd, title: 'Volta aos treinos' },
]
const state = {
  version: 3, format: 'gymapp-backup', exportedAt: new Date(today).toISOString(),
  workouts, sessions, active: null, timer: null,
  settings: { sound: false, shortcutEnabled: true, shortcutName: 'GymTimer', shortcutMinRest: 90, autoShortcut: false, weeklyGoal: 3 },
  meta: { routineName: 'Ficha 1', routineStartedAt: days[0], lastBackupAt: today - 20 * DAY },
  library: buildLibrary(workouts, sessions), body, events, routines: [],
}
writeFileSync(new URL('./amostra-12-semanas.json', import.meta.url), JSON.stringify(state))
console.log('sessões', sessions.length)
