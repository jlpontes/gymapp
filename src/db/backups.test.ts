import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { GymDB } from './db'
import { listSnapshots, loadAll, mergeStates, writeAll } from './repo'
import { migrateData } from './migrate'
import { initialState } from '../lib/defaults'
import { backupJson } from '../lib/storage'
import { parseBackupText } from '../lib/backup'
import { SCHEMA_VERSION, type AppState, type Session } from '../types'

/**
 * Backups reais gerados pelo código de cada versão antiga do app (ver docs/DADOS.md).
 * Regra: estes arquivos NUNCA são editados. A cada nova SCHEMA_VERSION, acrescente um
 * arquivo novo exportado pela versão anterior e o hash dele em CONGELADOS.
 */
const FIXTURES = import.meta.glob<string>('./fixtures/*.json', { query: '?raw', import: 'default', eager: true })

const CONGELADOS: Record<string, string> = {
  'backup-formato1-app-v1.json': '0d094a73953734ac65f3ee78740adba95086dbb8a3ecb0fd9fa144aa31d5d2e5',
  'backup-formato1-app-v2.json': 'e960055fac552d104ec2ee424aadf3fcf2f5c55f5a20dad5710bcab8def2e680',
  'backup-formato2-app-v3.json': '2080e1b44224229c6cc040232c1802a1192284978c7763d98eb7947933d6a9ff',
  'backup-formato3-app-v4.json': '07980120e0533f4e944185b279d7ce6e0f2e3a9aa7604674e6852d4453cd3405',
  // 0.4.2 (formato 3), com o corpo variado: 5 medidas antigas, nota, registro só de medidas, dois registros no mesmo dia
  'backup-formato3-app-v0.4.2.json': '8a174fc9754b27bdd9733194674d0c35449258216ce04121b59db0e97d79fd92',
}

const files = Object.entries(FIXTURES).map(([path, raw]) => ({ name: path.split('/').pop()!, raw }))

async function sha256(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** O que importa de um treino: quais séries foram feitas, com que carga e reps. */
const essence = (s: Session) => ({
  id: s.id,
  workoutId: s.workoutId,
  startedAt: s.startedAt,
  finishedAt: s.finishedAt,
  sets: s.blocks.map((b) => b.exercises.map((e) => ({ id: e.exerciseId, rir: e.rir, sets: e.sets }))),
})

let n = 0

describe('backups antigos sempre importam', () => {
  it('existe um backup de exemplo para cada formato, do 1 ao atual', () => {
    for (let v = 1; v <= SCHEMA_VERSION; v++) {
      expect(files.some((f) => f.name.startsWith(`backup-formato${v}-`)), `falta backup do formato ${v}`).toBe(true)
    }
  })

  it('pelo menos um backup de exemplo tem registros do corpo (para o teste abaixo valer)', () => {
    expect(files.some((f) => (JSON.parse(f.raw).body ?? []).length > 0)).toBe(true)
  })

  it('os backups de exemplo nunca foram editados', async () => {
    expect(files.map((f) => f.name).sort()).toEqual(Object.keys(CONGELADOS).sort())
    for (const f of files) expect(await sha256(f.raw), f.name).toBe(CONGELADOS[f.name])
  })

  describe.each(files)('$name', ({ raw }) => {
    const original = JSON.parse(raw)

    it('migra para o formato atual sem perder treinos, séries nem o treino em andamento', () => {
      const state = migrateData(JSON.parse(raw))
      expect(state.version).toBe(SCHEMA_VERSION)
      expect(state.sessions.map(essence)).toEqual(original.sessions.map(essence))
      expect(state.active && essence(state.active)).toEqual(essence(original.active))
      expect(state.workouts).toHaveLength(original.workouts.length)
      expect(state.settings.sound).toBe(original.settings.sound)
      // peso e medidas chegam iguais
      expect(state.body).toEqual(original.body ?? [])
      // todo exercício do histórico tem entrada na biblioteca
      const lib = new Set(state.library.map((e) => e.id))
      for (const s of state.sessions) for (const b of s.blocks) for (const e of b.exercises) expect(lib.has(e.exerciseId)).toBe(true)
      // campo antigo "bumped" vira "suggestApplied"
      expect(JSON.stringify(state)).not.toContain('"bumped"')
      // registros do corpo (peso, cintura...) voltam iguais; formatos sem corpo viram lista vazia
      expect(state.body).toEqual(original.body ?? [])
    })

    it('mesclar num iPhone novo traz todos os treinos', () => {
      const merged = mergeStates(initialState(), migrateData(JSON.parse(raw)))
      expect(merged.sessions.map((s) => s.id)).toEqual(original.sessions.map((s: Session) => s.id))
      expect(merged.body).toEqual(original.body ?? [])
    })

    it('vindo do armazenamento antigo, abre, grava e reabre igual', async () => {
      const db = new GymDB(`fixture-${n++}`)
      const r = await loadAll({ db, readLegacy: () => raw })
      if (!r.ok) throw new Error(r.error)
      expect(r.migrated).toBe(true)
      expect(await listSnapshots(db)).toHaveLength(1)
      const again = await loadAll({ db, readLegacy: () => null })
      if (!again.ok) throw new Error(again.error)
      expect(again.state.sessions.map(essence).sort((a, b) => a.startedAt - b.startedAt)).toEqual(original.sessions.map(essence))
      expect(again.state.active?.id).toBe(original.active.id)
      expect(again.state.body).toEqual(original.body ?? [])
    })
  })
})

/** Campos opcionais da 0.5 (corpo): o formato continua 3, então só precisam voltar iguais. */
describe('campos opcionais do corpo (0.5)', () => {
  const withBody = (): AppState => {
    const s = migrateData(JSON.parse(files.find((f) => f.name === 'backup-formato3-app-v0.4.2.json')!.raw))
    s.body.push({
      id: 'novo-1',
      date: new Date(2026, 11, 21).getTime(),
      weight: 81.9,
      waist: 85.5,
      neck: 38.5,
      shoulders: 121,
      forearm: 30.5,
      calf: 38,
      bodyFat: 17.5,
      bodyFatMethod: 'bioimpedance',
      note: 'balança nova',
    })
    s.settings = { ...s.settings, heightCm: 178, sex: 'm', bodyGoal: { kind: 'gain', ratePct: 0.25, targetWeight: 84, since: new Date(2026, 11, 1).getTime() } }
    return s
  }

  it('um backup com os campos novos volta igual (exportar e importar)', () => {
    const s = withBody()
    const back = parseBackupText(backupJson(s)).state
    expect(back.body).toEqual(s.body)
    expect(back.settings).toEqual(s.settings)
  })

  it('gravados no iPhone, reabrem iguais', async () => {
    const s = withBody()
    const db = new GymDB(`fixture-${n++}`)
    await writeAll(s, db)
    const r = await loadAll({ db, readLegacy: () => null })
    if (!r.ok) throw new Error(r.error)
    expect(r.state.body).toEqual(s.body)
    expect(r.state.settings).toEqual(s.settings)
  })

  it('mesclar acrescenta os registros novos do corpo e mantém a meta do iPhone', () => {
    const here = initialState()
    here.settings = { ...here.settings, heightCm: 180 }
    const merged = mergeStates(here, withBody())
    expect(merged.body.find((e) => e.id === 'novo-1')?.bodyFatMethod).toBe('bioimpedance')
    expect(merged.settings.heightCm).toBe(180)
    expect(merged.settings.bodyGoal).toBeUndefined()
  })
})
