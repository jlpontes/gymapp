import { useState } from 'react'
import { useNow } from '../lib/useNow'
import { useNav } from '../nav'
import { PageHeader } from '../components/PageHeader'
import { weekStart } from '../domain/analytics'
import type { Session } from '../types'
import { useStore } from '../store'
import { Badge, Button, Card, Sheet } from '../components/ui'
import { ClaudeButton } from '../components/ClaudeButton'
import { SessionEditor } from '../components/SessionEditor'
import { IconClock, IconWeight } from '../components/icons'
import { finishedSessions, metGoal, setReps } from '../lib/progress'
import { useVolume } from '../lib/useVolume'
import { dateLabel, duration, num } from '../lib/format'
import { TAG_LABEL } from '../domain/tags'

const DAY = 86_400_000

/** Calendário das últimas 12 semanas (colunas = semanas, linhas = seg…dom). */
function Calendar({ sessions, onOpen }: { sessions: Session[]; onOpen: (id: string) => void }) {
  const today = new Date(useNow())
  today.setHours(0, 0, 0, 0)
  const start = weekStart(today.getTime()) - 11 * 7 * DAY
  const byDay = new Map<number, Session[]>()
  for (const s of sessions) {
    const d = new Date(s.startedAt)
    d.setHours(0, 0, 0, 0)
    byDay.set(d.getTime(), [...(byDay.get(d.getTime()) ?? []), s])
  }
  const weeks = Array.from({ length: 12 }, (_, w) => start + w * 7 * DAY)
  const count = sessions.filter((x) => x.startedAt >= start).length
  return (
    <Card className="!p-3">
      {/* Grade visual (toque rápido). O VoiceOver ouve o resumo; cada treino está na lista abaixo, com botão grande. */}
      <p className="sr-only">Calendário das últimas 12 semanas: {count} treino{count === 1 ? '' : 's'}. A lista de treinos vem a seguir.</p>
      <div className="flex gap-1" aria-hidden>
        <div className="flex flex-col gap-1 pt-5 text-[11px] leading-6 text-neutral-600">
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => <span key={i} className="h-6">{i % 2 === 0 ? d : ''}</span>)}
        </div>
        {weeks.map((w, wi) => {
          const label = new Date(w).getDate() <= 7 || wi === 0 ? new Date(w).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') : ''
          return (
            <div key={w} className="flex flex-1 flex-col gap-1">
              <span className="h-4 text-[11px] text-neutral-500">{label}</span>
              {Array.from({ length: 7 }, (_, d) => {
                const ts = w + d * DAY
                const list = byDay.get(new Date(ts).setHours(0, 0, 0, 0))
                const future = ts > today.getTime()
                const isToday = ts === today.getTime()
                return (
                  <button
                    key={d}
                    disabled={!list}
                    onClick={() => list && onOpen(list[0].id)}
                    tabIndex={-1}
                    data-small-target-ok
                    aria-label={new Date(ts).toLocaleDateString('pt-BR')}
                    className={`h-6 rounded-[5px] ${list ? 'bg-emerald-500' : future ? 'bg-transparent' : 'bg-white/[0.06]'} ${isToday ? 'ring-1 ring-amber-400' : ''}`}
                  />
                )
              })}
            </div>
          )
        })}
      </div>
    </Card>
  )
}

