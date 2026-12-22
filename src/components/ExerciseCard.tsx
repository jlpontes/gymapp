import { useRef, useState } from 'react'
import type { BlockLog, ExerciseLog, LibraryExercise, SetLog } from '../types'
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
import { LibraryEditor } from './LibraryPanel'
import { libraryEntry } from '../domain/muscles'
import { rirLabel, rirMeaning, rpeLabel } from '../domain/effort'
import { newId } from '../data/seed'
import { usePopWhenDone } from '../lib/motion'

/** Os 4 botões com o mesmo jeito de escrever; o VoiceOver ouve o significado e o RPE (ex.: "1, sobrava 1 rep, RPE 9"). */
const RIR_OPTIONS = [0, 1, 2, 3].map((v) => ({ value: v, label: rirLabel(v), hint: `${rirMeaning(v)}, RPE ${rpeLabel(v)}` }))

type Actions = ExerciseActions

/** Cabeçalho do exercício: nome, prescrição, selos e nota. */
export function ExerciseHeader({ log, tag, actions, showType = true, chips = true }: { log: ExerciseLog; tag?: string; actions: Actions; showType?: boolean; chips?: boolean }) {
  const [editing, setEditing] = useState(false)
  const [swapping, setSwapping] = useState(false)
  const [creating, setCreating] = useState<LibraryExercise | null>(null)
  const started = log.sets.some((s) => s.done)
  const { def } = log
  return (
    <header>
      <div className="flex items-start gap-2">
        {tag && <span className="mt-0.5 rounded-md bg-surface-3 px-1.5 text-footnote font-black text-fg">{tag}</span>}
        <h3 className={`flex-1 font-display font-extrabold leading-tight ${showType ? 'text-lg' : 'text-base'}`}>
          {def.name}
          {!showType && <span className="ml-2 whitespace-nowrap text-footnote font-medium text-muted">{prescription(def)}</span>}
        </h3>
        {!started && (
          <button onClick={() => setSwapping(true)} className="-my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg text-subtle" aria-label="Trocar exercício">
            <IconSwap size={18} />
          </button>
        )}
        <button
          onClick={() => setEditing((v) => !v)}
          className={`-my-1.5 grid h-11 w-11 shrink-0 place-items-center rounded-lg ${def.note ? 'text-fg' : 'text-subtle'}`}
          aria-label="Nota do exercício"
        >
          <IconNote size={18} />
        </button>
      </div>
      {(showType || (chips && (log.suggestion != null || log.suggestUp != null || metGoal(log)))) && (
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-footnote text-muted">
          {showType && <span>{TYPE_LABEL[def.type]} · {prescription(def)}</span>}
          {chips && <SuggestionChip log={log} onApply={actions.applySuggestion} />}
          {chips && metGoal(log) && <Badge>✓ Meta batida</Badge>}
        </div>
      )}
      {log.substitutedFrom && <p className="mt-1 text-caption text-subtle">No lugar de {log.substitutedFrom.name} (só hoje)</p>}
      {/* nota: linha neutra (o laranja é do descanso e da atenção) */}
      {def.note && !editing && (
        <p className="mt-2 flex items-start gap-2 rounded-control bg-surface-2 px-3 py-2 text-footnote text-soft">
          <IconNote size={14} className="mt-0.5 shrink-0 text-subtle" />
          <span className="min-w-0">{def.note}</span>
        </p>
      )}
      {swapping && (
        <LibraryPicker
          title="Trocar só neste treino"
          excludeId={log.exerciseId}
          onClose={() => setSwapping(false)}
          onPick={(e) => { actions.swap(e); setSwapping(false) }}
          onNew={(name) => { setSwapping(false); setCreating({ ...libraryEntry(newId(), name, def.equipment), name }) }}
        />
      )}
      {creating && <LibraryEditor entry={creating} onClose={() => setCreating(null)} onSaved={actions.swap} />}
      {editing && (
        <input
          autoFocus
          defaultValue={def.note}
          placeholder="ex: altura do banco 3"
          onBlur={(e) => { actions.saveNote(e.target.value.trim()); setEditing(false) }}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          className="mt-2 h-11 w-full rounded-control bg-field px-3 text-base ring-1 ring-fg/20 outline-none focus:ring-2 focus:ring-accent"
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
  // "antes" com a carga: sem ela, o número engana quando a carga mudou
  const prevLoad = prev?.rir != null ? Math.max(0, ...prev.sets.filter((s) => s.done).map((s) => s.load ?? 0)) : 0
  return (
    <div className={`space-y-1.5 rounded-control ${pending ? 'bg-accent/[0.06] p-2 ring-1 ring-accent/40' : ''}`}>
      <div className="flex items-baseline justify-between gap-2 text-footnote">
        <span className="font-semibold text-soft">
          {tag ? `${tag} · ` : ''}{pending ? 'Última série: sobrou quantas reps?' : 'Sobrou quantas reps? (RIR da última série)'}
        </span>
        {prev?.rir != null && (
          <span className="shrink-0 text-caption text-muted">antes: RIR {rirLabel(prev.rir)}{prevLoad > 0 ? ` com ${num(prevLoad)} kg` : ''}</span>
        )}
      </div>
      <Segmented options={RIR_OPTIONS} value={log.rir} onChange={actions.pickRir} size={pending ? 'lg' : 'md'} label={`${tag ? `${tag}, ` : ''}RIR: quantas reps sobraram na última série`} />
      <p className="text-caption text-muted">
        {pending ? 'Ao terminar, toque: o toque conclui a série. ' : ''}0 = nada sobrando (RPE 10) · 3+ = três ou mais
      </p>
    </div>
  )
}

/** Campo de carga com a referência anterior discreta embaixo. */
export function LoadField({ value, onChange, hint, step, who, quiet }: { value: number | null; onChange: (v: number | null) => void; hint: string; step?: number; who?: string; quiet?: boolean }) {
  const of = who ? `, ${who}` : ''
  const bump = (d: number) => onChange(Math.max(0, Math.round(((value ?? 0) + d) * 100) / 100))
  const stepBtn = 'grid h-12 w-11 shrink-0 place-items-center rounded-control bg-fg/5 text-soft active:bg-surface-3'
  return (
    <div className="flex shrink-0 items-start gap-1">
      {step ? <button className={stepBtn} aria-label={`Menos ${num(step)} kg${of}`} onClick={() => bump(-step)}><IconMinus size={16} /></button> : null}
      <div className="w-[72px]">
        <NumField label={`Carga${of}`} value={value} onChange={onChange} placeholder="kg" className="w-[72px]" quiet={quiet} />
        {hint && <div className="mt-0.5 whitespace-nowrap text-center text-[0.6875rem] leading-none text-subtle">ant {hint}</div>}
      </div>
      {step ? <button className={stepBtn} aria-label={`Mais ${num(step)} kg${of}`} onClick={() => bump(step)}><IconPlus size={16} /></button> : null}
    </div>
  )
}

export function TradRow({
  label, set, def, hint, onLoad, onReps, onToggle, repsId, predicted, who, current = false, inRound = false,
}: {
  /** A próxima série a fazer: chapa erguida com contorno lima (o resto da linha não muda de lugar) */
  current?: boolean
  /** Dentro da rodada da supersérie (que já acende): a linha atual marca só o disco e o rótulo */
  inRound?: boolean
  /** Nome para o VoiceOver (ex: "série 2", "A1, rodada 3"): campos iguais em linhas diferentes */
  who?: string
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
    <div className={`flex items-start gap-2 ${row(current && !inRound)}`}>
      <span className={`flex h-12 w-8 shrink-0 items-center justify-center text-footnote font-bold ${current ? 'text-accent-fg' : 'text-muted'}`}>{label}</span>
      <LoadField value={set.load} onChange={onLoad} hint={hint} step={def.increment || undefined} who={who} quiet={set.done} />
      <NumField
        id={repsId}
        label={who ? `Reps, ${who}` : 'Reps'}
        value={set.reps}
        decimal={false}
        onChange={onReps}
        placeholder={predicted != null ? String(predicted) : `${def.repMin}-${def.repMax}`}
        className="w-16"
        quiet={set.done}
      />
      <div className="flex-1" />
      <CheckButton done={set.done} current={current} onClick={onToggle} label={who ? `${set.done ? 'Desmarcar' : 'Concluir'} ${who.startsWith('série') ? who : `série de ${who}`}` : undefined} />
    </div>
  )
}

/**
 * Trilho da série: toda linha tem o mesmo espaço em volta (nada se mexe sob o polegar);
 * a série atual acende a chapa e o contorno lima.
 */
const row = (current: boolean) =>
  `rounded-control p-1 ring-[1.5px] ring-inset transition-colors ${current ? 'bg-surface-2 ring-accent/70' : 'ring-transparent'}`

function ColHeads({ cols, wide }: { cols: [string, string, string]; wide: boolean }) {
  return (
    <div className="flex gap-2 px-1 text-caption font-semibold uppercase tracking-wide text-subtle">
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
  // próxima série a fazer (a que acende); -1 quando todas estão feitas
  const next = log.sets.findIndex((s) => !s.done)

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
              who={`série ${si + 1}`}
              set={s}
              def={def}
              hint={prevText(prev, si)}
              repsId={repsFieldId(bi, ei, si)}
              predicted={predictedReps(prev, si)}
              current={si === next}
              onLoad={(v) => a.editLoad(si, v)}
              onReps={(v) => a.editSet(si, { reps: v })}
              onToggle={() => a.toggleTraditional(si)}
            />
          ))}
        </div>
      )}

      {def.type === 'cluster' && (
        <div className="space-y-2">
          <div className="flex gap-2 px-1 text-caption font-semibold uppercase tracking-wide text-subtle">
            <span className="w-8 text-center">Série</span>
            <span className={`${def.increment > 0 ? 'w-[172px]' : 'w-[72px]'} text-center`}>kg</span>
            <span className="flex-1 text-center">Blocos (reps)</span>
          </div>
          {log.sets.map((s, si) => (
            <div key={si} className={`flex items-start gap-2 ${row(si === next)}`}>
              <span className={`flex h-12 w-8 shrink-0 items-center justify-center font-bold ${si === next ? 'text-accent-fg' : 'text-muted'}`}>{si + 1}</span>
              <LoadField value={s.load} onChange={(v) => a.editLoad(si, v)} hint={prevText(prev, si)} step={def.increment || undefined} quiet={s.done} />
              <div className="flex flex-1 gap-1.5">
                {def.miniBlocks.map((reps, mi) => (
                  <MiniDisc
                    key={mi}
                    press={press(() => a.tapMiniBlock(si, mi), () => setPartial({ si, mi }))}
                    si={si}
                    mi={mi}
                    reps={reps}
                    done={!!s.blocks?.[mi]}
                    real={s.blocks?.[mi] ? s.blockReps?.[mi] : undefined}
                    skipped={s.done && !s.blocks?.[mi]}
                  />
                ))}
              </div>
            </div>
          ))}
          {lastBlock && (
            <div className="flex items-center justify-end gap-2 text-footnote text-muted">
              <span>Série {lastBlock.si + 1}, bloco {lastBlock.mi + 1}: saíram menos reps?</span>
              <button
                onClick={() => setPartial(lastBlock)}
                aria-label={`Corrigir bloco ${lastBlock.mi + 1} da série ${lastBlock.si + 1}`}
                className={`min-h-11 shrink-0 rounded-control px-3 font-semibold text-soft ring-1 ring-line-strong active:bg-fg/5 ${PRESS}`}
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
              <span className="w-8 text-center font-bold text-muted">{si + 1}</span>
              <button
                onClick={() => a.startIso(si)}
                disabled={s.done}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-control bg-info/15 font-bold text-info-fg ring-1 ring-info/40 disabled:opacity-30"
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
          <p className="mb-4 text-footnote text-soft">Quantas reps saíram neste minibloco? Menos que {def.miniBlocks[partial.mi]} encerra a série aqui. Atalho: segure o bloco.</p>
          <div className="grid grid-cols-4 gap-2">
            {Array.from({ length: (def.miniBlocks[partial.mi] ?? 0) + 1 }, (_, r) => (
              <button key={r} onClick={() => { a.partialMiniBlock(partial.si, partial.mi, r); setPartial(null) }} className="h-14 rounded-control bg-surface-2 text-xl font-black active:bg-surface-3">
                {r}
              </button>
            ))}
          </div>
        </Sheet>
      )}
    </div>
  )
}

