import type { ExerciseLog, SetLog } from '../types'
import { useStore } from '../store'
import { CheckButton, NumField, Segmented } from './ui'

const RIR = [
  { value: 0, label: 'RIR 0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3+' },
]

/** Corrige um treino já salvo: carga, reps, miniblocos, séries feitas e RIR. */
export function SessionEditor({ sessionId }: { sessionId: string }) {
  const { state, update } = useStore()
  const session = state.sessions.find((s) => s.id === sessionId)
  if (!session) return null

  const edit = (bi: number, ei: number, fn: (l: ExerciseLog) => void) =>
    update((d) => {
      const l = d.sessions.find((s) => s.id === sessionId)?.blocks[bi]?.exercises[ei]
      if (l) fn(l)
    })
  const editSet = (bi: number, ei: number, si: number, patch: Partial<SetLog>) =>
    edit(bi, ei, (l) => Object.assign(l.sets[si], patch))

  return (
    <div className="space-y-4">
      {session.blocks.map((b, bi) =>
        b.exercises.map((e, ei) => (
          <div key={`${bi}-${ei}`} className="space-y-2 rounded-control bg-surface p-3">
            <p className="font-semibold">{e.def.name}</p>
            {e.sets.map((s, si) => (
              <div key={si} className="flex items-center gap-2">
                <span className="w-10 shrink-0 text-caption font-bold text-muted">
                  {e.def.type === 'myo' ? (si === 0 ? 'Ativ.' : `M${si}`) : `S${si + 1}`}
                </span>
                {e.def.type !== 'isometric' && (
                  <NumField label="Carga" value={s.load} onChange={(v) => editSet(bi, ei, si, { load: v })} placeholder="kg" className="w-20" />
                )}
                {(e.def.type === 'traditional' || e.def.type === 'myo') && (
                  <NumField label="Reps" value={s.reps} decimal={false} onChange={(v) => editSet(bi, ei, si, { reps: v })} placeholder="reps" className="w-16" />
                )}
                {e.def.type === 'cluster' && (
                  <div className="flex flex-1 gap-1">
                    {e.def.miniBlocks.map((r, mi) => (
                      <button
                        key={mi}
                        aria-pressed={!!s.blocks?.[mi]}
                        onClick={() =>
                          edit(bi, ei, (l) => {
                            const blocks = l.sets[si].blocks ?? l.def.miniBlocks.map(() => false)
                            blocks[mi] = !blocks[mi]
                            l.sets[si].blocks = blocks
                            l.sets[si].done = blocks.every(Boolean)
                          })
                        }
                        className={`h-11 flex-1 rounded-full text-footnote font-bold ${s.blocks?.[mi] ? 'bg-accent text-on-accent' : 'border border-dashed border-accent/50 text-accent-fg'}`}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                )}
                <div className="flex-1" />
                {e.def.type !== 'cluster' && (
                  <CheckButton done={s.done} onClick={() => editSet(bi, ei, si, { done: !s.done })} />
                )}
              </div>
            ))}
            {e.def.type !== 'isometric' && (
              <Segmented compact options={RIR} value={e.rir} onChange={(v) => edit(bi, ei, (l) => { l.rir = l.rir === v ? null : v })} />
            )}
          </div>
        )),
      )}
    </div>
  )
}
