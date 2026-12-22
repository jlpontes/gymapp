import { useState } from 'react'
import type { Exercise, ExerciseLog } from '../types'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { clock, num } from '../lib/format'
import { predictedReps } from '../lib/progress'
import { MYO_PAUSE_LABEL } from '../lib/flow'
import { editChoices, lastDoneIndex, myoDoneSteps, myoStep, myoSumText, shortChoices } from '../lib/myo'
import { enterFx, PRESS, repsFieldId, type ExerciseActions } from './exerciseActions'
import { NumField, Sheet } from './ui'
import { IconCheck, IconMinus, IconPlus } from './icons'
import { CHOSEN, UNCHOSEN } from './tones'

interface Props {
  log: ExerciseLog
  prev: ExerciseLog | null
  bi: number
  ei: number
  actions: ExerciseActions
}

/**
 * Myo-Reps guiado, um passo de cada vez: ativação → pausa curta → mini 1 → pausa → mini 2…
 * Toda a regra (passo atual, "Fiz N", parada automática, correção) está em lib/myo.ts.
 */
export function MyoFlow({ log, prev, bi, ei, actions }: Props) {
  const { def } = log
  const step = myoStep(log)
  const [help, setHelp] = useState(false)
  const [editing, setEditing] = useState<number | null>(null)
  const load = log.sets[0].load
  const loadText = load != null ? `${num(load)} kg` : 'a mesma carga'

  return (
    <div className="space-y-3">
      {step.kind === 'activation' && (
        <p className="flex items-start gap-2 text-footnote text-soft">
          <span className="flex-1">
            Uma série longa até quase a falha e depois mini-séries de {def.miniReps} reps com só {def.microRest} s de pausa.
          </span>
          <button onClick={() => setHelp(true)} className={`-my-2 min-h-11 shrink-0 rounded-full px-3 text-footnote font-bold text-soft ring-1 ring-line-strong active:bg-fg/5 ${PRESS}`}>
            ? Como funciona
          </button>
        </p>
      )}

      {step.kind === 'activation' && (
        <section key="act" ref={enterFx} aria-label="Ativação" className="space-y-3 rounded-card bg-surface-2 p-3 ring-[1.5px] ring-inset ring-accent/70">
          <div>
            <p className="text-caption font-bold uppercase tracking-wide text-accent-fg">Passo 1 · Ativação</p>
            <p className="font-display text-lg font-extrabold leading-snug">Faça {def.repMin}–{def.repMax} reps, até quase a falha</p>
          </div>
          <div className="flex gap-3">
            <Stepper label="Carga" unit="kg" value={load} step={def.increment || 0} onChange={actions.myo.load} decimal />
            <Stepper
              id={repsFieldId(bi, ei, 0)}
              label="Reps"
              value={log.sets[0].reps}
              base={predictedReps(prev, 0) ?? def.repMax}
              placeholder={String(predictedReps(prev, 0) ?? `${def.repMin}-${def.repMax}`)}
              step={1}
              onChange={(v) => actions.editSet(0, { reps: v })}
            />
          </div>
          {prev && <p className="text-footnote text-muted">Última vez: {prevLoad(prev)}{myoSumText(prev)}</p>}
          <button onClick={actions.myo.activate} className={`h-14 w-full rounded-control bg-accent text-lg font-black text-on-accent active:bg-accent-press ${PRESS}`}>
            Concluir ativação{activationReps(log, prev) != null ? ` · ${activationReps(log, prev)} reps` : ''}
          </button>
        </section>
      )}

      {step.kind === 'mini' && <MiniStep log={log} si={step.si} n={step.n} total={step.total} target={step.target} loadText={loadText} actions={actions} />}

      {step.kind === 'done' && (
        <section key="done" ref={enterFx} className="rounded-card bg-surface-2 p-3 ring-1 ring-line-strong">
          {step.reason === 'complete' && (
            <p className="flex items-center gap-2 text-lg font-bold text-accent-fg">
              <IconCheck size={20} /> Myo-Reps completo
            </p>
          )}
          {step.reason === 'failed' && step.failedAt != null && (
            <>
              <p className="text-lg font-bold">Myo-Reps terminado</p>
              <p className="text-footnote text-soft">
                Na mini {step.failedAt} saíram {log.sets[step.failedAt].reps ?? 0} de {def.miniReps}: o método para aqui. Descanse.
              </p>
            </>
          )}
          {step.reason === 'ended' && (
            <div className="flex items-center gap-2">
              <p className="flex-1 text-lg font-bold">Myo-Reps encerrado</p>
              <button onClick={actions.myo.reopen} className={`min-h-11 rounded-control px-3 text-footnote font-semibold text-soft ring-1 ring-line-strong ${PRESS}`}>
                Continuar
              </button>
            </div>
          )}
        </section>
      )}

      <MyoProgress log={log} onEdit={setEditing} />

      {help && <MyoHelp def={log.def} onClose={() => setHelp(false)} />}
      {editing != null && log.sets[editing]?.done && (
        <MyoEdit log={log} si={editing} actions={actions} onClose={() => setEditing(null)} />
      )}
    </div>
  )
}

