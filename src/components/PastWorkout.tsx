import { useState } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { addDays, dayStart } from '../domain/dates'
import { fromInputDate, toInputDate } from '../lib/format'
import { extraDef, MAX_SETS, newPastDraft, pastSession, pastSetCount, type PastDraft, type PastExercise, type PastSet } from '../domain/freeWorkout'
import { loadPastDraft, storePastDraft } from '../lib/pastDraft'
import { rirLabel, rirMeaning, rpeLabel } from '../domain/effort'
import { PickOrCreate } from './AddExercise'
import { IconTrash } from './icons'
import { Button, Card, CheckButton, Field, NumField, Segmented, Sheet } from './ui'

const RIR = [0, 1, 2, 3].map((v) => ({ value: v, label: v === 0 ? 'RIR 0' : rirLabel(v), hint: `${rirMeaning(v)}, RPE ${rpeLabel(v)}` }))

/**
 * "Registrar treino que já fiz": dia, exercícios, carga e reps. Entra no Histórico como treino livre.
 * O rascunho fica guardado no aparelho até salvar (fechar sem querer não perde nada).
 */
export function PastWorkoutSheet({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const { state, update } = useStore()
  const now = useNow()
  const [draft, setDraft] = useState<PastDraft>(() => loadPastDraft() ?? newPastDraft(addDays(dayStart(now), -1)))
  const [picking, setPicking] = useState(false)
  const set = (patch: Partial<PastDraft>) => {
    const next = { ...draft, ...patch }
    setDraft(next)
    storePastDraft(next)
  }
  const setEx = (i: number, patch: Partial<PastExercise>) => set({ exercises: draft.exercises.map((e, k) => (k === i ? { ...e, ...patch } : e)) })
  const count = pastSetCount(draft)

  const add = (lib: PastExercise['lib']) => {
    const def = extraDef(lib, state.workouts, state.sessions)
    set({ exercises: [...draft.exercises, { lib, rir: null, sets: Array.from({ length: def.sets }, () => ({ load: null, reps: null })) }] })
    setPicking(false)
  }
  const save = () => {
    const s = pastSession(draft, state.workouts, state.sessions, Date.now())
    if (!s) return
    update((d) => { d.sessions.push(s) })
    storePastDraft(null)
    onSaved(s.id)
  }

  if (picking) return <PickOrCreate onPick={add} onClose={() => setPicking(false)} />

  return (
    <Sheet title="Registrar treino que já fiz" onClose={onClose}>
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Dia">
            <input
              type="date"
              value={toInputDate(draft.day)}
              max={toInputDate(now)}
              onChange={(e) => { if (e.target.value) set({ day: Math.min(dayStart(now), fromInputDate(e.target.value)) }) }}
              className="h-12 w-full min-w-0 rounded-control bg-surface-2 px-3 text-base outline-none"
            />
          </Field>
          <Field label="Duração (min)">
            <NumField value={draft.minutes} decimal={false} onChange={(minutes) => set({ minutes })} placeholder="60" className="w-full" />
          </Field>
        </div>

        {draft.exercises.map((e, i) => (
          <PastExerciseCard
            key={`${e.lib.id}-${i}`}
            ex={e}
            isometric={extraDef(e.lib, state.workouts, state.sessions).type === 'isometric'}
            onChange={(patch) => setEx(i, patch)}
            onRemove={() => set({ exercises: draft.exercises.filter((_, k) => k !== i) })}
          />
        ))}

        <Button className="w-full" onClick={() => setPicking(true)}>+ Exercício</Button>

        <Field label="Nota (opcional)">
          <input
            value={draft.note}
            onChange={(e) => set({ note: e.target.value })}
            placeholder="ex: outra academia, com um amigo"
            className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent"
          />
        </Field>

        <Button variant="primary" className="h-14 w-full text-lg" disabled={count === 0} onClick={save}>
          {count === 0 ? 'Salvar treino' : `Salvar treino (${count} série${count === 1 ? '' : 's'})`}
        </Button>
        <p className="text-footnote text-muted">
          Só entram as séries com reps. O treino conta para a semana, o volume e os recordes; a ordem das fichas e as cargas delas não mudam.
        </p>
      </div>
    </Sheet>
  )
}

function PastExerciseCard({ ex, isometric, onChange, onRemove }: { ex: PastExercise; isometric: boolean; onChange: (p: Partial<PastExercise>) => void; onRemove: () => void }) {
  const editSet = (si: number, patch: Partial<PastSet>) => {
    const sets = ex.sets.map((s, k) => (k === si ? { ...s, ...patch } : s))
    // como no treino: a carga da 1ª série valendo preenche as seguintes que estavam em branco ou iguais
    const first = ex.sets.findIndex((s) => !s.warmup)
    if ('load' in patch && si === first) {
      const old = ex.sets[si].load
      for (let k = si + 1; k < sets.length; k++) if (!sets[k].warmup && (sets[k].load == null || sets[k].load === old)) sets[k] = { ...sets[k], load: patch.load ?? null }
    }
    onChange({ sets })
  }
  const small = 'min-h-11 rounded-control bg-surface-2 px-3 text-footnote font-semibold text-soft active:bg-surface-3 disabled:opacity-30'
  return (
    <Card className="space-y-3">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 pt-2 font-display text-lg font-extrabold leading-tight">{ex.lib.name}</h3>
        <button aria-label={`Tirar ${ex.lib.name}`} onClick={onRemove} className="grid h-11 w-11 shrink-0 place-items-center rounded-control text-danger-fg active:bg-fg/5"><IconTrash size={20} /></button>
      </div>
      <div className="space-y-2">
        {!isometric && (
          <div className="flex gap-2 text-caption font-semibold uppercase tracking-wide text-subtle" aria-hidden>
            <span className="w-12">Série</span><span className="w-20 text-center">kg</span><span className="w-20 text-center">Reps</span>
          </div>
        )}
        {ex.sets.map((s, si) => {
          const n = ex.sets.slice(0, si + 1).filter((x) => !x.warmup).length
          const name = s.warmup ? 'aquecimento' : `série ${n}`
          return (
            <div key={si} className="flex items-center gap-2">
              <span className={`w-12 shrink-0 text-footnote font-bold ${s.warmup ? 'text-info-fg' : 'text-muted'}`}><span aria-hidden>{s.warmup ? 'Aquec.' : n}</span></span>
              {isometric ? (
                <CheckButton done={!!s.done} label={`Feita, ${name}`} onClick={() => editSet(si, { done: !s.done })} />
              ) : (
                <>
                  <NumField label={`Carga, ${name}`} value={s.load} onChange={(load) => editSet(si, { load })} placeholder="kg" className="w-20" />
                  <NumField label={`Reps, ${name}`} value={s.reps} decimal={false} onChange={(reps) => editSet(si, { reps })} placeholder="reps" className="w-20" />
                </>
              )}
            </div>
          )
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <button className={small} disabled={ex.sets.length >= MAX_SETS} onClick={() => onChange({ sets: [...ex.sets, { load: ex.sets.at(-1)?.warmup ? null : (ex.sets.at(-1)?.load ?? null), reps: null }] })}>+ Série</button>
        <button className={small} disabled={ex.sets.length <= 1} onClick={() => onChange({ sets: ex.sets.slice(0, -1) })}>− Série</button>
        {!isometric && (
          <button
            aria-pressed={!!ex.sets[0]?.warmup}
            className={small}
            onClick={() => onChange({ sets: ex.sets[0]?.warmup ? ex.sets.slice(1) : [{ load: null, reps: null, warmup: true }, ...ex.sets] })}
          >
            {ex.sets[0]?.warmup ? 'Tirar aquecimento' : '+ Aquecimento'}
          </button>
        )}
      </div>
      {!isometric && <p className="text-footnote text-muted">Sobrou quantas reps na última série? (opcional)</p>}
      {!isometric && <Segmented options={RIR} value={ex.rir} onChange={(v) => onChange({ rir: ex.rir === v ? null : v })} label={`${ex.lib.name}, RIR da última série (opcional)`} />}
    </Card>
  )
}
