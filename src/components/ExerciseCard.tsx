import { useRef, useState } from 'react'
import type { BlockLog, ExerciseLog, SetLog } from '../types'
import { LibraryPicker } from './LibraryPicker'
import { SuggestionChip } from './SuggestionChip'
import { FirstSetHint } from './FirstSetHint'
import { Badge, CheckButton, NumField, Segmented, Sheet } from './ui'
import { IconMinus, IconNote, IconPlay, IconPlus, IconSwap } from './icons'
import { num, prescription, TYPE_LABEL } from '../lib/format'
import { metGoal, predictedReps } from '../lib/progress'
import { rirCanFinish, rirVisible } from '../lib/flow'
import { PRESS, prevText, repsFieldId, useExerciseActions, type ExerciseActions } from './exerciseActions'
import { MyoFlow } from './MyoFlow'

const RIR_OPTIONS = [
  { value: 0, label: 'RIR 0' },
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3+' },
]

type Actions = ExerciseActions

/** Cabeçalho do exercício: nome, prescrição, selos e nota. */
export function ExerciseHeader({ log, tag, actions, showType = true, chips = true }: { log: ExerciseLog; tag?: string; actions: Actions; showType?: boolean; chips?: boolean }) {
  const [editing, setEditing] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const started = log.sets.some((s) => s.done)
  const { def } = log
  return (
    <header>
      <div className="flex items-start gap-2">
        {tag && <span className="mt-0.5 rounded-md bg-amber-400 px-1.5 text-sm font-black text-black">{tag}</span>}
        <h3 className={`flex-1 font-bold leading-tight ${showType ? 'text-lg' : 'text-base'}`}>
          {def.name}
          {!showType && <span className="ml-2 whitespace-nowrap text-sm font-medium text-neutral-400">{prescription(def)}</span>}
        </h3>
        {!started && (
          <button onClick={() => setSwapping(true)} className="-my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-neutral-500" aria-label="Trocar exercício">
            <IconSwap size={18} />
          </button>
        )}
        <button
          onClick={() => setEditing((v) => !v)}
          className={`-my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg ${def.note ? 'text-amber-300' : 'text-neutral-500'}`}
          aria-label="Nota do exercício"
        >
          <IconNote size={18} />
        </button>
      </div>
      {(showType || (chips && (log.suggestion != null || log.suggestUp != null || metGoal(log)))) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-neutral-400">
          {showType && <span>{TYPE_LABEL[def.type]} · {prescription(def)}</span>}
          {chips && <SuggestionChip log={log} onApply={actions.applySuggestion} />}
          {chips && metGoal(log) && <Badge>✓ Meta batida</Badge>}
        </div>
      )}
      {log.substitutedFrom && <p className="mt-1 text-xs text-neutral-500">No lugar de {log.substitutedFrom.name} (só hoje)</p>}
      {def.note && !editing && <p className="mt-1 text-sm text-amber-200/80">“{def.note}”</p>}
      {swapping && (
        <LibraryPicker
          title="Trocar só neste treino"
          excludeId={log.exerciseId}
          onClose={() => setSwapping(false)}
          onPick={(e) => { actions.swap(e); setSwapping(false) }}
        />
      )}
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

/**
 * RIR da última série. Aparece quando só falta o último toque do exercício: tocar no RIR
 * conclui a série e anota o RIR de uma vez (um toque a menos). Depois continua editável.
 */
export function RirPicker({ log, prev, actions, tag }: { log: ExerciseLog; prev: ExerciseLog | null; actions: Actions; tag?: string }) {
  if (!rirVisible(log)) return null
  const pending = rirCanFinish(log)
  return (
    <div className={`space-y-1.5 rounded-xl ${pending ? 'bg-amber-400/[0.06] p-2 ring-1 ring-amber-400/40' : ''}`}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-semibold text-neutral-200">
          {tag ? `${tag} · ` : ''}{pending ? 'Última série: ao terminar, toque no RIR' : 'RIR da última série'}
        </span>
        {prev?.rir != null && <span className="shrink-0 text-xs text-neutral-400">antes: {prev.rir === 3 ? '3+' : prev.rir}</span>}
      </div>
      <Segmented options={RIR_OPTIONS} value={log.rir} onChange={actions.pickRir} />
      {pending && <p className="text-xs text-neutral-400">RIR = quantas reps ainda sobravam. O toque conclui a série.</p>}
    </div>
  )
}

/** Campo de carga com a referência anterior discreta embaixo. */
export function LoadField({ value, onChange, hint, step }: { value: number | null; onChange: (v: number | null) => void; hint: string; step?: number }) {
  const bump = (d: number) => onChange(Math.max(0, Math.round(((value ?? 0) + d) * 100) / 100))
  const stepBtn = 'grid h-12 w-11 shrink-0 place-items-center rounded-lg bg-neutral-800/70 text-neutral-300 active:bg-neutral-700'
  return (
    <div className="flex shrink-0 items-start gap-1">
      {step ? <button className={stepBtn} aria-label={`Menos ${num(step)} kg`} onClick={() => bump(-step)}><IconMinus size={16} /></button> : null}
      <div className="w-[72px]">
        <NumField label="Carga" value={value} onChange={onChange} placeholder="kg" className="w-[72px]" />
        {hint && <div className="mt-0.5 text-center text-xs leading-none text-neutral-500">ant {hint}</div>}
      </div>
      {step ? <button className={stepBtn} aria-label={`Mais ${num(step)} kg`} onClick={() => bump(step)}><IconPlus size={16} /></button> : null}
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
      <LoadField value={set.load} onChange={onLoad} hint={hint} step={def.increment || undefined} />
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

function ColHeads({ cols, wide }: { cols: [string, string, string]; wide: boolean }) {
  return (
    <div className="flex gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
      <span className="w-8 text-center">{cols[0]}</span>
      <span className={`${wide ? 'w-[172px]' : 'w-[72px]'} text-center`}>{cols[1]}</span>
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
  const [partial, setPartial] = useState<{ si: number; mi: number } | null>(null)
  const press = useLongPress()
  const lastBlock = def.type === 'cluster' ? lastMarkedBlock(log) : null

  return (
    <div className="space-y-3">
      <ExerciseHeader log={log} actions={a} />
      <FirstSetHint log={log} onApply={(load) => a.edit((l) => { for (const s of l.sets) if (!s.done) s.load = load })} />

      {def.type === 'traditional' && (
        <div className="space-y-2">
          <ColHeads cols={['Série', 'kg', 'Reps']} wide={def.increment > 0} />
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
          <div className="flex gap-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
            <span className="w-8 text-center">Série</span>
            <span className={`${def.increment > 0 ? 'w-[172px]' : 'w-[72px]'} text-center`}>kg</span>
            <span className="flex-1 text-center">Blocos (reps)</span>
          </div>
          {log.sets.map((s, si) => (
            <div key={si} className="flex items-start gap-2">
              <span className="flex h-12 w-8 shrink-0 items-center justify-center font-bold text-neutral-400">{si + 1}</span>
              <LoadField value={s.load} onChange={(v) => a.editLoad(si, v)} hint={prevText(prev, si)} step={def.increment || undefined} />
              <div className="flex flex-1 gap-1.5">
                {def.miniBlocks.map((reps, mi) => {
                  const done = s.blocks?.[mi]
                  const real = s.blockReps?.[mi]
                  const skipped = s.done && !done
                  return (
                    <button
                      key={mi}
                      {...press(() => a.tapMiniBlock(si, mi), () => setPartial({ si, mi }))}
                      aria-label={`Bloco ${mi + 1} da série ${si + 1}, ${skipped ? 'pulado' : `${real ?? reps} reps`}`}
                      aria-pressed={!!done}
                      className={`h-12 flex-1 select-none rounded-full text-lg font-black transition-[colors,transform] duration-100 active:scale-[0.94] [-webkit-touch-callout:none] ${
                        done
                          ? real != null ? 'border-2 border-amber-400 bg-amber-400 text-black' : 'border-2 border-emerald-500 bg-emerald-500 text-black'
                          : skipped
                            ? 'border-2 border-white/10 text-neutral-600'
                            : 'border-2 border-dashed border-emerald-500/50 bg-transparent text-emerald-300 active:bg-emerald-500/20'
                      }`}
                    >
                      {done ? `✓ ${real ?? reps}` : skipped ? '–' : reps}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          {lastBlock && (
            <div className="flex items-center justify-end gap-2 text-sm text-neutral-400">
              <span>Série {lastBlock.si + 1}, bloco {lastBlock.mi + 1}: saíram menos reps?</span>
              <button
                onClick={() => setPartial(lastBlock)}
                aria-label={`Corrigir bloco ${lastBlock.mi + 1} da série ${lastBlock.si + 1}`}
                className={`min-h-11 shrink-0 rounded-xl px-3 font-semibold text-amber-300 ring-1 ring-amber-400/40 ${PRESS}`}
              >
                Corrigir
              </button>
            </div>
          )}
        </div>
      )}

      {def.type === 'myo' && <MyoFlow log={log} prev={prev} bi={bi} ei={ei} actions={a} />}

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

      {partial && (
        <Sheet title={`Série ${partial.si + 1} · bloco ${partial.mi + 1}`} onClose={() => setPartial(null)}>
          <p className="mb-4 text-sm text-neutral-300">Quantas reps saíram neste minibloco? Menos que {def.miniBlocks[partial.mi]} encerra a série aqui. Atalho: segure o bloco.</p>
          <div className="grid grid-cols-4 gap-2">
            {Array.from({ length: (def.miniBlocks[partial.mi] ?? 0) + 1 }, (_, r) => (
              <button key={r} onClick={() => { a.partialMiniBlock(partial.si, partial.mi, r); setPartial(null) }} className="h-14 rounded-xl bg-neutral-800 text-xl font-black active:bg-neutral-700">
                {r}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}

/** Último minibloco marcado (o que se corrige se saíram menos reps). */
function lastMarkedBlock(log: ExerciseLog): { si: number; mi: number } | null {
  for (let si = log.sets.length - 1; si >= 0; si--) {
    const b = log.sets[si].blocks ?? []
    for (let mi = b.length - 1; mi >= 0; mi--) if (b[mi]) return { si, mi }
  }
  return null
}

/** Toque normal e toque longo (iOS não tem clique direito). */
function useLongPress() {
  const timer = useRef<number | undefined>(undefined)
  const fired = useRef(false)
  return (onTap: () => void, onLong: () => void) => ({
    onPointerDown: () => {
      fired.current = false
      timer.current = window.setTimeout(() => { fired.current = true; navigator.vibrate?.(20); onLong() }, 450)
    },
    onPointerUp: () => clearTimeout(timer.current),
    onPointerLeave: () => clearTimeout(timer.current),
    onPointerCancel: () => clearTimeout(timer.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => { if (!fired.current) onTap() },
  })
}
