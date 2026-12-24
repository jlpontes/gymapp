import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { Button, Sheet } from './ui'
import { SignalChip } from './SignalChip'
import { ClaudeButton } from './ClaudeButton'
import { QuickBackup } from './QuickBackup'
import { compare, entriesFor, entryOf } from '../domain/signals'
import { recordText, sessionRecord } from '../domain/records'
import { sideWarmup } from '../lib/progress'
import { suggestContext } from '../domain/suggest'
import { nextLoad } from '../domain/progressionExplain'
import { NextLoadLabel } from './NextLoadLabel'
import { useVolume } from '../lib/useVolume'
import { duration } from '../lib/format'
import { TAG_LABEL, TAGS } from '../domain/tags'
import { CHOSEN, UNCHOSEN } from './tones'

/**
 * Resumo logo depois de salvar: o que evoluiu e nota do dia. As etiquetas (Ótimo, Técnica ruim, Dor)
 * ficam atrás de um botão, para a tela não ficar carregada. Backup em um toque antes do Concluir;
 * "Analisar com Claude" vem por último.
 */
export function FinishSummary({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const { state, update } = useStore()
  const [tagging, setTagging] = useState(false)
  const volume = useVolume()
  const s = state.sessions.find((x) => x.id === sessionId)

  const rows = useMemo(() => {
    if (!s) return []
    // "Próxima vez": o que o motor vai sugerir no próximo treino (mesma conta do treino, sem check-in).
    // Usa a prescrição atual da ficha; exercício trocado só neste treino usa a dele.
    const ctx = suggestContext(state, s.finishedAt ?? s.startedAt)
    const fichas = state.workouts.find((w) => w.id === s.workoutId)?.blocks.flatMap((b) => b.exercises) ?? []
    return s.blocks.flatMap((b, bi) =>
      b.exercises.map((log, ei) => {
        const warm = sideWarmup(s, b, log.exerciseId)
        const cur = entryOf(s, log)
        const prev = entriesFor(state.sessions, log.exerciseId).filter((e) => e.ts < s.startedAt).at(-1)
        const c = cur ? compare(cur, prev) : null
        // o recorde mais importante deste exercício no treino (carga > reps > 1RM), com o valor de antes
        const pr = sessionRecord(state.sessions, s.id, log.exerciseId)
        // Seguiu uma sugestão reduzida (volta de pausa ou ajuste do dia): a queda era o plano
        const sug = log.suggestion
        const planned = !!cur && !!sug && (sug.source === 'return' || sug.source === 'day') && cur.maxLoad >= sug.load
        const done = !warm && log.sets.some((x) => x.done)
        // fora da ficha não muda a carga da ficha: sem "Próxima vez"
        const next = done && !b.extra ? nextLoad(fichas.find((d) => d.id === log.exerciseId) ?? log.def, ctx) : null
        return { bi, ei, log, c, pr, planned, done, next: next?.kind === 'none' ? null : next }
      }),
    )
  }, [s, state])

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
      <p className="-mt-2 text-footnote text-muted">
        {s.workoutName} · {duration((s.finishedAt ?? s.startedAt) - s.startedAt)} · {sets} séries · {volume(s).toLocaleString('pt-BR')} kg
      </p>
      <p className="mt-3 text-lg font-bold">
        {prs > 0 ? <><span aria-hidden="true">★ </span>{`${prs} recorde${prs > 1 ? 's' : ''}`}</> : up > 0 ? `▲ ${up} exercício${up > 1 ? 's' : ''} evoluíram` : 'Treino registrado'}
      </p>

      <ul className="mt-3 divide-y divide-line rounded-control bg-surface">
        {rows.filter((r) => r.done).map(({ bi, ei, log, c, pr, planned, next }) => (
          <li key={`${bi}-${ei}`} className="px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <p className="min-w-0 font-semibold leading-snug">{pr && <span aria-hidden="true" className="text-fg">★ </span>}{log.def.name}</p>
              {c && <SignalChip signal={c.signal} planned={planned} />}
            </div>
            {pr && (
              <p className="text-footnote font-semibold text-fg">
                <span aria-hidden="true">{recordText(pr)}</span>
                <span className="sr-only">{recordText(pr, { spoken: true })}</span>
              </p>
            )}
            {c && c.signal !== 'first' && (
              <p className="text-caption text-muted">
                {c.detail}{planned && c.signal === 'down' ? (log.suggestion?.source === 'return' ? ' · volta de pausa' : ' · ajuste do dia') : ''}
              </p>
            )}
            {next && (
              <p className="mt-0.5 text-caption text-muted">
                Próxima vez: <NextLoadLabel next={next} /> · {next.why}
              </p>
            )}
            {!tagging && !!log.tags?.length && (
              <p className="mt-1 text-caption font-semibold text-warning-fg">{log.tags.map((t) => TAG_LABEL[t] ?? t).join(' · ')}</p>
            )}
            {tagging && (
              <div className="mt-2 flex gap-1.5">
                {TAGS.map((t) => {
                  const on = !!log.tags?.includes(t.id)
                  return (
                    <button
                      key={t.id}
                      aria-pressed={on}
                      onClick={() => toggleTag(bi, ei, t.id)}
                      className={`min-h-11 rounded-full px-3 text-footnote font-semibold ${on ? CHOSEN : UNCHOSEN}`}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>
            )}
          </li>
        ))}
      </ul>
      {rows.some((r) => r.next) && (
        <p className="mt-2 text-caption text-muted">Próxima vez: com quanto cada exercício começa no próximo treino. Nada muda sem o seu toque.</p>
      )}
      <button
        aria-expanded={tagging}
        onClick={() => setTagging((v) => !v)}
        className="mt-2 min-h-11 w-full rounded-control text-footnote font-semibold text-soft ring-1 ring-line-strong active:bg-fg/5"
      >
        {tagging ? 'Pronto' : 'Etiquetar: ótimo, técnica ruim ou dor'}
      </button>

      <textarea
        defaultValue={s.note ?? ''}
        placeholder="Nota do dia (sono, energia, dor…)"
        rows={2}
        onBlur={(e) => {
          const v = e.target.value.trim()
          update((d) => { const x = d.sessions.find((x) => x.id === sessionId); if (x) x.note = v || undefined })
        }}
        aria-label="Nota do dia"
        className="mt-4 w-full rounded-control bg-surface p-3 text-base outline-none ring-1 ring-line-strong focus:ring-accent"
      />
      <QuickBackup />
      <Button variant="primary" className="mt-3 h-14 w-full text-lg" onClick={onClose}>Concluir</Button>
      <ClaudeButton focus={s} className="mt-6" />
    </Sheet>
  )
}
