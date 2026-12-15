import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { Button, Card, Field, NumField, Sheet } from './ui'
import { TrendChart } from './TrendChart'
import { movingAverage } from '../domain/trend'
import { PhotosCard } from './Photos'
import { dateLabel, num } from '../lib/format'
import type { BodyEntry } from '../types'

const DAY = 86_400_000
const MEASURES = [
  { key: 'waist', label: 'Cintura' },
  { key: 'chest', label: 'Peito' },
  { key: 'arm', label: 'Braço' },
  { key: 'thigh', label: 'Coxa' },
  { key: 'hip', label: 'Quadril' },
] as const
type MeasureKey = (typeof MEASURES)[number]['key']

const dayStart = (ts: number) => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
const toInputDate = (ts: number) => {
  const d = new Date(ts)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const fromInputDate = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d).getTime()
}

/** Grava o peso do dia (atualiza o registro do dia, se já existir). Para usar dentro de update(). */
function putWeight(d: { body: BodyEntry[] }, weight: number, ts = Date.now()) {
  const day = dayStart(ts)
  const e = d.body.find((x) => dayStart(x.date) === day)
  if (e) e.weight = weight
  else d.body.push({ id: crypto.randomUUID(), date: day, weight })
}

function useWeightSeries() {
  const { state } = useStore()
  return useMemo(() => {
    const pts = state.body.filter((b) => b.weight != null).sort((a, b) => a.date - b.date).map((b) => ({ ts: b.date, v: b.weight! }))
    return { points: pts, avg: movingAverage(pts, 7) }
  }, [state.body])
}

/** Peso rápido (usado no Hoje e no Corpo). */
export function QuickWeight({ compact = false }: { compact?: boolean }) {
  const { state, update } = useStore()
  const now = useNow()
  const today = state.body.find((b) => dayStart(b.date) === dayStart(now) && b.weight != null)
  const [v, setV] = useState<number | null>(null)
  const [saved, setSaved] = useState(false)
  if (compact && today && !saved) return null
  return (
    <Card className="flex items-center gap-3 !py-3">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{saved ? 'Peso salvo ✓' : 'Peso de hoje'}</p>
        <p className="text-xs text-neutral-500">{today ? `Registrado: ${num(today.weight!)} kg` : 'Em jejum, de preferência. Opcional.'}</p>
      </div>
      {state.settings.healthPaste && v == null && (
        <button
          className="h-12 rounded-xl px-2 text-xs font-semibold text-sky-300 ring-1 ring-sky-400/40"
          onClick={async () => {
            const t = await navigator.clipboard.readText().catch(() => '')
            const m = t.match(/\d{2,3}(?:[.,]\d+)?/)
            if (m) setV(Math.round(parseFloat(m[0].replace(',', '.')) * 10) / 10)
          }}
        >
          Colar do<br />Saúde
        </button>
      )}
      <NumField label="Peso de hoje" value={v} onChange={setV} placeholder="kg" className="w-20" />
      <Button
        variant="primary"
        className="!min-h-12 px-3"
        disabled={v == null || v < 20 || v > 400}
        onClick={() => { update((d) => putWeight(d, v!)); setSaved(true); setV(null) }}
      >
        Salvar
      </Button>
    </Card>
  )
}

