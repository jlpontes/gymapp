import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { GymDB } from './db'
import { addSnapshot, listSnapshots, loadAll, writeAll } from './repo'
import { importPhotos, listPhotoIndex, photosForBackup, setPhotoDate } from './photos'
import { buildBackupZip, readBackupZip, ZIP_MANIFEST, type ZipPhoto } from '../lib/zip'
import {
  applyImport,
  backupRisk,
  friendlyError,
  parseBackupText,
  readBackupFile,
  riskText,
  runImport,
  type IncomingBackup,
} from '../lib/backup'
import { backupJson } from '../lib/storage'
import { initialState } from '../lib/defaults'
import { SCHEMA_VERSION, type AppState } from '../types'

/**
 * Importar backup sem nunca perder nada: arquivos ruins, ZIP com fotos, importação interrompida,
 * falta de espaço, backup de versão mais nova e importar duas vezes.
 */
const FIXTURES = import.meta.glob<string>('./fixtures/*.json', { query: '?raw', import: 'default', eager: true })
const fixtures = Object.entries(FIXTURES).map(([path, raw]) => ({ name: path.split('/').pop()!, raw }))
const v4 = fixtures.find((f) => f.name === 'backup-formato3-app-v4.json')!.raw

const DAY = 86_400_000
const JPEG = (n: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, n, n, n, 0xff, 0xd9])
const photo = (id: string, date: number, n = 1): ZipPhoto => ({ id, date, pose: 'front', w: 3, h: 4, type: 'image/jpeg', bytes: JPEG(n) })
const blob = (bytes: Uint8Array) => new Blob([bytes as Uint8Array<ArrayBuffer>])

