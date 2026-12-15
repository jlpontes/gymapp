import { useEffect, useState } from 'react'
import { db, type Photo } from './db'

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
