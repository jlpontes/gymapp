import { useState } from 'react'
import type { BlockLog, ExerciseLog, SetLog } from '../types'
import { useStore } from '../store'
import { Badge, CheckButton, NumField, Segmented } from './ui'
import { kg, num, prescription, TYPE_LABEL } from '../lib/format'
import { isLogComplete, metGoal, setReps } from '../lib/progress'
import { afterClusterBlock, afterMyo, afterSet, blockRest } from '../lib/flow'
import { unlockAudio } from '../lib/device'

interface Props {
  block: BlockLog
  log: ExerciseLog
  bi: number
  ei: number
  prev: ExerciseLog | null
  tag?: string
}

const RIR_OPTIONS = [
  { value: 0, label: 'RIR 0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3+' },
]

function prevLabel(prev: ExerciseLog | null, i: number): string {
  const s = prev?.sets[i]
  if (!prev || !s?.done) return ''
  if (prev.def.type === 'isometric') return `${prev.def.duration}s`
  return `${s.load != null ? num(s.load) : '–'}×${setReps(s, prev.def)}`
}

export function ExerciseCard({ block, log, bi, ei, prev, tag }: Props) {
  const { update, startTimer } = useStore()
  const [showNote, setShowNote] = useState(false)
  const { def } = log

  const edit = (fn: (l: ExerciseLog) => void) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) fn(l)
    })
  const editSet = (si: number, patch: Partial<SetLog>) => edit((l) => Object.assign(l.sets[si], patch))

  const goal = metGoal(log)
  const complete = isLogComplete(log)

  const toggleTraditional = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return editSet(si, { done: false })
    const reps = s.reps ?? prev?.sets[si]?.reps ?? def.repMax
    editSet(si, { done: true, reps })
    const t = afterSet(block, ei)
    if (t) startTimer(t.seconds, t.label, t.kind)
  }

  const tapMiniBlock = (si: number, mi: number) => {
    unlockAudio()
    const blocks = [...(log.sets[si].blocks ?? [])]
    if (blocks[mi]) {
      // desmarca este e os seguintes
      for (let k = mi; k < blocks.length; k++) blocks[k] = false
      return editSet(si, { blocks, done: false })
    }
    // marca até este
    for (let k = 0; k <= mi; k++) blocks[k] = true
    const done = blocks.every(Boolean)
    editSet(si, { blocks, done })
    const t = afterClusterBlock(block, log, mi)
    startTimer(t.seconds, t.label, t.kind)
  }

  const toggleMyo = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return edit((l) => { l.sets[si].done = false; l.myoEnded = false })
    const target = si === 0 ? def.repMax : def.miniReps
    edit((l) => {
      l.sets[si].done = true
      l.sets[si].reps = s.reps ?? target
      l.sets[si].load = l.sets[0].load
    })
    const t = afterMyo(block, log, si)
    startTimer(t.seconds, t.label, t.kind)
  }

  const endMyo = () => {
    edit((l) => { l.myoEnded = true })
    const t = blockRest(block)
    startTimer(t.seconds, t.label, t.kind)
  }

  const startIso = (si: number) => {
    unlockAudio()
    startTimer(def.duration, `${def.name} · série ${si + 1}`, 'work', { b: bi, e: ei, s: si })
  }

  const saveNote = (note: string) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) l.def.note = note
      for (const w of d.workouts) for (const b of w.blocks) for (const ex of b.exercises) if (ex.id === def.id) ex.note = note
    })

  return (
    <div className={`space-y-3 ${complete ? 'opacity-80' : ''}`}>
      <header>
        <div className="flex items-start gap-2">
          {tag && <span className="mt-0.5 rounded-md bg-amber-400 px-1.5 text-sm font-black text-black">{tag}</span>}
          <h3 className="flex-1 text-lg font-bold leading-tight">{def.name}</h3>
          <button
            onClick={() => setShowNote((v) => !v)}
            className={`h-8 rounded-lg px-2 text-sm ${def.note ? 'text-amber-300' : 'text-neutral-500'}`}
            aria-label="Nota do exercício"
          >
            📝
          </button>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-neutral-400">
          <span>{TYPE_LABEL[def.type]} · {prescription(def)}</span>
          {log.bumped && <Badge>▲ Subir carga +{num(def.increment)} kg</Badge>}
          {goal && <Badge>✓ Meta batida</Badge>}
        </div>
        {def.note && !showNote && <p className="mt-1 text-sm text-amber-200/80">“{def.note}”</p>}
        {showNote && (
          <input
            autoFocus
            defaultValue={def.note}
            placeholder="ex: altura do banco 3"
            onBlur={(e) => { saveNote(e.target.value.trim()); setShowNote(false) }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            className="mt-2 h-11 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none focus:ring-2 focus:ring-amber-400"
          />
        )}
      </header>

      {def.type === 'traditional' && (
        <div className="space-y-2">
          <RowHead cols={['Série', 'kg', 'Reps', 'Anterior', '']} />
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-center gap-2">
              <span className="w-8 text-center font-bold text-neutral-400">{si + 1}</span>
              <NumField label="Carga" value={s.load} onChange={(v) => editSet(si, { load: v })} placeholder="kg" className="w-20" />
              <NumField label="Reps" value={s.reps} decimal={false} onChange={(v) => editSet(si, { reps: v })} placeholder={`${def.repMin}-${def.repMax}`} className="w-16" />
              <span className="flex-1 truncate text-center text-sm text-neutral-500">{prevLabel(prev, si)}</span>
              <CheckButton done={s.done} onClick={() => toggleTraditional(si)} />
            </div>
          ))}
        </div>
      )}

      {def.type === 'cluster' && (
        <div className="space-y-2">
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-center gap-2">
              <span className="w-8 text-center font-bold text-neutral-400">{si + 1}</span>
              <NumField label="Carga" value={s.load} onChange={(v) => editSet(si, { load: v })} placeholder="kg" className="w-20" />
              <div className="flex flex-1 gap-1.5">
                {def.miniBlocks.map((reps, mi) => {
                  const done = s.blocks?.[mi]
                  return (
                    <button
                      key={mi}
                      onClick={() => tapMiniBlock(si, mi)}
                      className={`h-12 flex-1 rounded-xl text-lg font-black ${done ? 'bg-emerald-500 text-black' : 'bg-neutral-800 text-neutral-400 active:bg-neutral-700'}`}
                    >
                      {reps}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {prev && (
            <p className="pl-10 text-sm text-neutral-500">
              Anterior: {prev.sets.map((_, i) => prevLabel(prev, i)).filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
      )}

      {def.type === 'myo' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="w-8 text-center text-xs font-bold text-neutral-400">Ativ.</span>
            <NumField label="Carga" value={log.sets[0].load} onChange={(v) => edit((l) => l.sets.forEach((x) => (x.load = v)))} placeholder="kg" className="w-20" />
            <NumField label="Reps" value={log.sets[0].reps} decimal={false} onChange={(v) => editSet(0, { reps: v })} placeholder={`${def.repMin}-${def.repMax}`} className="w-16" />
            <span className="flex-1 truncate text-center text-sm text-neutral-500">{prevLabel(prev, 0)}</span>
            <CheckButton done={log.sets[0].done} onClick={() => toggleMyo(0)} />
          </div>
          <div className="flex gap-1.5 pl-10">
            {log.sets.slice(1).map((s, k) => {
              const si = k + 1
              const disabled = log.myoEnded && !s.done
              return (
                <div key={si} className="flex flex-1 flex-col gap-1">
                  <NumField label={`Mini ${si} reps`} value={s.reps} decimal={false} onChange={(v) => editSet(si, { reps: v })} placeholder={String(def.miniReps)} className="!h-10 w-full text-base" />
                  <button
                    disabled={disabled}
                    onClick={() => toggleMyo(si)}
                    className={`h-10 rounded-xl text-lg font-black ${s.done ? 'bg-emerald-500 text-black' : 'bg-neutral-800 text-neutral-500'} disabled:opacity-30`}
                  >
                    ✓
                  </button>
                </div>
              )
            })}
          </div>
          {log.sets[0].done && !log.myoEnded && !complete && (
            <button onClick={endMyo} className="ml-10 h-10 rounded-xl bg-neutral-800 px-3 text-sm font-semibold text-amber-300">
              Encerrar Myo-Reps
            </button>
          )}
          {log.myoEnded && !complete && <p className="pl-10 text-sm text-neutral-500">Myo-Reps encerrado.</p>}
        </div>
      )}

      {def.type === 'isometric' && (
        <div className="space-y-2">
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-center gap-2">
              <span className="w-8 text-center font-bold text-neutral-400">{si + 1}</span>
              <button
                onClick={() => startIso(si)}
                disabled={s.done}
                className="h-12 flex-1 rounded-xl bg-sky-500/20 font-bold text-sky-300 ring-1 ring-sky-400/40 disabled:opacity-30"
              >
                ▶ Iniciar {def.duration}s
              </button>
              <CheckButton
                done={s.done}
                onClick={() => {
                  editSet(si, { done: !s.done })
                  if (!s.done) {
                    const t = afterSet(block, ei)
                    if (t) startTimer(t.seconds, t.label, t.kind)
                  }
                }}
              />
            </div>
          ))}
        </div>
      )}

      {def.type !== 'isometric' && (
        <div>
          <div className="mb-1 text-xs text-neutral-500">
            RIR da série mais pesada{prev?.rir != null ? ` · anterior ${prev.rir === 3 ? '3+' : prev.rir}` : ''}
          </div>
          <Segmented options={RIR_OPTIONS} value={log.rir} onChange={(v) => edit((l) => (l.rir = l.rir === v ? null : v))} />
        </div>
      )}
      {!prev && def.type !== 'isometric' && <p className="text-xs text-neutral-600">Primeira vez: sem referência anterior.</p>}
      {log.bumped && log.sets[0]?.load != null && (
        <p className="text-xs text-emerald-400/80">Carga já preenchida com +{kg(def.increment)} em relação ao último treino.</p>
      )}
    </div>
  )
}

function RowHead({ cols }: { cols: string[] }) {
  const w = ['w-8', 'w-20', 'w-16', 'flex-1', 'w-12']
  return (
    <div className="flex gap-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
      {cols.map((c, i) => (
        <span key={i} className={`${w[i]} text-center`}>{c}</span>
      ))}
    </div>
  )
}
