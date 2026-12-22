import { useRef, useState } from 'react'
import { Button, Card, Field, Segmented, Sheet } from './ui'
import { IconCamera } from './icons'
import { addPhoto, deletePhoto, POSE_LABEL, setPhotoDate, sharePhotos, usePhotos, type PhotoView, type Pose } from '../db/photos'
import { dateLabel, fromInputDate, toInputDate } from '../lib/format'
import { useNow } from '../lib/useNow'

const POSES: { value: Pose; label: string }[] = (Object.keys(POSE_LABEL) as Pose[]).map((p) => ({ value: p, label: POSE_LABEL[p] }))
const day = (ts: number) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime() }

function byDay(list: PhotoView[]) {
  const m = new Map<number, PhotoView[]>()
  for (const p of list) m.set(day(p.date), [...(m.get(day(p.date)) ?? []), p])
  return [...m.entries()].sort((a, b) => b[0] - a[0])
}

/** Progresso › Corpo: fotos de progresso, guardadas só no aparelho. */
export function PhotosCard() {
  const photos = usePhotos()
  const input = useRef<HTMLInputElement>(null)
  const now = useNow()
  // date: dia escolhido para a foto nova (null = hoje, com a hora de agora)
  const [pending, setPending] = useState<{ file: File; url: string; date: number | null } | null>(null)
  const [pose, setPose] = useState<Pose>('front')
  const [busy, setBusy] = useState(false)
  const [viewing, setViewing] = useState<PhotoView | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [comparing, setComparing] = useState(false)
  const days = photos ? byDay(photos) : []

  return (
    <Card className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="font-bold">Fotos</h2>
        <button className="-my-2 flex min-h-11 items-center gap-1.5 px-1 text-footnote font-semibold text-accent-fg" onClick={() => input.current?.click()}>
          <IconCamera size={16} /> Adicionar
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) setPending({ file: f, url: URL.createObjectURL(f), date: null })
            e.target.value = ''
          }}
        />
      </div>

      {photos && photos.length === 0 && (
        <p className="text-footnote text-subtle">
          Uma foto de frente, lado e costas a cada 4 semanas, com a mesma luz e o mesmo lugar, mostra o que a balança não mostra.
          As fotos ficam só neste iPhone; para guardá-las fora dele, use Ajustes › Backup › Backup completo.
        </p>
      )}

      {days.slice(0, 3).map(([d, list]) => (
        <div key={d}>
          <p className="mb-1 text-caption text-subtle">{dateLabel(d)}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {list.map((p) => (
              <button key={p.id} onClick={() => setViewing(p)} className="relative aspect-[3/4] overflow-hidden rounded-lg bg-surface-2">
                <img src={p.url} alt={POSE_LABEL[p.pose]} className="h-full w-full object-cover" />
                <span className="absolute bottom-1 left-1 rounded bg-bg/75 px-1.5 text-caption font-semibold">{POSE_LABEL[p.pose]}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
      {days.length > 3 && <p className="text-caption text-subtle">+ {days.length - 3} datas anteriores (use Comparar).</p>}

      {photos && photos.length > 0 && (
        <div className="flex gap-2">
          <Button className="flex-1" disabled={days.length < 2} onClick={() => setComparing(true)}>Comparar</Button>
          <Button className="flex-1" onClick={() => void sharePhotos(photos)}>Exportar</Button>
        </div>
      )}

      {pending && (
        <Sheet title="Nova foto" onClose={() => { URL.revokeObjectURL(pending.url); setPending(null) }}>
          <img src={pending.url} alt="" className="mx-auto mb-4 max-h-[45dvh] rounded-control" />
          <Segmented options={POSES} value={pose} onChange={setPose} />
          <div className="mt-3">
            <PhotoDateField
              label="Data da foto"
              value={pending.date ?? now}
              max={now}
              hint="Foto antiga? Escolha o dia em que ela foi tirada."
              onChange={(d) => setPending({ ...pending, date: d === day(now) ? null : d })}
            />
          </div>
          <Button
            variant="primary"
            className="mt-4 w-full text-lg"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await addPhoto(pending.file, pose, pending.date ?? Date.now())
              } finally {
                setBusy(false)
                URL.revokeObjectURL(pending.url)
                setPending(null)
              }
            }}
          >
            {busy ? 'Salvando…' : 'Salvar'}
          </Button>
        </Sheet>
      )}

      {viewing && (
        <Sheet title={`${POSE_LABEL[viewing.pose]} · ${dateLabel(viewing.date)}`} onClose={() => { setViewing(null); setConfirmDelete(false) }}>
          <img src={viewing.url} alt="" className="mx-auto max-h-[60dvh] rounded-control" />
          <div className="mt-3">
            <PhotoDateField
              label="Data da foto"
              value={viewing.date}
              max={now}
              onChange={(d) => {
                // mantém a hora (a ordem das fotos do mesmo dia não muda); só troca o dia
                const t = new Date(viewing.date)
                const next = new Date(d)
                next.setHours(t.getHours(), t.getMinutes(), t.getSeconds(), t.getMilliseconds())
                void setPhotoDate(viewing.id, next.getTime())
                setViewing({ ...viewing, date: next.getTime() })
              }}
            />
          </div>
          {/* As cópias automáticas não guardam fotos: excluir pede confirmação. */}
          {confirmDelete ? (
            <Button variant="danger" className="mt-4 w-full" onClick={() => { void deletePhoto(viewing.id); setViewing(null); setConfirmDelete(false) }}>
              Confirmar: excluir esta foto
            </Button>
          ) : (
            <button className="mt-4 w-full min-h-11 text-footnote text-danger-fg" onClick={() => setConfirmDelete(true)}>
              Excluir foto
            </button>
          )}
        </Sheet>
      )}

      {comparing && photos && <Compare days={days} onClose={() => setComparing(false)} />}
    </Card>
  )
}

/** Campo de data da foto (não aceita dia no futuro). */
function PhotoDateField({ label, value, max, hint, onChange }: { label: string; value: number; max: number; hint?: string; onChange: (day: number) => void }) {
  return (
    <Field label={label} hint={hint}>
      <input
        type="date"
        value={toInputDate(value)}
        max={toInputDate(max)}
        onChange={(e) => {
          if (!e.target.value) return
          const d = fromInputDate(e.target.value)
          if (d <= max) onChange(d)
        }}
        className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none"
      />
    </Field>
  )
}

function Compare({ days, onClose }: { days: [number, PhotoView[]][]; onClose: () => void }) {
  const [a, setA] = useState(days[days.length - 1][0])
  const [b, setB] = useState(days[0][0])
  const [pose, setPose] = useState<Pose>('front')
  const pick = (d: number) => days.find(([x]) => x === d)?.[1].find((p) => p.pose === pose)
  const select = (v: number, on: (n: number) => void) => (
    <select value={v} onChange={(e) => on(Number(e.target.value))} className="h-11 w-full rounded-control bg-surface-2 px-2 text-base">
      {days.map(([d]) => <option key={d} value={d}>{dateLabel(d)}</option>)}
    </select>
  )
  return (
    <Sheet title="Comparar" onClose={onClose}>
      <Segmented compact options={POSES} value={pose} onChange={setPose} />
      <div className="mt-3 grid grid-cols-2 gap-2">
        {[{ v: a, on: setA }, { v: b, on: setB }].map(({ v, on }, i) => {
          const p = pick(v)
          return (
            <div key={i} className="space-y-2">
              {select(v, on)}
              <div className="grid aspect-[3/4] place-items-center overflow-hidden rounded-control bg-surface">
                {p ? <img src={p.url} alt="" className="h-full w-full object-cover" /> : <span className="text-footnote text-faint">sem foto</span>}
              </div>
            </div>
          )
        })}
      </div>
    </Sheet>
  )
}
