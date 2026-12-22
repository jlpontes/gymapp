import { useEffect, useState } from 'react'
import { db, type GymDB, type Photo } from './db'
import type { ZipPhoto } from '../lib/zip'

export type Pose = Photo['pose']
export const POSE_LABEL: Record<Pose, string> = { front: 'Frente', side: 'Lado', back: 'Costas' }

const listeners = new Set<() => void>()
const changed = () => listeners.forEach((f) => f())

/** Reduz para no máximo 1280 px e JPEG 80%: ~150–300 KB por foto. */
async function compress(file: Blob, max = 1280): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const w = Math.round(bmp.width * scale)
  const h = Math.round(bmp.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h)
  bmp.close()
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao comprimir'))), 'image/jpeg', 0.8))
  return { blob, w, h }
}

export async function addPhoto(file: Blob, pose: Pose, date: number) {
  const { blob, w, h } = await compress(file)
  await db.photos.put({ id: crypto.randomUUID(), date, pose, blob, w, h })
  changed()
}

/** Corrige a data de uma foto (ex.: foto antiga). A data vai no manifesto do backup completo: o formato não muda. */
export async function setPhotoDate(id: string, date: number, database: GymDB = db): Promise<boolean> {
  const n = await database.photos.update(id, { date })
  if (n) changed()
  return n > 0
}

export async function deletePhoto(id: string) {
  await db.photos.delete(id)
  changed()
}

/** Compartilha as fotos como arquivos de imagem (no iPhone: Salvar imagens / Arquivos). */
export async function sharePhotos(photos: Photo[]): Promise<boolean> {
  const files = photos.map((p) => new File([p.blob], `gymapp-${new Date(p.date).toISOString().slice(0, 10)}-${p.pose}.jpg`, { type: 'image/jpeg' }))
  if (navigator.canShare?.({ files })) {
    try {
      await navigator.share({ files })
      return true
    } catch (e) {
      if ((e as Error).name === 'AbortError') return false
    }
  }
  for (const f of files) {
    const url = URL.createObjectURL(f)
    const a = document.createElement('a')
    a.href = url
    a.download = f.name
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  }
  return true
}

/** Id, data e tamanho de cada foto (para contar o que está fora do backup). */
export interface PhotoInfo {
  id: string
  date: number
  size: number
}

export async function listPhotoIndex(database: GymDB = db): Promise<PhotoInfo[]> {
  const rows = await database.photos.toArray()
  return rows.map((r) => ({ id: r.id, date: r.date, size: r.blob?.size ?? 0 }))
}

/** Todas as fotos com os bytes, para o backup completo. */
export async function photosForBackup(database: GymDB = db): Promise<ZipPhoto[]> {
  const rows = await database.photos.orderBy('date').toArray()
  return Promise.all(
    rows.map(async (r) => ({ id: r.id, date: r.date, pose: r.pose, w: r.w, h: r.h, type: r.blob.type || 'image/jpeg', bytes: new Uint8Array(await r.blob.arrayBuffer()) })),
  )
}

/**
 * Acrescenta as fotos de um backup. Nunca apaga nem substitui: foto com id que já existe fica como está
 * (importar o mesmo arquivo duas vezes não duplica). Tudo numa transação: ou entram todas, ou nenhuma.
 * Retorna quantas fotos novas entraram.
 */
export async function importPhotos(list: ZipPhoto[], database: GymDB = db): Promise<number> {
  if (list.length === 0) return 0
  let added = 0
  await database.transaction('rw', database.photos, async () => {
    const existing = new Set(await database.photos.toCollection().primaryKeys())
    const fresh = [...new Map(list.map((p) => [p.id, p])).values()].filter((p) => !existing.has(p.id))
    await database.photos.bulkAdd(
      fresh.map((p) => ({ id: p.id, date: p.date, pose: p.pose, w: p.w, h: p.h, blob: new Blob([p.bytes as Uint8Array<ArrayBuffer>], { type: p.type }) })),
    )
    added = fresh.length
  })
  if (added) changed()
  return added
}

/** Id e data das fotos, atualizado quando uma foto entra ou sai. */
export function usePhotoIndex(): PhotoInfo[] | null {
  const [list, setList] = useState<PhotoInfo[] | null>(null)
  useEffect(() => {
    let alive = true
    const load = async () => {
      const rows = await listPhotoIndex().catch(() => [])
      if (alive) setList(rows)
    }
    void load()
    listeners.add(load)
    return () => {
      alive = false
      listeners.delete(load)
    }
  }, [])
  return list
}

export interface PhotoView extends Photo {
  url: string
}

/** Lista as fotos (mais novas primeiro) com URLs prontas para <img>. */
export function usePhotos(): PhotoView[] | null {
  const [list, setList] = useState<PhotoView[] | null>(null)
  useEffect(() => {
    let urls: string[] = []
    let alive = true
    const load = async () => {
      const rows = await db.photos.orderBy('date').reverse().toArray().catch(() => [] as Photo[])
      if (!alive) return
      urls.forEach((u) => URL.revokeObjectURL(u))
      const views = rows.map((r) => ({ ...r, url: URL.createObjectURL(r.blob) }))
      urls = views.map((v) => v.url)
      setList(views)
    }
    void load()
    listeners.add(load)
    return () => {
      alive = false
      listeners.delete(load)
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])
  return list
}