let db: GymDB
let n = 0
beforeEach(() => {
  db = new GymDB(`importar-${n++}`)
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** Faz o papel do replaceAll do store: cópia interna e gravação, no banco de teste. */
async function phone(state: AppState = initialState()) {
  await writeAll(state, db)
  let current = state
  const replaceAll = async (next: AppState, reason: string) => {
    await addSnapshot(current, reason, db)
    await writeAll(next, db)
    current = next
  }
  return { get state() { return current }, replaceAll }
}

async function stored() {
  const r = await loadAll({ db, readLegacy: () => null })
  if (!r.ok) throw new Error(r.error)
  return r.state
}

const readErr = async (bytes: Uint8Array | string) =>
  readBackupFile(blob(typeof bytes === 'string' ? strToU8(bytes) : bytes)).then(
    () => '',
    (e: Error) => e.message,
  )

describe('backup completo (ZIP)', () => {
  it('leva o mesmo backup.json do backup simples e as fotos com data, pose e tamanho', () => {
    const json = backupJson(JSON.parse(v4))
    const photos = [photo('a', 1000, 1), photo('b', 2000, 2)]
    const z = readBackupZip(buildBackupZip(json, photos))
    expect(z.json).toBe(json)
    expect(z.badPhotos).toBe(0)
    expect(z.photos.map(({ id, date, pose, w, h }) => ({ id, date, pose, w, h }))).toEqual(photos.map(({ id, date, pose, w, h }) => ({ id, date, pose, w, h })))
    expect(z.photos.map((p) => [...p.bytes])).toEqual(photos.map((p) => [...p.bytes]))
  })

  it.each(fixtures)('$name também importa dentro de um ZIP', async ({ raw }) => {
    const fromJson = await readBackupFile(blob(strToU8(raw)))
    const fromZip = await readBackupFile(blob(buildBackupZip(raw, [photo('x', 5)])))
    expect(fromZip.kind).toBe('zip')
    expect(fromZip.state).toEqual(fromJson.state)
    expect(fromZip.photos).toHaveLength(1)
  })

  it('aceita ZIP só com o backup.json, ou com tudo dentro de uma pasta (recompactado no computador)', async () => {
    expect((await readBackupFile(blob(zipSync({ 'backup.json': strToU8(v4) })))).photos).toEqual([])
    const nested = zipSync({ 'GymApp/backup.json': strToU8(v4), '__MACOSX/GymApp/._backup.json': strToU8('x') })
    expect((await readBackupFile(blob(nested))).state.sessions).toHaveLength(5)
  })

  it('foto com a data corrigida volta igual pelo backup completo (a data vai no manifesto; formato continua 3)', async () => {
    await importPhotos([photo('a', 10, 7), photo('b', 20, 8)], db)
    const antiga = new Date(2026, 8, 14).getTime()
    expect(await setPhotoDate('a', antiga, db)).toBe(true)
    expect(await setPhotoDate('nao-existe', antiga, db)).toBe(false)
    const z = readBackupZip(buildBackupZip(v4, await photosForBackup(db)))
    const outro = new GymDB(`importar-${n++}`)
    await importPhotos(z.photos, outro)
    const datas = Object.fromEntries((await listPhotoIndex(outro)).map((p) => [p.id, p.date]))
    expect(datas).toEqual({ a: antiga, b: 20 })
    expect(Object.fromEntries((await listPhotoIndex(db)).map((p) => [p.id, p.date]))).toEqual(datas)
  })

  it('exporta do banco e devolve as fotos iguais', async () => {
    await importPhotos([photo('a', 10, 7), photo('b', 20, 8)], db)
    const z = readBackupZip(buildBackupZip(v4, await photosForBackup(db)))
    expect(z.photos.map((p) => p.id)).toEqual(['a', 'b'])
    expect([...z.photos[0].bytes]).toEqual([...JPEG(7)])
  })
})

describe('arquivos ruins: mensagem clara e nada muda', () => {
  it.each(fixtures)('$name cortado no meio', async ({ raw }) => {
    expect(await readErr(raw.slice(0, Math.floor(raw.length / 2)))).toMatch(/incompleto/)
  })

  it('formatos errados', async () => {
    expect(await readErr('')).toMatch(/vazio/)
    expect(await readErr('   ')).toMatch(/vazio/)
    expect(await readErr('[1,2,3]')).toMatch(/não é um backup do GymApp/)
    expect(await readErr('{"nome":"planilha"}')).toMatch(/não é um backup do GymApp/)
    expect(await readErr('{"format":"outro-app","workouts":[],"sessions":[]}')).toMatch(/não é um backup do GymApp/)
    expect(await readErr('olá')).toMatch(/não é um JSON válido/)
    expect(await readErr(JPEG(1))).toMatch(/não é um JSON válido/)
    expect(await readErr('{"workouts": 3}')).toMatch(/danificado/)
  })

  it('ZIP sem backup.json, ZIP danificado e backup.json ruim dentro do ZIP', async () => {
    expect(await readErr(zipSync({ 'fotos/a.jpg': JPEG(1) }))).toMatch(/não tem o backup\.json/)
    const zip = buildBackupZip(v4, [photo('a', 1)])
    expect(await readErr(zip.slice(0, zip.length - 30))).toMatch(/ZIP está danificado ou incompleto/)
    expect(await readErr(zipSync({ 'backup.json': strToU8(v4.slice(0, 500)) }))).toMatch(/incompleto/)
  })

  it('foto danificada fica de fora; o resto entra', async () => {
    const manifest = {
      format: 'gymapp-fotos',
      version: 1,
      photos: [
        { id: 'ok', date: 1, pose: 'side', w: 1, h: 1, file: 'fotos/ok.jpg' },
        { id: 'sem-arquivo', date: 1, pose: 'front', file: 'fotos/nao-existe.jpg' },
        { id: 'nao-e-imagem', date: 1, pose: 'front', file: 'fotos/texto.jpg' },
        { id: 'pose-ruim', date: 1, pose: 'cima', file: 'fotos/ok.jpg' },
        { date: 1, pose: 'front', file: 'fotos/ok.jpg' },
        { id: 'ok', date: 1, pose: 'side', file: 'fotos/ok.jpg' }, // repetida: entra uma vez
      ],
    }
    const zip = zipSync({ 'backup.json': strToU8(v4), [ZIP_MANIFEST]: strToU8(JSON.stringify(manifest)), 'fotos/ok.jpg': JPEG(1), 'fotos/texto.jpg': strToU8('oi') })
    const b = await readBackupFile(blob(zip))
    expect(b.photos.map((p) => p.id)).toEqual(['ok'])
    expect(b.badPhotos).toBe(4)
    expect(b.state.sessions).toHaveLength(5)
  })

  it('lista de fotos ilegível: os dados entram, as fotos ficam de fora com aviso', async () => {
    const zip = zipSync({ 'backup.json': strToU8(v4), [ZIP_MANIFEST]: strToU8('{"photos": ['), 'fotos/a.jpg': JPEG(1), 'fotos/b.jpg': JPEG(2) })
    const b = await readBackupFile(blob(zip))
    expect(b.photos).toEqual([])
    expect(b.badPhotos).toBe(2)
  })

  it('backup de versão mais nova que o app é recusado (JSON, ZIP e fotos) e nada é gravado', async () => {
    const future = JSON.stringify({ ...JSON.parse(v4), version: SCHEMA_VERSION + 1 })
    expect(await readErr(future)).toMatch(/versão mais nova do GymApp.*Atualize o app/)
    expect(await readErr(buildBackupZip(future, []))).toMatch(/versão mais nova/)
    const futurePhotos = zipSync({ 'backup.json': strToU8(v4), [ZIP_MANIFEST]: strToU8('{"format":"gymapp-fotos","version":2,"photos":[]}') })
    expect(await readErr(futurePhotos)).toMatch(/fotos deste ZIP são de uma versão mais nova/)
    // a leitura nunca toca no banco
    const p = await phone()
    expect((await stored()).sessions).toEqual(p.state.sessions)
    expect(await listSnapshots(db)).toEqual([])
  })
})

describe('importar de verdade', () => {
  const zipBackup = async (photos: ZipPhoto[]) => readBackupFile(blob(buildBackupZip(v4, photos)))

  it('mesclar um ZIP traz treinos e fotos, com cópia interna antes', async () => {
    const p = await phone()
    const r = await runImport(p.state, await zipBackup([photo('a', 1), photo('b', 2)]), 'merge', p.replaceAll, db)
    expect(r.addedPhotos).toBe(2)
    expect((await stored()).sessions).toHaveLength(5)
    expect((await listPhotoIndex(db)).map((x) => x.id).sort()).toEqual(['a', 'b'])
    expect((await listSnapshots(db))[0].reason).toBe('Antes de mesclar um backup')
  })

  it('importar o mesmo arquivo duas vezes não duplica nada (mesclar e substituir)', async () => {
    const p = await phone()
    const b = await zipBackup([photo('a', 1), photo('b', 2)])
    await runImport(p.state, b, 'merge', p.replaceAll, db)
    const once = await stored()
    const again = await runImport(p.state, b, 'merge', p.replaceAll, db)
    expect(again.addedPhotos).toBe(0)
    const twice = await stored()
    expect(twice.sessions.map((s) => s.id).sort()).toEqual(once.sessions.map((s) => s.id).sort())
    expect(twice.workouts).toHaveLength(once.workouts.length)
    expect(twice.library).toHaveLength(once.library.length)
    expect(twice.meta).toEqual(once.meta)
    await runImport(p.state, b, 'replace', p.replaceAll, db)
    expect(await db.photos.count()).toBe(2)
    expect((await stored()).sessions).toHaveLength(5)
  })

  it('fotos do iPhone nunca são apagadas, nem ao substituir; foto com mesmo id não é trocada', async () => {
    const p = await phone()
    await importPhotos([photo('minha', 1, 9), photo('a', 1, 9)], db)
    await runImport(p.state, await zipBackup([photo('a', 1, 1), photo('b', 2)]), 'replace', p.replaceAll, db)
    const all = await db.photos.toArray()
    expect(all.map((x) => x.id).sort()).toEqual(['a', 'b', 'minha'])
    const a = all.find((x) => x.id === 'a')!
    expect([...new Uint8Array(await a.blob.arrayBuffer())]).toEqual([...JPEG(9)])
  })

  it('sem espaço para as fotos: nada muda (nem fotos, nem dados) e a mensagem diz o que fazer', async () => {
    const p = await phone()
    await importPhotos([photo('antiga', 1)], db)
    const before = await stored()
    vi.spyOn(db.photos, 'bulkAdd').mockRejectedValue(new DOMException('sem espaço', 'QuotaExceededError'))
    const replace = vi.fn(p.replaceAll)
    const err = await runImport(p.state, await zipBackup([photo('a', 1), photo('b', 2)]), 'merge', replace, db).catch((e: Error) => e.message)
    expect(err).toMatch(/espaço livre.*Nada foi alterado/)
    expect(replace).not.toHaveBeenCalled()
    expect((await db.photos.toArray()).map((x) => x.id)).toEqual(['antiga'])
    expect(await stored()).toEqual(before)
  })

  it('sem espaço ao gravar os dados: o banco continua inteiro (a troca é tudo ou nada)', async () => {
    const p = await phone(JSON.parse(JSON.stringify((await readBackupFile(blob(strToU8(v4)))).state)) as AppState)
    const before = await stored()
    expect(before.sessions).toHaveLength(5)
    // writeAll apaga os treinos e grava de novo: se a gravação falha no meio, nada pode sumir
    vi.spyOn(db.sessions, 'bulkPut').mockRejectedValue(new DOMException('sem espaço', 'QuotaExceededError'))
    const other = { ...initialState(), meta: {} }
    const err = await runImport(p.state, { kind: 'json', state: other, photos: [], badPhotos: 0 }, 'replace', p.replaceAll, db).catch((e: Error) => e.message)
    expect(err).toMatch(/espaço livre.*continuam como estavam/)
    vi.restoreAllMocks()
    expect(await stored()).toEqual(before)
  })

  it('interrompida depois das fotos e antes dos dados: nada se perde e repetir completa sem duplicar', async () => {
    const p = await phone()
    const b = await zipBackup([photo('a', 1), photo('b', 2)])
    const crash = vi.fn(async () => {
      throw new Error('o app foi fechado')
    })
    const err = await runImport(p.state, b, 'merge', crash, db).catch((e: Error) => e.message)
    expect(err).toMatch(/As 2 fotos novas já entraram.*Tente de novo: nada será duplicado/)
    expect((await stored()).sessions).toHaveLength(0)
    expect(await db.photos.count()).toBe(2)
    const r = await runImport(p.state, b, 'merge', p.replaceAll, db)
    expect(r.addedPhotos).toBe(0)
    expect((await stored()).sessions).toHaveLength(5)
    expect(await db.photos.count()).toBe(2)
  })

  it('dados gravados e fotos não (arquivo trocado no meio): importar o ZIP de novo traz as fotos', async () => {
    const p = await phone()
    await runImport(p.state, await readBackupFile(blob(strToU8(v4))), 'merge', p.replaceAll, db)
    const r = await runImport(p.state, await zipBackup([photo('a', 1)]), 'merge', p.replaceAll, db)
    expect(r.addedPhotos).toBe(1)
    expect((await stored()).sessions).toHaveLength(5)
  })
})

describe('último backup depois de importar', () => {
  const exported = Date.parse('2026-12-01T12:00:00Z')
  const now = exported + 10 * DAY
  const file = (over: Partial<IncomingBackup> = {}): IncomingBackup => {
    const { state } = parseBackupText(JSON.stringify({ ...JSON.parse(v4), exportedAt: new Date(exported).toISOString() }))
    return { kind: 'json', state, savedAt: exported, photos: [], badPhotos: 0, ...over }
  }

  it('lê a data do backup (exportedAt) ou, sem ela, a do último treino', () => {
    expect(file().savedAt).toBe(exported)
    const raw = JSON.parse(fixtures.find((f) => f.name === 'backup-formato1-app-v1.json')!.raw)
    delete raw.exportedAt
    const old = parseBackupText(JSON.stringify(raw))
    expect(old.savedAt).toBe(Math.max(...old.state.sessions.map((s) => s.finishedAt ?? s.startedAt)))
  })

  it('restaurar num iPhone novo: último backup = data do arquivo, não "nunca"', () => {
    for (const mode of ['merge', 'replace'] as const) {
      const next = applyImport(initialState(), file(), mode, [], now)
      expect(next.meta.lastBackupAt).toBe(exported)
      expect(backupRisk(next, [], now).sessions).toBe(0)
    }
  })

  it('substituir traz o nome e o início da ficha do arquivo (antes ficava a data de hoje)', () => {
    const f = file()
    const next = applyImport(initialState(), f, 'replace', [], now)
    expect(next.meta.routineStartedAt).toBe(f.state.meta.routineStartedAt)
    expect(next.meta.routineName).toBe(f.state.meta.routineName)
  })

  it('mesclar num iPhone sem treinos traz os ajustes e a ficha do arquivo; com treinos, os do iPhone ficam', () => {
    const f = file()
    f.state.settings = { ...f.state.settings, weeklyGoal: 5 }
    f.state.meta.routineName = 'Ficha do arquivo'
    expect(applyImport(initialState(), f, 'merge', [], now).settings.weeklyGoal).toBe(5)
    expect(applyImport(initialState(), f, 'merge', [], now).meta.routineName).toBe('Ficha do arquivo')
    const used = applyImport(initialState(), f, 'merge', [], now)
    used.settings = { ...used.settings, weeklyGoal: 2 }
    used.meta = { ...used.meta, routineName: 'Minha' }
    const again = applyImport(used, f, 'merge', [], now)
    expect(again.settings.weeklyGoal).toBe(2)
    expect(again.meta.routineName).toBe('Minha')
  })

  it('mesclar quando o iPhone tem treino antigo que não está no arquivo: continua avisando', () => {
    const base = applyImport(initialState(), file(), 'replace', [], now)
    const extra = { ...base.sessions[0], id: 'so-no-iphone', startedAt: exported - 30 * DAY, finishedAt: exported - 30 * DAY + 3600_000 }
    const current = { ...base, sessions: [...base.sessions, extra], meta: { ...base.meta, lastBackupAt: undefined } }
    const next = applyImport(current, file(), 'merge', [], now)
    expect(next.meta.lastBackupAt).toBeUndefined()
  })

  it('mesclar quando o iPhone tem treino mais novo que o arquivo: data do arquivo, e o treino novo conta como fora do backup', () => {
    const base = applyImport(initialState(), file(), 'replace', [], now)
    const newer = { ...base.sessions[0], id: 'novo', startedAt: exported + DAY, finishedAt: exported + DAY + 3600_000 }
    const current = { ...base, sessions: [...base.sessions, newer], meta: { ...base.meta, lastBackupAt: undefined } }
    const next = applyImport(current, file(), 'merge', [], now)
    expect(next.meta.lastBackupAt).toBe(exported)
    expect(backupRisk(next, [], now).sessions).toBe(1)
  })

  it('fotos: só um ZIP que contém todas as fotos antigas do iPhone conta como backup das fotos', () => {
    const zip = file({ kind: 'zip', photos: [photo('a', 1)] })
    expect(applyImport(initialState(), zip, 'merge', [{ id: 'a', date: 1 }], now).meta.lastPhotoBackupAt).toBe(exported)
    expect(applyImport(initialState(), zip, 'merge', [{ id: 'a', date: 1 }, { id: 'z', date: 2 }], now).meta.lastPhotoBackupAt).toBeUndefined()
    expect(applyImport(initialState(), file(), 'merge', [{ id: 'a', date: 1 }], now).meta.lastPhotoBackupAt).toBeUndefined()
  })

  it('arquivo com data no futuro (relógio errado) não esconde o que vem depois', () => {
    const next = applyImport(initialState(), file({ savedAt: now + 100 * DAY }), 'replace', [], now)
    expect(next.meta.lastBackupAt).toBe(now)
  })
})

describe('lembrete de backup', () => {
  const now = Date.parse('2026-12-15T12:00:00Z')
  const withSessions = (ages: number[], lastBackupAt?: number): AppState => {
    const s = initialState()
    const base = parseBackupText(v4).state.sessions[0]
    s.sessions = ages.map((a, i) => ({ ...base, id: `s${i}`, startedAt: now - a * DAY - 3600_000, finishedAt: now - a * DAY }))
    s.meta.lastBackupAt = lastBackupAt
    return s
  }

  it('nada fora do backup: não lembra', () => {
    const r = backupRisk(withSessions([20, 10], now - DAY), [], now)
    expect(r).toMatchObject({ sessions: 0, photos: 0, due: false, days: 1 })
    expect(riskText(r)).toMatch(/já está num backup/)
  })

  it('poucos treinos e recentes: ainda não', () => {
    expect(backupRisk(withSessions([6, 3]), [], now).due).toBe(false)
  })

  it('3 treinos fora do backup (uma semana): lembra', () => {
    const r = backupRisk(withSessions([5, 3, 1], now - 6 * DAY), [], now)
    expect(r).toMatchObject({ sessions: 3, due: true })
  })

  it('treino fora do backup há 7 dias: lembra, mesmo que seja um só', () => {
    expect(backupRisk(withSessions([6]), [], now).due).toBe(false)
    expect(backupRisk(withSessions([7]), [], now).due).toBe(true)
  })

  it('fotos contam pelo último backup completo e o texto diz o que está em risco', () => {
    const s = withSessions([20, 18, 16, 15, 14, 13, 12, 11, 10, 9, 8, 7], now - 30 * DAY)
    s.meta.lastPhotoBackupAt = now - 40 * DAY
    const r = backupRisk(s, [{ date: now - 50 * DAY }, { date: now - 20 * DAY }, { date: now - 10 * DAY }, { date: now - 2 * DAY }], now)
    expect(r).toMatchObject({ sessions: 12, photos: 3, due: true })
    expect(riskText(r)).toBe('12 treinos e 3 fotos ainda não estão em nenhum backup.')
    expect(riskText({ sessions: 1, photos: 0 })).toBe('1 treino ainda não está em nenhum backup.')
    expect(riskText({ sessions: 0, photos: 1 })).toBe('1 foto ainda não está em nenhum backup.')
  })

  it('só fotos antigas fora do backup também lembra', () => {
    const s = withSessions([20], now - DAY)
    expect(backupRisk(s, [{ date: now - 15 * DAY }], now)).toMatchObject({ sessions: 0, photos: 1, due: true })
  })

  it('nunca durante o treino', () => {
    const s = withSessions([30, 20, 10])
    s.active = { ...s.sessions[0], id: 'agora', finishedAt: undefined }
    expect(backupRisk(s, [], now).due).toBe(false)
  })
})

describe('mensagens de erro', () => {
  it('falta de espaço vira uma frase que diz o que fazer', () => {
    expect(friendlyError(new DOMException('x', 'QuotaExceededError'))).toMatch(/espaço livre/)
    expect(friendlyError({ name: 'AbortError', message: 'Transaction aborted', inner: { name: 'QuotaExceededError' } })).toMatch(/espaço livre/)
    expect(friendlyError(new Error('outra coisa'))).toBe('outra coisa')
  })
})
