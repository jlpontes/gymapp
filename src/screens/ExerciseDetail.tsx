import { useMemo } from 'react'
import { useStore } from '../store'
import { Card } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { LineChart } from '../components/LineChart'
import { SignalChip } from '../components/SignalChip'
import { compare, entriesFor, isStagnant, recommendations, recordsOf, sessionsSincePR, type Entry } from '../domain/signals'
import { MUSCLE_LABEL } from '../domain/muscles'
import { restStats } from '../domain/rest'
import { dateLabel, kg, num } from '../lib/format'
import { useNav } from '../nav'

const short = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const setsText = (e: Entry) => {
  const loads = new Set(e.sets.map((s) => s.load))
  if (loads.size === 1) return `${num(e.sets[0].load)} kg × ${e.sets.map((s) => s.reps).join(', ')}`
  return e.sets.map((s) => `${num(s.load)}×${s.reps}`).join(', ')
}

export function ExerciseDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { state } = useStore()
  const nav = useNav()
  const info = state.library.find((e) => e.id === id)
  const entries = useMemo(() => entriesFor(state.sessions, id), [state.sessions, id])
  const name = info?.name ?? entries[entries.length - 1]?.log.def.name ?? 'Exercício'
  const last = entries[entries.length - 1]
  const prev = entries[entries.length - 2]
  const cmp = last ? compare(last, prev) : null
  const records = recordsOf(entries)
  const recs = recommendations(entries, last?.log.def.increment ?? 0)
  const rest = restStats(state.sessions, id)
  const trend = last && (last.log.def.type === 'cluster' || last.log.def.type === 'myo')

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title={name} back={onBack} />
      {info && (
        <p className="-mt-2 text-sm text-neutral-400">
          {MUSCLE_LABEL[info.muscle]}
          {info.secondary.length > 0 && ` · ${info.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}`}
          {info.perSide && ' · carga por lado'}
        </p>
      )}

      {!last ? (
        <Card>
          <p className="text-neutral-300">Ainda sem registros.</p>
          <p className="mt-1 text-sm text-neutral-500">Depois do primeiro treino com este exercício, aparecem aqui a comparação, os recordes e o gráfico.</p>
        </Card>
      ) : (
        <>
          <Card className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-bold">Anterior × último</h2>
              {cmp && <SignalChip signal={cmp.signal} stagnant={isStagnant(entries)} />}
            </div>
            <div className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1.5 text-[15px] tabular-nums">
              {prev && (
                <>
                  <span className="text-neutral-500">{short(prev.ts)}</span>
                  <span className="text-neutral-300">{setsText(prev)}</span>
                </>
              )}
              <span className="text-neutral-500">{short(last.ts)}</span>
              <span className="font-semibold">{setsText(last)}</span>
            </div>
            {cmp && <p className="text-sm text-neutral-400">{cmp.detail}</p>}
          </Card>

          {recs.length > 0 && (
            <Card className="space-y-2 ring-amber-400/30">
              <h2 className="font-bold text-amber-300">Sugestões</h2>
              {recs.map((r) => (
                <p key={r} className="text-sm text-neutral-300">{r}</p>
              ))}
              <p className="text-xs text-neutral-500">Nada é alterado sozinho. Você decide no próximo treino.</p>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-2">
            {[
              ['Maior carga', records.maxLoad && kg(records.maxLoad.value), records.maxLoad?.ts],
              ['Melhor 1RM est.', records.bestE1rm && kg(records.bestE1rm.value), records.bestE1rm?.ts],
              ['Mais reps na maior carga', records.mostRepsAtMax && `${records.mostRepsAtMax.reps} × ${num(records.mostRepsAtMax.load)} kg`, records.mostRepsAtMax?.ts],
              ['Sessões sem recorde', String(sessionsSincePR(entries)), undefined],
            ].map(([label, value, ts]) => (
              <div key={label as string} className="rounded-2xl bg-neutral-900 p-3 ring-1 ring-white/5">
                <p className="text-xs text-neutral-500">{label}</p>
                <p className="text-lg font-bold tabular-nums">{value ?? '–'}</p>
                {ts && <p className="text-xs text-neutral-500">{short(ts as number)}</p>}
              </div>
            ))}
          </div>

          {entries.length >= 2 && (
            <Card>
              <div className="mb-2 flex gap-4 text-sm">
                <span className="font-semibold text-emerald-400">━ Carga máxima</span>
                <span className="font-semibold text-amber-300">┅ 1RM estimado</span>
              </div>
              <LineChart points={entries.slice(-24).map((e) => ({ ts: e.ts, maxLoad: e.maxLoad, e1rm: e.bestE1rm, best: '' }))} />
              {trend && <p className="mt-2 text-xs text-neutral-500">Em Cluster e Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.</p>}
            </Card>
          )}

          {rest && (
            <p className="px-1 text-sm text-neutral-400">
              Descanso real médio: <b className="text-white">{rest.avg}s</b> (planejado {rest.planned}s, últimas {rest.samples} pausas)
            </p>
          )}

          <Card className="!p-0">
            <h2 className="px-4 pt-4 font-bold">Histórico</h2>
            <div className="divide-y divide-white/5">
              {[...entries].reverse().map((e) => (
                <button key={e.sessionId} onClick={() => nav.openSession(e.sessionId)} className="block w-full px-4 py-3 text-left active:bg-white/5">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="text-neutral-400">{dateLabel(e.ts)}</span>
                    <span className="text-amber-300 tabular-nums">{kg(e.bestE1rm)}</span>
                  </div>
                  <p className="text-[15px] tabular-nums">{setsText(e)}{e.log.rir != null && <span className="text-neutral-500"> · RIR {e.log.rir === 3 ? '3+' : e.log.rir}</span>}</p>
                  {(e.log.tags?.length || e.log.substitutedFrom) && (
                    <p className="text-xs text-neutral-500">
                      {e.log.substitutedFrom && `no lugar de ${e.log.substitutedFrom.name}`}
                      {e.log.tags?.length ? ` ${e.log.tags.join(' · ')}` : ''}
                    </p>
                  )}
                </button>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