function EntrySheet({ entry, onClose }: { entry: BodyEntry; onClose: () => void }) {
  const { state, update } = useStore()
  const [e, setE] = useState(entry)
  const exists = state.body.some((x) => x.id === entry.id)
  const set = (p: Partial<BodyEntry>) => setE((x) => ({ ...x, ...p }))
  return (
    <Sheet title={exists ? 'Editar registro' : 'Novo registro'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Data">
          <input
            type="date"
            value={toInputDate(e.date)}
            onChange={(ev) => ev.target.value && set({ date: fromInputDate(ev.target.value) })}
            className="h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Peso (kg)">
            <NumField className="w-full" value={e.weight ?? null} onChange={(v) => set({ weight: v ?? undefined })} />
          </Field>
          {MEASURES.map((m) => (
            <Field key={m.key} label={`${m.label} (cm)`}>
              <NumField className="w-full" value={e[m.key] ?? null} onChange={(v) => set({ [m.key]: v ?? undefined } as Partial<BodyEntry>)} />
            </Field>
          ))}
        </div>
        <Field label="Nota">
          <input value={e.note ?? ''} onChange={(ev) => set({ note: ev.target.value || undefined })} className="h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none" />
        </Field>
        <Button
          variant="primary"
          className="w-full text-lg"
          onClick={() => {
            update((d) => {
              const i = d.body.findIndex((x) => x.id === e.id)
              if (i === -1) d.body.push(e)
              else d.body[i] = e
            })
            onClose()
          }}
        >
          Salvar
        </Button>
        {exists && (
          <button className="w-full min-h-11 text-sm text-red-400" onClick={() => { update((d) => { d.body = d.body.filter((x) => x.id !== e.id) }); onClose() }}>
            Excluir registro
          </button>
        )}
      </div>
    </Sheet>
  )
}

function delta(a?: number, b?: number) {
  if (a == null || b == null) return ''
  const d = Math.round((a - b) * 10) / 10
  return d === 0 ? '=' : `${d > 0 ? '+' : ''}${num(d)}`
}

/** Progresso › Corpo: peso, medidas e fotos. */
export function BodyPanel() {
  const { state } = useStore()
  const [editing, setEditing] = useState<BodyEntry | null>(null)
  const { points, avg } = useWeightSeries()
  const entries = [...state.body].sort((a, b) => b.date - a.date)
  const now = useNow()
  const recent = points.filter((p) => p.ts > now - 90 * DAY)
  const recentAvg = avg.filter((p) => p.ts > now - 90 * DAY)
  const lastAvg = avg.at(-1)
  const avg4w = avg.filter((p) => p.ts <= (lastAvg?.ts ?? 0) - 28 * DAY).at(-1)

  const measureRows = MEASURES.map((m) => {
    const list = entries.filter((e) => e[m.key as MeasureKey] != null)
    return { ...m, last: list[0]?.[m.key as MeasureKey], first: list.at(-1)?.[m.key as MeasureKey], lastDate: list[0]?.date }
  }).filter((r) => r.last != null)

  return (
    <div className="space-y-4">
      <QuickWeight />

      <Card>
        <div className="mb-2 flex items-baseline justify-between">
          <h2 className="font-bold">Peso</h2>
          {lastAvg && (
            <p className="text-sm text-neutral-400">
              média 7d <b className="text-white">{num(lastAvg.v)} kg</b>
              {avg4w && <> · 4 sem {delta(lastAvg.v, avg4w.v)}</>}
            </p>
          )}
        </div>
        {recent.length ? (
          <>
            <TrendChart points={recent} avg={recentAvg} />
            <p className="mt-1 text-xs text-neutral-500">Pontos: pesagens. Linha: média de 7 dias, que tira o sobe e desce de água e sal. Últimos 90 dias.</p>
          </>
        ) : (
          <p className="text-sm text-neutral-500">Registre o peso algumas vezes por semana. O gráfico mostra a média de 7 dias, que é o número que importa.</p>
        )}
      </Card>

      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="font-bold">Medidas</h2>
          <button className="-my-2 min-h-11 px-1 text-sm font-semibold text-emerald-400" onClick={() => setEditing({ id: crypto.randomUUID(), date: dayStart(Date.now()) })}>
            + Registrar
          </button>
        </div>
        {measureRows.length === 0 && <p className="text-sm text-neutral-500">Fita métrica a cada 2 a 4 semanas: cintura, peito, braço, coxa e quadril.</p>}
        {measureRows.map((r) => (
          <div key={r.key} className="flex items-baseline justify-between text-sm">
            <span className="text-neutral-300">{r.label}</span>
            <span className="tabular-nums">
              <b>{num(r.last!)} cm</b>
              <span className="ml-2 text-neutral-500">{delta(r.last, r.first)} desde o início</span>
            </span>
          </div>
        ))}
      </Card>

      <PhotosCard />

      {entries.length > 0 && (
        <section>
          <h2 className="mb-1.5 px-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Registros</h2>
          <div className="divide-y divide-white/5 overflow-hidden rounded-2xl bg-neutral-900 ring-1 ring-white/5">
            {entries.slice(0, 60).map((e) => (
              <button key={e.id} onClick={() => setEditing(e)} className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2 text-left active:bg-white/5">
                <span className="text-sm text-neutral-400">{dateLabel(e.date)}</span>
                <span className="truncate text-sm">
                  {e.weight != null && <b>{num(e.weight)} kg</b>}
                  {MEASURES.filter((m) => e[m.key] != null).map((m) => ` · ${m.label.toLowerCase()} ${num(e[m.key]!)}`).join('')}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}

      {editing && <EntrySheet entry={editing} onClose={() => setEditing(null)} />}
    </div>
  )
}
