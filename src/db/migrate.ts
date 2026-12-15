import { SCHEMA_VERSION, type AppState, type Session } from '../types'
import { DEFAULT_SETTINGS } from '../lib/defaults'
import { buildLibrary } from '../domain/library'

/**
 * Converte dados de qualquer versão conhecida (localStorage v1, backups v1 e v2)
 * para o formato atual e valida a estrutura. Lança erro descritivo se algo não bater.
 */
export function migrateData(input: unknown): AppState {
  if (!input || typeof input !== 'object') throw new Error('o conteúdo não é um objeto JSON')
  const d = input as Record<string, unknown>
  const version = typeof d.version === 'number' ? d.version : 1
  if (version > SCHEMA_VERSION) throw new Error(`versão ${version} é mais nova que este app (${SCHEMA_VERSION}); atualize o app`)

  let state = {
    version: SCHEMA_VERSION,
    workouts: d.workouts,
    sessions: d.sessions,
    active: d.active ?? null,
    timer: d.timer ?? null,
    settings: { ...DEFAULT_SETTINGS, ...((d.settings as object) ?? {}) },
    meta: (d.meta as object) ?? {},
    library: d.library,
    body: d.body ?? [],
    events: d.events ?? [],
    routines: d.routines ?? [],
  } as AppState

  if (version < 2) state = v1toV2(state)
  if (version < 3) state = v2toV3(state)
  validateState(state)
  return state
}

/** v1 → v2: "bumped" (carga já aumentada) vira "suggestUp" e ganha o bloco meta. */
function v1toV2(s: AppState): AppState {
  const fix = (session: Session | null) => {
    if (!session || !Array.isArray(session.blocks)) return
    for (const b of session.blocks)
      for (const e of b.exercises ?? []) {
        const old = e as typeof e & { bumped?: boolean }
        if (old.bumped) old.suggestApplied = true
        delete old.bumped
      }
  }
  if (Array.isArray(s.sessions)) s.sessions.forEach(fix)
  fix(s.active)
  return s
}

/** v2 → v3: cria a biblioteca de exercícios a partir das fichas e do histórico. */
function v2toV3(s: AppState): AppState {
  if (!Array.isArray(s.workouts) || !Array.isArray(s.sessions)) return s
  s.library = buildLibrary(s.workouts, s.sessions, Array.isArray(s.library) ? s.library : [])
  const first = s.sessions.reduce((m, x) => Math.min(m, x.startedAt ?? m), Date.now())
  s.meta = { routineName: 'Ficha 1', routineStartedAt: first, ...s.meta }
  return s
}

function fail(path: string, msg: string): never {
  throw new Error(`${path}: ${msg}`)
}

export function validateState(s: AppState) {
  if (!Array.isArray(s.workouts)) fail('workouts', 'ausente ou não é lista')
  if (!Array.isArray(s.sessions)) fail('sessions', 'ausente ou não é lista')
  if (!Array.isArray(s.library)) fail('library', 'ausente ou não é lista')
  for (const k of ['body', 'events', 'routines'] as const) if (!Array.isArray(s[k])) fail(k, 'não é lista')
  s.workouts.forEach((w, i) => {
    const p = `workouts[${i}]`
    if (typeof w?.id !== 'string' || typeof w.name !== 'string') fail(p, 'sem id ou nome')
    if (!Array.isArray(w.blocks)) fail(p, 'sem blocos')
    w.blocks.forEach((b, j) => {
      if (!Array.isArray(b?.exercises) || b.exercises.length === 0) fail(`${p}.blocks[${j}]`, 'sem exercícios')
      b.exercises.forEach((e, k) => {
        if (typeof e?.id !== 'string' || typeof e.type !== 'string') fail(`${p}.blocks[${j}].exercises[${k}]`, 'exercício inválido')
      })
    })
  })
  const checkSession = (x: Session, p: string) => {
    if (typeof x?.id !== 'string' || typeof x.startedAt !== 'number') fail(p, 'sem id ou data')
    if (!Array.isArray(x.blocks)) fail(p, 'sem blocos')
    x.blocks.forEach((b, j) =>
      (b?.exercises ?? fail(`${p}.blocks[${j}]`, 'sem exercícios')).forEach((e, k) => {
        if (!e?.def || !Array.isArray(e.sets)) fail(`${p}.blocks[${j}].exercises[${k}]`, 'registro inválido')
      }),
    )
  }
  s.sessions.forEach((x, i) => checkSession(x, `sessions[${i}]`))
  if (s.active) checkSession(s.active, 'active')
  const ids = new Set<string>()
  for (const x of s.sessions) {
    if (ids.has(x.id)) fail('sessions', `id repetido ${x.id}`)
    ids.add(x.id)
  }
}