const activationReps = (log: ExerciseLog, prev: ExerciseLog | null) => log.sets[0].reps ?? predictedReps(prev, 0)
const prevLoad = (prev: ExerciseLog) => (prev.sets[0]?.load != null ? `${num(prev.sets[0].load)} kg · ` : '')

/** Mini-série atual (ou a pausa curta antes dela, no mesmo lugar). */
function MiniStep({ log, si, n, total, target, loadText, actions }: { log: ExerciseLog; si: number; n: number; total: number; target: number; loadText: string; actions: ExerciseActions }) {
  const { state, update } = useStore()
  const now = useNow(250)
  const t = state.timer
  const pausing = t?.kind === 'micro' && t.label === MYO_PAUSE_LABEL && t.endAt > now

  if (pausing) {
    return (
      <section key={`pause-${si}`} ref={enterFx} aria-label="Pausa curta" className="space-y-2 rounded-card bg-accent/10 p-3 ring-1 ring-accent/50">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-caption font-bold uppercase tracking-wide text-accent-fg">Pausa curta</p>
          <p className="text-footnote text-soft">A seguir: mini {n} de {total}</p>
        </div>
        <p className="font-display text-6xl font-black tabular-nums leading-none text-accent-fg" aria-hidden>{clock((t.endAt - now) / 1000)}</p>
        <p className="text-lg font-semibold leading-snug">Respire 3 a 5 vezes. Mesma carga: {loadText}.</p>
        <button onClick={() => update((d) => { d.timer = null })} className={`h-12 w-full rounded-control bg-surface-2 font-bold active:bg-surface-3 ${PRESS}`}>
          Pular pausa
        </button>
      </section>
    )
  }

  return (
    <>
      <section key={`mini-${si}`} ref={enterFx} aria-label={`Mini ${n} de ${total}`} className="space-y-3 rounded-card bg-surface-2 p-3 ring-[1.5px] ring-inset ring-accent/70">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-caption font-bold uppercase tracking-wide text-accent-fg">Mini {n} de {total}</p>
          <p className="text-footnote text-soft">mesma carga · {loadText}</p>
        </div>
        <p className="font-display text-2xl font-black">Faça {target} reps</p>
        <button onClick={() => actions.myo.mini(target)} className={`h-16 w-full rounded-control bg-accent font-display text-2xl font-black text-on-accent active:bg-accent-press ${PRESS}`}>
          Fiz {target}
        </button>
        <div className="flex items-center gap-2">
          <span className="text-footnote text-soft">Saiu menos?</span>
          {shortChoices(log.def).map((r) => (
            <button key={r} onClick={() => actions.myo.mini(r)} className={`h-11 flex-1 rounded-control bg-surface-3 font-bold active:bg-fg/15 ${PRESS}`}>
              Fiz {r}
            </button>
          ))}
        </div>
        <p className="text-caption text-muted">Menos de {target} encerra o Myo aqui e começa o descanso.</p>
      </section>
      <div className="flex justify-end">
        <button onClick={actions.myo.end} className="min-h-11 px-2 text-footnote text-muted underline underline-offset-4">
          Encerrar Myo-Reps
        </button>
      </div>
    </>
  )
}

