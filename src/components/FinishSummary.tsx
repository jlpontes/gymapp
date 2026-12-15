import { useMemo } from 'react'
import { useStore } from '../store'
import { Button, Sheet } from './ui'
import { SignalChip } from './SignalChip'
import { ClaudeButton } from './ClaudeButton'
import { compare, entriesFor, entryOf, prEvents } from '../domain/signals'
import { useVolume } from '../lib/useVolume'
import { duration } from '../lib/format'

export const TAGS = [
  { id: 'otimo', label: 'Ótimo' },
  { id: 'tecnica', label: 'Técnica ruim' },
  { id: 'dor', label: 'Dor' },
] as const

/** Resumo logo depois de salvar: o que evoluiu, etiquetas rápidas e nota do dia. */
export function FinishSummary({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { state, update } = useStore()
  const volume = useVolume()
  const s = state.sessions.find((x) => x.id === sessionId)

  const rows = useMemo(() => {
    if (!s) return []
    return s.blocks.flatMap((b, bi) =>
      b.exercises.map((log, ei) => {
        const cur = entryOf(s, log)
        const prev = entriesFor(state.sessions, log.exerciseId).filter((e) => e.ts < s.startedAt).at(-1)
        const c = cur ? compare(cur, prev) : null
        const pr = prEvents(state.sessions, log.exerciseId, log.def.name).some((p) => p.ts === s.startedAt)
        return { bi, ei, log, c, pr, done: log.sets.some((x) => x.done) }
      }),
    )
  }, [s, state.sessions])

  if (!s) return null
  const sets = s.blocks.reduce((n, b) => n + b.exercises.reduce((m, e) => m + e.sets.filter((x) => x.done).length, 0), 0)
  const prs = rows.filter((r) => r.pr).length
  const up = rows.filter((r) => r.c && (r.c.signal === 'load_up' || r.c.signal === 'reps_up')).length

  const toggleTag = (bi: number, ei: number, tag: string) =>
    update((d) => {
      const l = d.sessions.find((x) => x.id === sessionId)?.blocks[bi]?.exercises[ei]
      if (!l) return
      const t = new Set(l.tags ?? [])
      if (t.has(tag)) t.delete(tag)
      else t.add(tag)
      l.tags = t.size ? [...t] : undefined
    })

  return (
    <Sheet title="Treino salvo ✓" onClose={onClose}>
      <p className="-mt-2 text-sm text-neutral-400">
        {s.workoutName} · {duration((s.finishedAt ?? s.startedAt) - s.startedAt)} · {sets} séries · {volume(s).toLocaleString('pt-BR')} kg
      </p>
      <p className="mt-3 text-lg font-bold">
        {prs > 0 ? `🏆 ${prs} recorde${prs > 1 ? 's' : ''}` : up > 0 ? `▲ ${up} exercício${up > 1 ? 's' : ''} evoluíram` : 'Treino registrado'}
      </p>

      <div className="mt-3 space-y-2">
        {rows.filter((r) => r.done).map(({ bi, ei, log, c, pr }) => (
          <div key={`${bi}-${ei}`} className="rounded-xl bg-neutral-900 p-3">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 font-semibold">{pr && '🏆 '}{log.def.name}</p>
              {c && <SignalChip signal={c.signal} />}
            </div>
            {c && c.signal !== 'first' && <p className="text-xs text-neutral-500">{c.detail}</p>}
            <div className="mt-2 flex gap-1.5">
              {TAGS.map((t) => {
                const on = log.tags?.includes(t.id)
                return (
                  <button
                    key={t.id}
                    onClick={() => toggleTag(bi, ei, t.id)}
                    className={`h-8 rounded-full px-3 text-xs font-semibold ${on ? (t.id === 'otimo' ? 'bg-emerald-500 text-black' : 'bg-amber-400 text-black') : 'bg-neutral-800 text-neutral-400'}`}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>

      <textarea
        defaultValue={s.note ?? ''}
        placeholder="Nota do dia (sono, energia, dor…)"
        rows={2}
        onBlur={(e) => {
          const v = e.target.value.trim()
          update((d) => { const x = d.sessions.find((x) => x.id === sessionId); if (x) x.note = v || undefined })
        }}
        className="mt-4 w-full rounded-xl bg-neutral-900 p-3 text-base outline-none ring-1 ring-white/10 focus:ring-emerald-500"
      />
      <ClaudeButton focus={s} className="mt-3" />
      <Button variant="primary" className="mt-3 w-full text-lg" onClick={onClose}>Concluir</Button>
    </Sheet>
  )
}
