import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useNav } from '../nav'
import { PageHeader } from '../components/PageHeader'
import { weekStart } from '../domain/analytics'
import type { Session } from '../types'
import { useStore } from '../store'
import { Badge, Button, Card, EmptyState, ListGroup, SectionTitle, Sheet } from '../components/ui'
import { ClaudeButton } from '../components/ClaudeButton'
import { SessionEditor } from '../components/SessionEditor'
import { IconCalendar, IconChevron, IconClock, IconWeight } from '../components/icons'
import { PastWorkoutSheet } from '../components/PastWorkout'
import { finishedSessions, metGoal, setReps, sideWarmup } from '../lib/progress'
import { useVolume } from '../lib/useVolume'
import { dateLabel, duration, num } from '../lib/format'
import { TAG_LABEL } from '../domain/tags'
import { weekStreak, type WeekMark } from '../domain/reports'

const DAY = 86_400_000

/** Calendário das últimas 12 semanas (colunas = semanas, linhas = seg…dom). */
function Calendar({ sessions, onOpen, marks }: { sessions: Session[]; onOpen: (id: string) => void; marks: Map<number, WeekMark> }) {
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
  const met = weeks.filter((w) => marks.get(w)?.state === 'met').length
  // embaixo de cada semana: ✓ na meta, o número de treinos se não bateu, "–" pausa ou lesão (cor neutra)
  const glyph = (m?: WeekMark) => (!m || m.state === 'current' ? '' : m.state === 'met' ? '✓' : m.state === 'paused' || m.state === 'injury' ? '–' : String(m.count))
  return (
    <Card className="!p-3">
      {/* Grade visual (toque rápido). O VoiceOver ouve o resumo; cada treino está na lista abaixo, com botão grande. */}
      <p className="sr-only">Calendário das últimas 12 semanas: {count} treino{count === 1 ? '' : 's'}, {met} semana{met === 1 ? '' : 's'} na meta. A lista de treinos vem a seguir.</p>
      <div className="flex gap-1" aria-hidden>
        <div className="flex flex-col gap-1 pt-5 text-[11px] leading-6 text-faint">
          {['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].map((d, i) => <span key={i} className="h-6">{i % 2 === 0 ? d : ''}</span>)}
        </div>
        {weeks.map((w, wi) => {
          const label = new Date(w).getDate() <= 7 || wi === 0 ? new Date(w).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '') : ''
          return (
            <div key={w} className="flex flex-1 flex-col gap-1">
              <span className="h-4 text-[11px] text-subtle">{label}</span>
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
                    className={`h-6 rounded-[5px] ${list ? 'bg-accent' : future ? 'bg-transparent' : 'bg-fg/[0.06]'} ${isToday ? 'ring-1 ring-warning' : ''}`}
                  />
                )
              })}
              <span className={`h-4 text-center text-[11px] font-bold leading-4 ${marks.get(w)?.state === 'met' ? 'text-accent-fg' : 'text-subtle'}`}>{glyph(marks.get(w))}</span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

/** Treinos agrupados por mês (mais recente primeiro). */
function byMonth(sessions: Session[]) {
  const groups: { key: string; label: string; items: Session[] }[] = []
  for (const s of sessions) {
    const d = new Date(s.startedAt)
    const key = `${d.getFullYear()}-${d.getMonth()}`
    if (groups.at(-1)?.key !== key) {
      const label = d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
      groups.push({ key, label: label[0].toUpperCase() + label.slice(1), items: [] })
    }
    groups.at(-1)!.items.push(s)
  }
  return groups
}

function SessionRow({ s, volume, onOpen }: { s: Session; volume: number; onOpen: () => void }) {
  const d = new Date(s.startedAt)
  return (
    <button onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left active:bg-fg/5">
      <span className="w-9 shrink-0 text-center leading-none" aria-hidden>
        <span className="block text-title-3 font-bold tabular-nums">{d.getDate()}</span>
        <span className="mt-0.5 block text-caption uppercase text-subtle">{d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</span>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold leading-snug">{s.workoutName}</span>
        <span className="mt-0.5 flex items-center gap-1.5 text-footnote text-muted">
          <IconClock size={14} /> {duration(s.finishedAt! - s.startedAt)}
          <IconWeight size={14} className="ml-2" /> {volume.toLocaleString('pt-BR')} kg
          <span className="sr-only">, {dateLabel(s.startedAt)}</span>
        </span>
        {s.note && <span className="mt-0.5 block truncate text-footnote text-warning-fg/80">“{s.note}”</span>}
      </span>
      <IconChevron size={18} className="shrink-0 text-faint" />
    </button>
  )
}

export function History({ openId, onOpen }: { openId: string | null; onOpen: (id: string | null) => void }) {
  const { state, update, checkpoint } = useStore()
  const nav = useNav()
  const volume = useVolume()
  const sessions = finishedSessions(state.sessions)
  const now = useNow()
  const marks = useMemo(
    () => new Map(weekStreak(state.sessions, state.settings.weeklyGoal, now, state.events).weeks.map((w) => [w.from, w])),
    [state.sessions, state.settings.weeklyGoal, now, state.events],
  )
  const open = sessions.find((s) => s.id === openId)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [editing, setEditing] = useState(false)
  const [past, setPast] = useState(false)

  return (
    <div className="space-y-4 pb-6">
      <PageHeader title="Histórico" settings />
      {sessions.length === 0 ? (
        <EmptyState
          icon={IconCalendar}
          title="Nenhum treino salvo ainda"
          action={<Button variant="primary" className="w-full" onClick={() => nav.go('today')}>Ir para o treino de hoje</Button>}
        >
          Ao tocar em Finalizar no fim de um treino, ele aparece aqui: no calendário das últimas 12 semanas e nesta lista, com duração, volume e cada série.
        </EmptyState>
      ) : (
        <>
          <Calendar sessions={sessions} onOpen={(id) => onOpen(id)} marks={marks} />
          <ClaudeButton />
        </>
      )}
      <Button className="w-full" onClick={() => setPast(true)}>Registrar treino que já fiz</Button>
      {past && <PastWorkoutSheet onClose={() => setPast(false)} onSaved={(id) => { setPast(false); onOpen(id) }} />}
      {byMonth(sessions).map((g) => (
        <section key={g.key}>
          <SectionTitle action={<span className="text-caption text-subtle">{g.items.length} treino{g.items.length === 1 ? '' : 's'}</span>}>
            {g.label}
          </SectionTitle>
          <ListGroup>
            {g.items.map((s) => <SessionRow key={s.id} s={s} volume={volume(s)} onOpen={() => onOpen(s.id)} />)}
          </ListGroup>
        </section>
      ))}

      {open && (
        <Sheet title={open.workoutName} onClose={() => { onOpen(null); setConfirmDelete(false); setEditing(false) }}>
          <p className="-mt-2 mb-4 text-footnote text-muted">
            {dateLabel(open.startedAt)} · {duration(open.finishedAt! - open.startedAt)} · {volume(open).toLocaleString('pt-BR')} kg
          </p>
          <textarea
            key={open.id}
            defaultValue={open.note ?? ''}
            placeholder="Nota do dia (sono, energia, dor…)"
            rows={2}
            onBlur={(e) => { const v = e.target.value.trim(); if (v !== (open.note ?? '')) update((d) => { const x = d.sessions.find((x) => x.id === open.id); if (x) x.note = v || undefined }) }}
            className="mb-4 w-full rounded-control bg-surface p-3 outline-none ring-1 ring-line-strong focus:ring-2 focus:ring-accent"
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
                <button key={b.blockId + e.exerciseId} onClick={() => nav.openExercise(e.exerciseId)} className="block w-full rounded-control bg-surface p-3 text-left active:bg-surface-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{e.def.name}{sideWarmup(open, b, e.exerciseId) && <span className="font-normal text-subtle"> · aquecimento</span>} <span className="text-faint" aria-hidden>›</span></p>
                    {!b.extra && metGoal(e) && <Badge>✓ Meta</Badge>}
                  </div>
                  {e.substitutedFrom && <p className="text-caption text-subtle">no lugar de {e.substitutedFrom.name}</p>}
                  <p className="mt-1 text-footnote tabular-nums text-soft">
                    {e.sets.filter((x) => x.done).map((x, i) =>
                      e.def.type === 'isometric' ? `${e.def.duration}s` : `${num(x.load ?? 0)}×${setReps(x, e.def)}${e.def.type === 'myo' && i === 0 ? ' |' : ''}`,
                    ).join('  ') || 'não feito'}
                    {e.rir != null && <span className="text-subtle"> · RIR {e.rir === 3 ? '3+' : e.rir}</span>}
                  </p>
                  {!!e.tags?.length && <p className="mt-1 flex gap-1.5">{e.tags.map((t) => <Badge key={t} tone={t === 'otimo' ? 'green' : 'amber'}>{TAG_LABEL[t] ?? t}</Badge>)}</p>}
                </button>
              )),
            )}
          </div>
          )}
          <ClaudeButton focus={open} className="mt-5" />
          {!confirmDelete ? (
            <button className="mt-4 w-full min-h-11 text-footnote text-danger-fg" onClick={() => setConfirmDelete(true)}>Excluir treino</button>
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
