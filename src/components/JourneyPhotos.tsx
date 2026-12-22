import { useState } from 'react'
import { Segmented, Sheet } from './ui'
import type { PhotoView } from '../db/photos'
import { photoBefore, photoCompareRows, POSE_NAME, type BeforeMode, type JourneyInput, type JourneyItem, type PhotoDay, type Pose } from '../domain/journey'
import { dayStart } from '../domain/dates'
import { shortDate } from '../domain/reportText'

const MODES: { value: BeforeMode; label: string }[] = [
  { value: 'prev', label: 'Anterior' },
  { value: '3m', label: 'Há 3 meses' },
  { value: 'first', label: 'Primeira' },
]
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)

/** Miniaturas de um dia de fotos dentro do grupo da Jornada (as fotos já comprimidas; nada novo é gravado). */
export function PhotoThumbs({ photos, day, onOpen }: { photos: PhotoView[]; day: number; onOpen: (pose: Pose) => void }) {
  const list = photos.filter((p) => dayStart(p.date) === day)
  if (!list.length) return null
  return (
    <div className="mb-3 grid grid-cols-3 gap-1.5">
      {list.slice(0, 3).map((p) => (
        <button
          key={p.id}
          onClick={() => onOpen(p.pose)}
          className="relative aspect-[3/4] overflow-hidden rounded-control bg-surface-2"
          aria-label={`Comparar foto de ${POSE_NAME[p.pose]} de ${shortDate(day)} com uma anterior`}
        >
          <img src={p.url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          <span aria-hidden className="absolute bottom-1 left-1 rounded bg-bg/75 px-1.5 text-caption font-semibold">{cap(POSE_NAME[p.pose])}</span>
        </button>
      ))}
    </div>
  )
}

/** Antes e depois a partir da Jornada: a foto tocada × a anterior da mesma pose (ou há 3 meses, ou a primeira), com peso e medidas. */
export function PhotoCompareSheet({
  photos, days, after, pose: initialPose, input, items, onClose,
}: {
  photos: PhotoView[]
  days: PhotoDay[]
  after: number
  pose: Pose
  input: JourneyInput
  items: JourneyItem[]
  onClose: () => void
}) {
  const poses = days.find((d) => d.day === after)?.poses ?? [initialPose]
  const [pose, setPose] = useState<Pose>(initialPose)
  const [mode, setMode] = useState<BeforeMode>('prev')
  const before = photoBefore(days, after, pose, mode)
  const pick = (day: number | null) => (day == null ? undefined : photos.find((p) => dayStart(p.date) === day && p.pose === pose))
  const a = pick(before)
  const b = pick(after)
  const rows = before != null ? photoCompareRows(input, items, before, after) : []
  return (
    <Sheet title="Antes e depois" onClose={onClose}>
      <div className="space-y-3">
        {poses.length > 1 && <Segmented options={poses.map((p) => ({ value: p, label: cap(POSE_NAME[p]) }))} value={pose} onChange={setPose} />}
        <Segmented options={MODES} value={mode} onChange={setMode} />
        <div className="grid grid-cols-2 gap-2">
          {[
            { label: 'Antes', day: before, photo: a },
            { label: 'Depois', day: after, photo: b },
          ].map((x) => (
            <figure key={x.label} className="space-y-1">
              <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-control bg-surface">
                {x.photo ? (
                  <img src={x.photo.url} alt={`${x.label}: ${POSE_NAME[pose]}, ${shortDate(x.day!)}`} className="h-full w-full object-cover" />
                ) : (
                  <span className="px-2 text-center text-footnote text-subtle">Sem foto anterior de {POSE_NAME[pose]}</span>
                )}
              </div>
              <figcaption className="text-center text-caption text-muted">{x.label}{x.day != null ? ` · ${shortDate(x.day)}` : ''}</figcaption>
            </figure>
          ))}
        </div>
        {rows.length > 0 && (
          <table className="w-full text-footnote tabular-nums">
            <caption className="sr-only">Antes e depois em números</caption>
            <thead>
              <tr className="text-caption text-subtle">
                <th scope="col" className="py-1 text-left font-semibold"><span className="sr-only">Medida</span></th>
                <th scope="col" className="py-1 text-right font-semibold">Antes</th>
                <th scope="col" className="py-1 text-right font-semibold">Depois</th>
                <th scope="col" className="py-1 text-right font-semibold">Mudou</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r) => (
                <tr key={r.label}>
                  <th scope="row" className="py-1.5 pr-2 text-left font-normal text-soft">{r.label}</th>
                  <td className="py-1.5 text-right text-muted">{r.before}</td>
                  <td className="py-1.5 text-right">{r.after}</td>
                  <td className="py-1.5 text-right font-semibold">{r.change}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className="text-caption text-subtle">Peso: média dos dias com pesagem até 3 dias antes ou depois da foto. Medidas: o registro mais perto, até 7 dias.</p>
      </div>
    </Sheet>
  )
}