/**
 * Minibloco do Cluster como disco: anel tracejado = falta; disco cheio = feito; feito com menos reps =
 * anel lima com o número real (a forma muda, não só a cor); pulado = "–".
 * Só o desenho enche ao marcar; o botão fica do mesmo tamanho.
 */
function MiniDisc({ press, si, mi, reps, done, real, skipped }: {
  press: ReturnType<ReturnType<typeof useLongPress>>
  si: number
  mi: number
  reps: number
  done: boolean
  real: number | null | undefined
  skipped: boolean
}) {
  const disc = usePopWhenDone<HTMLSpanElement>(done && real == null)
  return (
    <button
      {...press}
      aria-label={`Bloco ${mi + 1} da série ${si + 1}, ${skipped ? 'pulado' : `${real ?? reps} reps`}`}
      aria-pressed={done}
      className={`relative grid h-12 flex-1 select-none place-items-center rounded-full font-display text-lg font-black transition-[colors,transform] duration-100 active:scale-[0.94] [-webkit-touch-callout:none] ${
        done
          ? real != null ? 'bg-accent/15 text-accent-fg ring-2 ring-inset ring-accent' : 'text-on-accent'
          : skipped
            ? 'text-faint ring-2 ring-inset ring-line-strong'
            : 'border-2 border-dashed border-accent/50 bg-transparent text-accent-fg active:bg-accent/20'
      }`}
    >
      {done && real == null && <span ref={disc} aria-hidden className="absolute inset-0 rounded-full bg-accent" />}
      <span className="relative">{done ? `✓ ${real ?? reps}` : skipped ? '–' : reps}</span>
    </button>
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
