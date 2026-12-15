import { useState } from 'react'
import type { BlockLog, ExerciseLog, SetLog } from '../types'
import { useStore } from '../store'
import { Badge, CheckButton, NumField, Segmented } from './ui'
import { IconNote, IconPlay } from './icons'
import { num, prescription, TYPE_LABEL } from '../lib/format'
import { isLogComplete, metGoal, predictedReps, setReps } from '../lib/progress'
import { afterClusterBlock, afterMyo, afterSet, blockRest } from '../lib/flow'
import { unlockAudio } from '../lib/device'

const RIR_OPTIONS = [
  { value: 0, label: 'RIR 0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3+' },
]

export const repsFieldId = (bi: number, ei: number, si: number) => `reps-${bi}-${ei}-${si}`

export function prevText(prev: ExerciseLog | null, i: number): string {
  const s = prev?.sets[i]
  if (!prev || !s?.done) return ''
  if (prev.def.type === 'isometric') return `${prev.def.duration}s`
  return `${s.load != null ? num(s.load) : '–'}×${setReps(s, prev.def)}`
}

/** Todas as ações de registro de um exercício do treino ativo. */
export function useExerciseActions(bi: number, ei: number, block: BlockLog, log: ExerciseLog, prev: ExerciseLog | null) {
  const { update, startTimer } = useStore()
  const { def } = log

  const edit = (fn: (l: ExerciseLog) => void) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) fn(l)
    })
  const editSet = (si: number, patch: Partial<SetLog>) => edit((l) => Object.assign(l.sets[si], patch))

  /** Peso da série 1 vira sugestão para as séries seguintes ainda não feitas. */
  const editLoad = (si: number, v: number | null) =>
    edit((l) => {
      const old = l.sets[si].load
      l.sets[si].load = v
      if (si !== 0) return
      for (const other of l.sets.slice(1)) {
        if (!other.done && (other.load == null || other.load === old)) other.load = v
      }
    })

  /** Sem reps digitadas e sem previsão: abre o campo em vez de inventar um número. */
  const needReps = (si: number) => {
    const el = document.getElementById(repsFieldId(bi, ei, si)) as HTMLInputElement | null
    el?.focus()
    el?.classList.add('ring-amber-400!', 'ring-2!')
    setTimeout(() => el?.classList.remove('ring-amber-400!', 'ring-2!'), 1200)
  }

  const toggleTraditional = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return editSet(si, { done: false })
    const reps = s.reps ?? predictedReps(prev, si)
    if (reps == null) return needReps(si)
    editSet(si, { done: true, reps })
    const t = afterSet(block, ei)
    if (t) startTimer(t.seconds, t.label, t.kind)
  }

  const tapMiniBlock = (si: number, mi: number) => {
    unlockAudio()
    const blocks = [...(log.sets[si].blocks ?? [])]
    if (blocks[mi]) {
      for (let k = mi; k < blocks.length; k++) blocks[k] = false
      return editSet(si, { blocks, done: false })
    }
    for (let k = 0; k <= mi; k++) blocks[k] = true
    editSet(si, { blocks, done: blocks.every(Boolean) })
    const t = afterClusterBlock(block, log, mi)
    startTimer(t.seconds, t.label, t.kind)
  }

  const toggleMyo = (si: number) => {
    unlockAudio()
    const s = log.sets[si]
    if (s.done) return edit((l) => { l.sets[si].done = false; l.myoEnded = false })
    // Ativação: reps reais ou as da última vez. Mini-séries: a meta (4) está visível no campo.
    const reps = s.reps ?? (si === 0 ? predictedReps(prev, 0) : def.miniReps)
    if (reps == null) return needReps(si)
    edit((l) => {
      l.sets[si].done = true
      l.sets[si].reps = reps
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

  const toggleIso = (si: number) => {
    const s = log.sets[si]
    editSet(si, { done: !s.done })
    if (!s.done) {
      const t = afterSet(block, ei)
      if (t) startTimer(t.seconds, t.label, t.kind)
    }
  }

  const saveNote = (note: string) =>
    update((d) => {
      const l = d.active?.blocks[bi]?.exercises[ei]
      if (l) l.def.note = note
      for (const w of d.workouts) for (const b of w.blocks) for (const ex of b.exercises) if (ex.id === def.id) ex.note = note
    })

  const setRir = (v: number) => edit((l) => { l.rir = l.rir === v ? null : v })

  /** Aplica a carga sugerida nas séries ainda não feitas. */
  const applySuggestion = () =>
    edit((l) => {
      if (l.suggestUp == null) return
      for (const s of l.sets) if (!s.done) s.load = l.suggestUp
      l.suggestApplied = true
    })

  return { edit, editSet, editLoad, toggleTraditional, tapMiniBlock, toggleMyo, endMyo, startIso, toggleIso, saveNote, setRir, applySuggestion }
}

type Actions = ReturnType<typeof useExerciseActions>

/** Cabeçalho do exercício: nome, prescrição, selos e nota. */
export function ExerciseHeader({ log, tag, actions, showType = true }: { log: ExerciseLog; tag?: string; actions: Actions; showType?: boolean }) {
  const [editing, setEditing] = useState(false)
  const { def } = log
  return (
    <header>
      <div className="flex items-start gap-2">
        {tag && <span className="mt-0.5 rounded-md bg-amber-400 px-1.5 text-sm font-black text-black">{tag}</span>}
        <h3 className={`flex-1 font-bold leading-tight ${showType ? 'text-lg' : 'text-base'}`}>
          {def.name}
          {!showType && <span className="ml-2 text-sm font-medium text-neutral-400">{prescription(def)}</span>}
        </h3>
        <button
          onClick={() => setEditing((v) => !v)}
          className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${def.note ? 'text-amber-300' : 'text-neutral-500'}`}
          aria-label="Nota do exercício"
        >
          <IconNote size={18} />
        </button>
      </div>
      {(showType || log.suggestUp != null || metGoal(log)) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-neutral-400">
          {showType && <span>{TYPE_LABEL[def.type]} · {prescription(def)}</span>}
          {log.suggestUp != null && !log.suggestApplied && (
            <button
              onClick={actions.applySuggestion}
              className="rounded-full bg-emerald-500 px-3 py-1 text-xs font-bold text-black active:bg-emerald-400"
            >
              ▲ Subir para {num(log.suggestUp)} kg?
            </button>
          )}
          {log.suggestApplied && <Badge>▲ Carga +{num(def.increment)} kg</Badge>}
          {metGoal(log) && <Badge>✓ Meta batida</Badge>}
        </div>
      )}
      {def.note && !editing && <p className="mt-1 text-sm text-amber-200/80">“{def.note}”</p>}
      {editing && (
        <input
          autoFocus
          defaultValue={def.note}
          placeholder="ex: altura do banco 3"
          onBlur={(e) => { actions.saveNote(e.target.value.trim()); setEditing(false) }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="mt-2 h-11 w-full rounded-xl bg-black px-3 text-base ring-1 ring-white/20 outline-none focus:ring-2 focus:ring-amber-400"
        />
      )}
    </header>
  )
}

/** RIR: só aparece depois da última série (ou se já foi marcado). */
export function RirPicker({ log, prev, actions, tag }: { log: ExerciseLog; prev: ExerciseLog | null; actions: Actions; tag?: string }) {
  if (log.def.type === 'isometric') return null
  const lastDone = log.def.type === 'myo' ? isLogComplete(log) : !!log.sets[log.sets.length - 1]?.done
  if (!lastDone && log.rir == null) return null
  return (
    <div className="flex items-center gap-2">
      <span className="w-14 shrink-0 text-xs leading-tight text-neutral-500">
        {tag ? `${tag} ` : ''}RIR{prev?.rir != null ? <><br />ant {prev.rir === 3 ? '3+' : prev.rir}</> : null}
      </span>
      <div className="flex-1">
        <Segmented compact options={RIR_OPTIONS} value={log.rir} onChange={actions.setRir} />
      </div>
    </div>
  )
}

/** Campo de carga com a referência anterior discreta embaixo. */
export function LoadField({ value, onChange, hint }: { value: number | null; onChange: (v: number | null) => void; hint: string }) {
  return (
    <div className="w-20 shrink-0">
      <NumField label="Carga" value={value} onChange={onChange} placeholder="kg" className="w-20" />
      {hint && <div className="mt-0.5 text-center text-[11px] leading-none text-neutral-500">ant {hint}</div>}
    </div>
  )
}

export function TradRow({
  label, set, def, hint, onLoad, onReps, onToggle, repsId, predicted,
}: {
  repsId?: string
  predicted?: number | null
  label: string
  set: SetLog
  def: ExerciseLog['def']
  hint: string
  onLoad: (v: number | null) => void
  onReps: (v: number | null) => void
  onToggle: () => void
}) {
  return (
    <div className="flex items-start gap-2">
      <span className="flex h-12 w-8 shrink-0 items-center justify-center text-sm font-bold text-neutral-400">{label}</span>
      <LoadField value={set.load} onChange={onLoad} hint={hint} />
      <NumField
        id={repsId}
        label="Reps"
        value={set.reps}
        decimal={false}
        onChange={onReps}
        placeholder={predicted != null ? String(predicted) : `${def.repMin}-${def.repMax}`}
        className="w-16"
      />
      <div className="flex-1" />
      <CheckButton done={set.done} onClick={onToggle} />
    </div>
  )
}

function ColHeads({ cols }: { cols: [string, string, string] }) {
  return (
    <div className="flex gap-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
      <span className="w-8 text-center">{cols[0]}</span>
      <span className="w-20 text-center">{cols[1]}</span>
      <span className="w-16 text-center">{cols[2]}</span>
    </div>
  )
}

interface Props {
  block: BlockLog
  log: ExerciseLog
  bi: number
  ei: number
  prev: ExerciseLog | null
}

/** Exercício isolado (Tradicional, Cluster, Myo-Reps ou Isometria). */
export function ExerciseCard({ block, log, bi, ei, prev }: Props) {
  const a = useExerciseActions(bi, ei, block, log, prev)
  const { def } = log
  const complete = isLogComplete(log)

  return (
    <div className="space-y-3">
      <ExerciseHeader log={log} actions={a} />

      {def.type === 'traditional' && (
        <div className="space-y-2">
          <ColHeads cols={['Série', 'kg', 'Reps']} />
          {log.sets.map((s, si) => (
            <TradRow
              key={si}
              label={String(si + 1)}
              set={s}
              def={def}
              hint={prevText(prev, si)}
              repsId={repsFieldId(bi, ei, si)}
              predicted={predictedReps(prev, si)}
              onLoad={(v) => a.editLoad(si, v)}
              onReps={(v) => a.editSet(si, { reps: v })}
              onToggle={() => a.toggleTraditional(si)}
            />
          ))}
        </div>
      )}

      {def.type === 'cluster' && (
        <div className="space-y-2">
          <div className="flex gap-2 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
            <span className="w-8 text-center">Série</span>
            <span className="w-20 text-center">kg</span>
            <span className="flex-1 text-center">Blocos · toque ao concluir</span>
          </div>
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-start gap-2">
              <span className="flex h-12 w-8 shrink-0 items-center justify-center font-bold text-neutral-400">{si + 1}</span>
              <LoadField value={s.load} onChange={(v) => a.editLoad(si, v)} hint={prevText(prev, si)} />
              <div className="flex flex-1 gap-1.5">
                {def.miniBlocks.map((reps, mi) => {
                  const done = s.blocks?.[mi]
                  return (
                    <button
                      key={mi}
                      onClick={() => a.tapMiniBlock(si, mi)}
                      aria-label={`Bloco ${mi + 1} da série ${si + 1}`}
                      className={`h-12 flex-1 rounded-full text-lg font-black transition-colors ${
                        done
                          ? 'border-2 border-emerald-500 bg-emerald-500 text-black'
                          : 'border-2 border-dashed border-emerald-500/50 bg-transparent text-emerald-300 active:bg-emerald-500/20'
                      }`}
                    >
                      {done ? `✓ ${reps}` : reps}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {def.type === 'myo' && (
        <div className="space-y-2">
          <ColHeads cols={['', 'kg', 'Reps']} />
          <TradRow
            label="Ativ."
            set={log.sets[0]}
            def={def}
            hint={prevText(prev, 0)}
            repsId={repsFieldId(bi, ei, 0)}
            predicted={predictedReps(prev, 0)}
            onLoad={(v) => a.edit((l) => l.sets.forEach((x) => (x.load = v)))}
            onReps={(v) => a.editSet(0, { reps: v })}
            onToggle={() => a.toggleMyo(0)}
          />
          <div className="flex gap-1.5 pl-10">
            {log.sets.slice(1).map((s, k) => {
              const si = k + 1
              const disabled = log.myoEnded && !s.done
              return (
                <div key={si} className="flex flex-1 flex-col gap-1">
                  <NumField label={`Mini ${si} reps`} value={s.reps} decimal={false} onChange={(v) => a.editSet(si, { reps: v })} placeholder={String(def.miniReps)} className="!h-10 w-full text-base" />
                  <button
                    disabled={disabled}
                    aria-label={`Concluir mini-série ${si}`}
                    onClick={() => a.toggleMyo(si)}
                    className={`h-10 rounded-xl text-lg font-black ${s.done ? 'bg-emerald-500 text-black' : 'bg-neutral-800 text-neutral-500'} disabled:opacity-30`}
                  >
                    ✓
                  </button>
                </div>
              )
            })}
          </div>
          {log.sets[0].done && !log.myoEnded && !complete && (
            <button onClick={a.endMyo} className="ml-10 h-10 rounded-xl border border-amber-400/40 px-3 text-sm font-semibold text-amber-300">
              Encerrar Myo-Reps
            </button>
          )}
          {log.myoEnded && !log.sets.every((s) => s.done) && <p className="pl-10 text-sm text-neutral-500">Myo-Reps encerrado.</p>}
        </div>
      )}

      {def.type === 'isometric' && (
        <div className="space-y-2">
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-center gap-2">
              <span className="w-8 text-center font-bold text-neutral-400">{si + 1}</span>
              <button
                onClick={() => a.startIso(si)}
                disabled={s.done}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-sky-500/15 font-bold text-sky-300 ring-1 ring-sky-400/40 disabled:opacity-30"
              >
                <IconPlay size={16} /> Iniciar {def.duration}s
              </button>
              <CheckButton done={s.done} onClick={() => a.toggleIso(si)} />
            </div>
          ))}
        </div>
      )}

      <RirPicker log={log} prev={prev} actions={a} />
    </div>
  )
}
