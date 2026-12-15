import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { Photo } from '../db/db'

/**
 * Backup completo (ZIP): o mesmo backup.json do backup simples (importável sozinho)
 * + as fotos de progresso em fotos/, descritas em fotos/manifesto.json.
 */
export const ZIP_JSON = 'backup.json'
export const ZIP_MANIFEST = 'fotos/manifesto.json'
export const PHOTOS_FORMAT = 'gymapp-fotos'
export const PHOTOS_VERSION = 1

const POSES = ['front', 'side', 'back'] as const

/** Foto pronta para entrar ou sair do ZIP (bytes em vez de Blob, para funcionar em qualquer lugar). */
export interface ZipPhoto {
  id: string
  date: number
  pose: Photo['pose']
  w: number
  h: number
  type: string
  bytes: Uint8Array
}

interface ManifestEntry {
  id: string
  date: number
  pose: Photo['pose']
  w: number
  h: number
  type: string
  file: string
}

export interface PhotoManifest {
  format: typeof PHOTOS_FORMAT
  version: number
  exportedAt: string
  photos: ManifestEntry[]
}

export interface ZipContents {
  /** Texto do backup.json, exatamente como foi exportado */
  json: string
  photos: ZipPhoto[]
  /** Fotos listadas no manifesto que não puderam ser lidas (ficam de fora) */
  badPhotos: number
}

const LEIA_ME = `Backup completo do GymApp

backup.json: seus treinos, fichas e medidas (o mesmo arquivo do backup simples).
fotos/: suas fotos de progresso. fotos/manifesto.json diz a data e a pose de cada uma.

Para restaurar: GymApp > Ajustes > Backup > Importar backup, e escolha este arquivo .zip.
`

const isoDay = (ts: number) => new Date(ts).toISOString().slice(0, 10)

/** Monta o ZIP. As fotos já são JPEG comprimido: vão sem nova compressão (mais rápido). */
export function buildBackupZip(json: string, photos: ZipPhoto[], exportedAt = Date.now()): Uint8Array {
  const files: Zippable = {
    [ZIP_JSON]: strToU8(json),
    'LEIA-ME.txt': strToU8(LEIA_ME),
  }
  const manifest: PhotoManifest = { format: PHOTOS_FORMAT, version: PHOTOS_VERSION, exportedAt: new Date(exportedAt).toISOString(), photos: [] }
  for (const p of photos) {
    const ext = p.type === 'image/png' ? 'png' : 'jpg'
    const file = `fotos/${isoDay(p.date)}-${p.pose}-${p.id}.${ext}`
    files[file] = [p.bytes, { level: 0 }]
    manifest.photos.push({ id: p.id, date: p.date, pose: p.pose, w: p.w, h: p.h, type: p.type, file })
  }
  files[ZIP_MANIFEST] = strToU8(JSON.stringify(manifest, null, 2))
  return zipSync(files, { level: 6 })
}

/** Começa com "PK\x03\x04" (ou "PK\x05\x06", ZIP vazio)? */
export function isZip(bytes: Uint8Array) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 3 || bytes[2] === 5) && (bytes[3] === 4 || bytes[3] === 6)
}

function looksLikeImage(b: Uint8Array) {
  const jpeg = b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff
  const png = b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47
  return jpeg || png
}

/**
 * Lê o ZIP. Lança erro (frase curta em português) se não der para usar nada.
 * Fotos danificadas não impedem a importação: são contadas em badPhotos e ficam de fora.
 */
export function readBackupZip(bytes: Uint8Array): ZipContents {
  let entries: Record<string, Uint8Array>
  try {
    entries = unzipSync(bytes)
  } catch {
    throw new Error('o arquivo ZIP está danificado ou incompleto')
  }
  // Aceita o backup.json na raiz ou dentro de uma pasta (se alguém recompactar no computador).
  const jsonName = Object.keys(entries).find((n) => n === ZIP_JSON || (n.endsWith(`/${ZIP_JSON}`) && !n.startsWith('__MACOSX/')))
  if (!jsonName) throw new Error('o ZIP não tem o backup.json; não é um backup completo do GymApp')
  const prefix = jsonName.slice(0, jsonName.length - ZIP_JSON.length)
  let json: string
  try {
    json = strFromU8(entries[jsonName])
  } catch {
    throw new Error('o backup.json dentro do ZIP está danificado')
  }

  const rawManifest = entries[prefix + ZIP_MANIFEST]
  if (!rawManifest) return { json, photos: [], badPhotos: 0 }

  let manifest: Partial<PhotoManifest>
  try {
    manifest = JSON.parse(strFromU8(rawManifest))
  } catch {
    // Lista de fotos ilegível: os dados ainda podem entrar; as fotos ficam de fora (e o aviso diz isso).
    const count = Object.keys(entries).filter((n) => n.startsWith(prefix + 'fotos/') && !n.endsWith('.json') && !n.endsWith('/')).length
    return { json, photos: [], badPhotos: Math.max(count, 1) }
  }
  if (typeof manifest.version === 'number' && manifest.version > PHOTOS_VERSION) {
    throw new Error('as fotos deste ZIP são de uma versão mais nova do GymApp; atualize o app')
  }
  const list = Array.isArray(manifest.photos) ? manifest.photos : []
  const photos: ZipPhoto[] = []
  const seen = new Set<string>()
  let badPhotos = Array.isArray(manifest.photos) ? 0 : 1
  for (const e of list as Partial<ManifestEntry>[]) {
    const data = typeof e?.file === 'string' ? entries[prefix + e.file] : undefined
    const ok =
      typeof e?.id === 'string' && e.id.length > 0 &&
      typeof e.date === 'number' && Number.isFinite(e.date) &&
      POSES.includes(e.pose as Photo['pose']) &&
      data != null && looksLikeImage(data)
    if (!ok) {
      badPhotos++
      continue
    }
    if (seen.has(e.id!)) continue
    seen.add(e.id!)
    photos.push({
      id: e.id!,
      date: e.date!,
      pose: e.pose!,
      w: Number(e.w) || 0,
      h: Number(e.h) || 0,
      type: data[0] === 0x89 ? 'image/png' : 'image/jpeg',
      bytes: data,
    })
  }
  return { json, photos, badPhotos }
}