/** "15 + 4 + 4 + ○ + ○": cada número feito é um botão para corrigir. */
function MyoProgress({ log, onEdit }: { log: ExerciseLog; onEdit: (si: number) => void }) {
  const step = myoStep(log)
  const done = myoDoneSteps(log)
  const pending = step.kind === 'done' ? [] : log.sets.map((s, si) => ({ s, si })).filter(({ s }) => !s.done)
  const current = step.kind === 'activation' ? 0 : step.kind === 'mini' ? step.si : -1
  const total = done.reduce((n, d) => n + d.reps, 0)
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1">
        {done.map((d, k) => (
          <span key={d.si} className="flex items-center gap-1">
            {k > 0 && <span aria-hidden className="text-subtle">+</span>}
            <button
              key={`${d.si}-${d.reps}`}
              ref={enterFx}
              onClick={() => onEdit(d.si)}
              aria-label={`${d.si === 0 ? 'Ativ. ' : ''}${d.reps} reps ${d.si === 0 ? 'na ativação' : `na mini ${d.si}`}: corrigir`}
              // feito = disco cheio; saiu menos = anel lima (a forma muda, não só a cor), como no Cluster
              className={`h-11 min-w-11 rounded-full px-2.5 font-display font-black tabular-nums ${PRESS} ${
                d.short ? 'bg-accent/15 text-accent-fg ring-2 ring-inset ring-accent' : 'bg-accent text-on-accent'
              }`}
            >
              {d.si === 0 && <span className="mr-1 text-caption font-bold">Ativ.</span>}
              {d.reps}
            </button>
          </span>
        ))}
        {pending.map(({ si }) => (
          <span key={si} aria-hidden className="flex items-center gap-1">
            {(done.length > 0 || si > pending[0].si) && <span className="text-faint">+</span>}
            <span className={`grid h-8 w-8 place-items-center rounded-full text-caption font-bold ${si === current ? 'ring-2 ring-accent text-accent-fg' : 'ring-1 ring-line-strong text-subtle'}`}>
              {si === 0 ? 'A' : si}
            </span>
          </span>
        ))}
      </div>
      <p className="sr-only">{done.length} de {log.sets.length} etapas feitas</p>
      {done.length > 0 && (
        <p className="mt-1 text-caption text-muted">
          {done.length > 1 && <span className="font-semibold text-soft">Total {total} reps · </span>}
          Errou? Toque num número para corrigir.
        </p>
      )}
    </div>
  )
}

