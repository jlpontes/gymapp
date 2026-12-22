import { useEffect, useId, useMemo, useRef } from 'react'
import type { Muscle } from '../types'
import { useStore } from '../store'
import { useNav } from '../nav'
import { useNow } from '../lib/useNow'
import { num } from '../lib/format'
import { MUSCLE_LABEL } from '../domain/muscles'
import { muscleWeeks, roundHalf, VOLUME_BANDS, VOLUME_LEVEL_LABEL, volumePeriodText, type MuscleVolume, type MuscleWeek } from '../domain/volume'
import { Sheet } from './ui'

const DAY = 86_400_000
const fmt = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const sets = (n: number) => num(roundHalf(n))
const tenth = (n: number) => num(Math.round(n * 10) / 10)

/** Barras das últimas semanas sobre a faixa comum (10–20). Semana atual tracejada; semana de afastamento = "parado". */
function WeeksChart({ weeks, label }: { weeks: MuscleWeek[]; label: string }) {
  const hatch = `parado-${useId().replace(/:/g, '')}`
  const W = 360
  const H = 150
  const pad = { t: 16, b: 20, l: 4, r: 4 }
  const max = Math.max(VOLUME_BANDS.high + 4, ...weeks.map((w) => w.sets))
  const y = (v: number) => pad.t + (1 - v / max) * (H - pad.t - pad.b)
  const base = H - pad.b
  const bw = (W - pad.l - pad.r) / weeks.length
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label={label}>
      <defs>
        <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--color-chart-pause-hatch)" strokeWidth="1.5" />
        </pattern>
      </defs>
      <rect x={pad.l} y={y(VOLUME_BANDS.high)} width={W - pad.l - pad.r} height={y(VOLUME_BANDS.common) - y(VOLUME_BANDS.high)} fill="var(--color-chart-band)" />
      <line x1={pad.l} x2={W - pad.r} y1={y(VOLUME_BANDS.high)} y2={y(VOLUME_BANDS.high)} stroke="var(--color-chart-axis)" strokeDasharray="3 4" strokeWidth="1" />
      <line x1={pad.l} x2={W - pad.r} y1={y(VOLUME_BANDS.common)} y2={y(VOLUME_BANDS.common)} stroke="var(--color-chart-axis)" strokeDasharray="3 4" strokeWidth="1" />
      <text x={W - pad.r} y={y(VOLUME_BANDS.high) - 4} textAnchor="end" fontSize="10" fill="var(--color-chart-axis)">faixa comum 10–20</text>
      {weeks.map((w, i) => {
        const x = pad.l + i * bw + bw * 0.18
        const cx = pad.l + i * bw + bw / 2
        const bwi = bw * 0.64
        if (w.paused)
          return (
            <g key={w.from}>
              <rect x={x} y={y(VOLUME_BANDS.common)} width={bwi} height={base - y(VOLUME_BANDS.common)} rx="3" fill={`url(#${hatch})`} />
              {i % 3 === 0 && <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill="var(--color-chart-axis)">{fmt(w.from)}</text>}
            </g>
          )
        return (
          <g key={w.from}>
            {w.current && (
              <rect x={x} y={y(VOLUME_BANDS.common)} width={bwi} height={base - y(VOLUME_BANDS.common)} rx="3" fill="none" stroke="var(--color-chart-series-1)" strokeOpacity="0.6" strokeDasharray="3 3" />
            )}
            <rect x={x} y={y(w.sets)} width={bwi} height={Math.max(0, base - y(w.sets))} rx="3" fill="var(--color-chart-series-1)" fillOpacity={w.current ? 1 : 0.6} />
            <text x={cx} y={y(w.sets) - 3} textAnchor="middle" fontSize="10" fill="var(--color-chart-axis)">{sets(w.sets)}</text>
            {(w.current || i % 3 === 0) && (
              <text x={cx} y={H - 6} textAnchor="middle" fontSize="10" fill={w.current ? 'var(--color-accent-fg)' : 'var(--color-chart-axis)'}>
                {w.current ? 'atual' : fmt(w.from)}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

/** Detalhe de um músculo: média, tendência de 12 semanas, de onde vem o volume, frequência e último treino. */
export function MuscleDetailSheet({ muscle, volume, onClose }: { muscle: Muscle; volume: MuscleVolume; onClose: () => void }) {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const body = useRef<HTMLDivElement>(null)
  const weeks = useMemo(() => muscleWeeks(state.sessions, state.library, muscle, 12, now), [state.sessions, state.library, muscle, now])
  const r = volume.rows[muscle]
  const label = MUSCLE_LABEL[muscle]
  const per = (n: number) => (volume.weeksUsed ? n / volume.weeksUsed : 0)
  const daysAgo = r.lastAt != null ? Math.floor((now - r.lastAt) / DAY) : null
  const chartLabel = `Séries de ${label} por semana: ${weeks
    .map((w) => `semana de ${fmt(w.from)}, ${w.paused ? 'parado' : sets(w.sets)}${w.current ? ' (em andamento)' : ''}`)
    .join('; ')}`

  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    // leva o foco (e o VoiceOver) para dentro da folha; Esc fecha
    body.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeRef.current()
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Sheet title={label} onClose={onClose}>
      <div ref={body} tabIndex={-1} className="space-y-4 outline-none">
        <div>
          <p className="text-body">
            <b className="text-title-2 tabular-nums">{sets(r.perWeek)}</b> séries por semana
            {r.total > 0 && <span className="text-soft"> · {VOLUME_LEVEL_LABEL[r.level]}</span>}
          </p>
          <p className="text-caption text-subtle">{volumePeriodText(volume)}</p>
          {r.total > 0 && (
            <p className="mt-1 text-footnote text-soft">
              Diretas {sets(per(r.direct))} · indiretas {sets(per(r.indirect))} (como secundário, valem metade)
            </p>
          )}
        </div>

        <section aria-label="Últimas 12 semanas">
          <h3 className="text-caption font-bold uppercase tracking-wider text-subtle">Últimas 12 semanas (segunda a domingo)</h3>
          <WeeksChart weeks={weeks} label={chartLabel} />
          <p className="text-caption text-subtle">Faixa clara = 10 a 20 séries por semana, a faixa mais estudada. A última barra, tracejada, é esta semana.</p>
        </section>

        <section>
          <h3 className="text-caption font-bold uppercase tracking-wider text-subtle">Frequência</h3>
          {r.total > 0 ? (
            <p className="text-footnote text-soft">
              Treinado em {tenth(r.daysPerWeek)} {r.daysPerWeek === 1 ? 'dia' : 'dias'} por semana
              {daysAgo != null && ` · último treino ${daysAgo === 0 ? 'hoje' : daysAgo === 1 ? 'ontem' : `há ${daysAgo} dias`} (${fmt(r.lastAt!)})`}
            </p>
          ) : (
            <p className="text-footnote text-muted">Sem séries neste período.</p>
          )}
        </section>

        {r.sources.length > 0 && (
          <section>
            <h3 className="text-caption font-bold uppercase tracking-wider text-subtle">De onde vem o volume</h3>
            <ul className="mt-1 divide-y divide-line rounded-control bg-surface">
              {r.sources.map((s) => (
                <li key={s.exerciseId}>
                  <button
                    type="button"
                    onClick={() => { onClose(); nav.openExercise(s.exerciseId) }}
                    className="flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2 text-left text-footnote active:bg-surface-2"
                  >
                    <span className="min-w-0 truncate font-semibold">{s.name}</span>
                    <span className="shrink-0 text-muted">
                      {s.direct > 0 && `${sets(per(s.direct))} diretas`}
                      {s.direct > 0 && s.indirect > 0 && ' + '}
                      {s.indirect > 0 && `${sets(per(s.indirect))} indiretas`}
                      /sem
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="mt-1 text-caption text-subtle">Músculo errado? Corrija o principal e os secundários em Rotina › Biblioteca.</p>
          </section>
        )}
      </div>
    </Sheet>
  )
}