export function History({ openId, onOpen }: { openId: string | null; onOpen: (id: string | null) => void }) {
  const { state, update, checkpoint } = useStore()
  const nav = useNav()
  const volume = useVolume()
  const sessions = finishedSessions(state.sessions)
  const open = sessions.find((s) => s.id === openId)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editing, setEditing] = useState(false)

  return (
    <div className="space-y-3 pb-6">
      <PageHeader title="Histórico" settings />
      <Calendar sessions={sessions} onOpen={(id) => onOpen(id)} />
      {sessions.length === 0 && <p className="px-1 text-neutral-400">Nenhum treino concluído ainda. Cada treino finalizado aparece no calendário e nesta lista.</p>}
      {sessions.length > 0 && <ClaudeButton />}
      {sessions.map((s) => (
        <button key={s.id} onClick={() => onOpen(s.id)} className="block w-full text-left">
          <Card className="active:bg-neutral-800">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold">{s.workoutName}</p>
              <p className="shrink-0 text-sm text-neutral-500">{dateLabel(s.startedAt)}</p>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-sm text-neutral-400">
              <IconClock size={14} /> {duration(s.finishedAt! - s.startedAt)}
              <IconWeight size={14} className="ml-2" /> {volume(s).toLocaleString('pt-BR')} kg
            </p>
            {s.note && <p className="mt-1 truncate text-sm text-amber-200/80">“{s.note}”</p>}
          </Card>
        </button>
      ))}

      {open && (
        <Sheet title={open.workoutName} onClose={() => { onOpen(null); setConfirmDelete(false); setEditing(false) }}>
          <p className="-mt-2 mb-4 text-sm text-neutral-400">
            {dateLabel(open.startedAt)} · {duration(open.finishedAt! - open.startedAt)} · {volume(open).toLocaleString('pt-BR')} kg
          </p>
          <textarea
            key={open.id}
            defaultValue={open.note ?? ''}
            placeholder="Nota do dia (sono, energia, dor…)"
            rows={2}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (open.note ?? '')) update((d) => { const x = d.sessions.find((x) => x.id === open.id); if (x) x.note = v || undefined }) }}
            className="mb-4 w-full rounded-xl bg-neutral-900 p-3 text-base outline-none ring-1 ring-white/10 focus:ring-emerald-500"
          />
          <Button
            className="mb-4 w-full"
            variant={editing ? 'primary' : 'ghost'}
            onClick={async () => {
              if (!editing) await checkpoint(`Antes de editar o treino de ${dateLabel(open.startedAt)}`)
              setEditing((v) => !v)
            }}
          >
            {editing ? 'Concluir edição' : 'Editar treino'}
          </Button>
          {editing ? <SessionEditor sessionId={open.id} /> : (
          <div className="space-y-3">
            {open.blocks.flatMap((b) =>
              b.exercises.map((e) => (
                <button key={b.blockId + e.exerciseId} onClick={() => nav.openExercise(e.exerciseId)} className="block w-full rounded-xl bg-neutral-900 p-3 text-left active:bg-neutral-800">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{e.def.name} <span className="text-neutral-600">›</span></p>
                    {metGoal(e) && <Badge>✓ Meta</Badge>}
                  </div>
                  {e.substitutedFrom && <p className="text-xs text-neutral-500">no lugar de {e.substitutedFrom.name}</p>}
                  <p className="mt-1 text-sm text-neutral-300">
                    {e.sets.filter((x) => x.done).map((x, i) =>
                      e.def.type === 'isometric' ? `${e.def.duration}s` : `${num(x.load ?? 0)}×${setReps(x, e.def)}${e.def.type === 'myo' && i === 0 ? ' |' : ''}`,
                    ).join('  ') || 'não feito'}
                    {e.rir != null && <span className="text-neutral-500"> · RIR {e.rir === 3 ? '3+' : e.rir}</span>}
                  </p>
                  {!!e.tags?.length && <p className="mt-1 flex gap-1.5">{e.tags.map((t) => <Badge key={t} tone={t === 'otimo' ? 'green' : 'amber'}>{TAG_LABEL[t] ?? t}</Badge>)}</p>}
                </button>
              )),
            )}
          </div>
          )}
          <ClaudeButton focus={open} className="mt-5" />
          {!confirmDelete ? (
            <button className="mt-4 w-full min-h-11 text-sm text-red-400" onClick={() => setConfirmDelete(true)}>Excluir treino</button>
          ) : (
            <Button
              variant="danger"
              className="mt-4 w-full"
              onClick={() => {
                void checkpoint(`Antes de excluir o treino de ${dateLabel(open.startedAt)}`).then(() => update((d) => { d.sessions = d.sessions.filter((x) => x.id !== open.id) }))
                onOpen(null)
                setConfirmDelete(false)
              }}
            >
              Confirmar exclusão
            </Button>
          )}
        </Sheet>
      )}
    </div>
  )
}