/** Corrigir uma etapa feita: reps (e carga, na ativação); desfazer se for a última. */
function MyoEdit({ log, si, actions, onClose }: { log: ExerciseLog; si: number; actions: ExerciseActions; onClose: () => void }) {
  const { def } = log
  const reps = log.sets[si].reps
  const isLast = lastDoneIndex(log) === si
  const name = si === 0 ? 'ativação' : `mini ${si}`
  return (
    <Sheet title={`Corrigir ${name}`} onClose={onClose}>
      {si === 0 && (
        <div className="mb-4">
          <Stepper label="Carga" unit="kg" value={log.sets[0].load} step={def.increment || 0} onChange={actions.myo.load} decimal />
          <p className="mt-1 text-caption text-muted">A carga vale para a ativação e todas as minis.</p>
        </div>
      )}
      <p className="mb-2 text-footnote text-soft">Quantas reps saíram?</p>
      <div className="grid grid-cols-5 gap-2">
        {editChoices(def, si, reps).map((r) => (
          <button
            key={r}
            aria-pressed={r === reps}
            onClick={() => { actions.myo.edit(si, r); onClose() }}
            className={`h-12 rounded-control text-lg font-black ${r === reps ? CHOSEN : UNCHOSEN}`}
          >
            {r}
          </button>
        ))}
      </div>
      {si > 0 && <p className="mt-3 text-caption text-muted">Na última mini feita, menos de {def.miniReps} encerra o Myo; voltar para {def.miniReps} reabre.</p>}
      {isLast && (
        <button onClick={() => { actions.myo.undo(); onClose() }} className="mt-4 min-h-12 w-full rounded-control font-semibold text-danger-fg ring-1 ring-danger/50">
          Desfazer {name}
        </button>
      )}
    </Sheet>
  )
}

function MyoHelp({ def, onClose }: { def: Exercise; onClose: () => void }) {
  return (
    <Sheet title="Como funciona o Myo-Reps" onClose={onClose}>
      <ol className="list-decimal space-y-3 pl-5 text-base leading-snug text-soft">
        <li><b>Ativação:</b> uma série de {def.repMin} a {def.repMax} reps, até quase a falha (sobra 0 ou 1 rep).</li>
        <li><b>Pausa curta:</b> só {def.microRest} s, o tempo de respirar 3 a 5 vezes. Não troque a carga.</li>
        <li><b>Mini-série:</b> {def.miniReps} reps com a mesma carga. Toque em <b>Fiz {def.miniReps}</b>.</li>
        <li>Repita pausa curta + mini até {def.miniSets} minis.</li>
        <li><b>Não saíram {def.miniReps}?</b> Toque no número que saiu. O Myo acaba ali, e o descanso normal começa: é o sinal de que o músculo chegou ao limite.</li>
      </ol>
      <p className="mt-4 rounded-control bg-surface p-3 text-footnote text-soft">
        Meta para subir a carga: {def.repMax} reps na ativação e {def.miniSets} minis de {def.miniReps}.
      </p>
      <button onClick={onClose} className="mt-4 min-h-12 w-full rounded-control bg-surface-2 font-semibold">Entendi</button>
    </Sheet>
  )
}

/** Número grande com − e + (carga ou reps), para usar com uma mão. */
function Stepper({
  label, value, onChange, step, base, unit, placeholder, decimal = false, id,
}: {
  label: string
  value: number | null
  onChange: (v: number | null) => void
  step: number
  base?: number
  unit?: string
  placeholder?: string
  decimal?: boolean
  id?: string
}) {
  // Campo vazio: o 1º toque preenche a sugestão (o número do placeholder), sem pular um a mais
  const bump = (d: number) =>
    onChange(value == null && base != null ? base : Math.max(0, Math.round(((value ?? 0) + d) * 100) / 100))
  const btn = `grid h-14 w-11 shrink-0 place-items-center rounded-control bg-fg/5 text-soft active:bg-surface-3 ${PRESS}`
  const stepText = unit ? `${num(step)} ${unit}` : `${num(step)} rep`
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-1 text-center text-caption font-semibold uppercase tracking-wide text-muted">{label}{unit ? ` (${unit})` : ''}</div>
      <div className="flex items-center gap-1">
        {step > 0 && <button className={btn} aria-label={`Menos ${stepText}`} onClick={() => bump(-step)}><IconMinus size={16} /></button>}
        <NumField id={id} label={label} value={value} onChange={onChange} decimal={decimal} placeholder={placeholder ?? unit} className="!h-14 w-0 min-w-0 flex-1 !shrink text-2xl" />
        {step > 0 && <button className={btn} aria-label={`Mais ${stepText}`} onClick={() => bump(step)}><IconPlus size={16} /></button>}
      </div>
    </div>
  )
}
