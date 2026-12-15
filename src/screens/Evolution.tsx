import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { Card } from '../components/ui'
import { LineChart } from '../components/LineChart'
import { exerciseHistory } from '../lib/progress'
import { dateLabel, kg } from '../lib/format'

export function Evolution() {
  const { state } = useStore()
  const exercises = useMemo(() => {
    const map = new Map<string, string>()
    for (const w of state.workouts) for (const b of w.blocks) for (const e of b.exercises) if (e.type !== 'isometric') map.set(e.id, e.name)
    for (const s of state.sessions) for (const b of s.blocks) for (const e of b.exercises) if (e.def.type !== 'isometric' && !map.has(e.exerciseId)) map.set(e.exerciseId, e.def.name)
    return [...map.entries()]
  }, [state.workouts, state.sessions])
  const [id, setId] = useState(exercises[0]?.[0] ?? '')
  const points = useMemo(() => exerciseHistory(state.sessions, id), [state.sessions, id])
  const best = points.reduce((m, p) => Math.max(m, p.e1rm), 0)

  return (
    <div className="space-y-4 pt-[calc(env(safe-area-inset-top)+16px)]">
      <h1 className="text-2xl font-black">Evolução</h1>
      <select
        value={id}
        onChange={(e) => setId(e.target.value)}
        className="h-12 w-full rounded-xl bg-neutral-900 px-3 text-base font-semibold ring-1 ring-white/10"
      >
        {exercises.map(([eid, name]) => (
          <option key={eid} value={eid}>{name}</option>
        ))}
      </select>

      {points.length === 0 ? (
        <p className="text-neutral-400">Ainda sem registros deste exercício.</p>
      ) : (
        <>
          <Card>
            <div className="mb-2 flex gap-4 text-sm">
              <span className="font-semibold text-emerald-400">━ Carga máxima</span>
              <span className="font-semibold text-amber-300">┅ 1RM estimado</span>
            </div>
            <LineChart points={points} />
            <p className="mt-2 text-xs text-neutral-500">1RM estimado pela fórmula de Epley. Melhor marca: {kg(best)}.</p>
          </Card>
          <Card className="space-y-2">
            {[...points].reverse().map((p) => (
              <div key={p.ts} className="flex justify-between text-sm">
                <span className="text-neutral-400">{dateLabel(p.ts)}</span>
                <span>{p.best}</span>
                <span className="text-amber-300">{kg(p.e1rm)}</span>
              </div>
            ))}
          </Card>
        </>
      )}
    </div>
  )
}
