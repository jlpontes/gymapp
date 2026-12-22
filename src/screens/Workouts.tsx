import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { Button, Card, EmptyState, Field, NumField, Sheet } from '../components/ui'
import { IconBack, IconDumbbell, IconTrash } from '../components/icons'
import { blankExercise, DEFAULT_INCREMENT, newId } from '../data/seed'
import { EQUIPMENT_LABEL, prescription, TYPE_LABEL } from '../lib/format'
import type { Equipment, Exercise, ExerciseType, LibraryExercise, Workout } from '../types'
import { LibraryPicker } from '../components/LibraryPicker'
import { MuscleFields } from '../components/LibraryPanel'
import { libraryEntry } from '../domain/muscles'
import { upsertLibrary } from '../domain/library'
import { copyBlock, duplicateWorkout, findSameName, newWorkoutName, workoutText } from '../domain/routine'
import { shareText } from '../lib/storage'
import { CopySheet } from '../components/CopySheet'
import { moveItem } from '../lib/reorder'
import { SortableList } from '../components/Sortable'

const iconBtn = 'h-11 w-11 shrink-0 rounded-control bg-surface-2 text-base active:bg-surface-3 disabled:opacity-30'

export function Workouts() {
  const { state, update } = useStore()
  const [editingId, setEditingId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const editing = state.workouts.find((w) => w.id === editingId)
  const open = (id: string | null, msg: string | null = null) => {
    setEditingId(id)
    setNotice(msg)
    window.scrollTo(0, 0)
  }

  if (editing) return <WorkoutEditor key={editing.id} workout={editing} notice={notice} onOpen={open} onBack={() => open(null)} />

  return (
    <div className="space-y-3">
      {state.workouts.length === 0 && (
        <EmptyState icon={IconDumbbell} title="Nenhuma ficha ainda">
          Crie um treino para cada dia (A, B, C…) e adicione os exercícios com séries, reps e descanso. O app sugere o próximo
          treino seguindo esta ordem.
        </EmptyState>
      )}
      <SortableList
        items={state.workouts}
        getKey={(w) => w.id}
        label={(w) => w.name}
        onMove={(from, to) => update((d) => moveItem(d.workouts, from, to))}
      >
        {(w, _i, handle) => (
          <Card className="flex items-center gap-1 !py-2 !pl-1 !pr-3">
            {handle}
            <button className="min-h-12 min-w-0 flex-1 text-left" onClick={() => open(w.id)}>
              <span className="block truncate font-semibold">{w.name}</span>
              <span className="block text-footnote text-muted">{w.blocks.reduce((n, b) => n + b.exercises.length, 0)} exercícios · editar</span>
            </button>
          </Card>
        )}
      </SortableList>
      <Button
        variant="primary"
        className="w-full"
        onClick={() => {
          const w: Workout = { id: newId(), name: newWorkoutName(state.workouts), blocks: [] }
          update((d) => { d.workouts.push(w) })
          open(w.id)
        }}
      >
        + Novo treino
      </Button>
      <p className="text-footnote text-muted">Arraste pela alça ☰ para mudar a ordem. A ordem define a sugestão de próximo treino.</p>
    </div>
  )
}

function WorkoutEditor({
  workout,
  notice,
  onOpen,
  onBack,
}: {
  workout: Workout
  /** Aviso ao abrir (ex.: "Cópia criada…") */
  notice: string | null
  onOpen: (id: string, notice?: string) => void
  onBack: () => void
}) {
  const { state, update, checkpoint } = useStore()
  const [exEdit, setExEdit] = useState<{ bi: number; ei: number } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [copying, setCopying] = useState<string | null>(null)
  // Avisos curtos: o do bloco aparece no próprio cartão; o geral, junto dos botões do fim
  const [msg, setMsg] = useState<{ blockId?: string; text: string } | null>(null)
  useEffect(() => {
    if (!msg) return
    const t = window.setTimeout(() => setMsg(null), 6000)
    return () => clearTimeout(t)
  }, [msg])
  const sameName = findSameName(state.workouts, workout.name, workout.id)
  const copyingBlock = workout.blocks.find((b) => b.id === copying)
  // Lixeira do bloco: o 1º toque arma ("Remover?") por 4 s; só o 2º remove
  const [armed, setArmed] = useState<string | null>(null)
  useEffect(() => {
    if (!armed) return
    const t = window.setTimeout(() => setArmed(null), 4000)
    return () => clearTimeout(t)
  }, [armed])
  const w = (fn: (w: Workout) => void) =>
    update((d) => {
      const x = d.workouts.find((x) => x.id === workout.id)
      if (x) fn(x)
    })
  const removeBlock = async (blockId: string, label: string) => {
    setArmed(null)
    await checkpoint(`Antes de remover “${label}” do ${workout.name}`)
    w((x) => { x.blocks = x.blocks.filter((b) => b.id !== blockId) })
  }
  const duplicate = () => {
    const copy = duplicateWorkout(workout, state.workouts)
    update((d) => {
      const i = d.workouts.findIndex((x) => x.id === workout.id)
      d.workouts.splice(i + 1, 0, copy)
    })
    onOpen(copy.id, 'Cópia criada logo abaixo do original. Ela entra na ordem dos treinos: arraste em Fichas para mudar ou exclua a que não quiser.')
  }
  const share = async () => {
    const r = await shareText(workout.name, workoutText(workout))
    if (r === 'copied') setMsg({ text: 'Texto da ficha copiado. Cole onde quiser (Mensagens, WhatsApp, Notas).' })
    else if (r === 'failed') setMsg({ text: 'Não deu para compartilhar nem copiar neste aparelho.' })
  }
  const deleteWorkout = async () => {
    await checkpoint(`Antes de excluir “${workout.name}”`)
    update((d) => { d.workouts = d.workouts.filter((x) => x.id !== workout.id) })
    onBack()
  }

  return (
    <div className="space-y-4 pb-32">
      <button onClick={onBack} className="-ml-2 flex h-11 items-center gap-0.5 pr-3 font-semibold text-accent-fg">
        <IconBack size={22} /> Fichas
      </button>
      {notice && <p role="status" className="rounded-control bg-fg/5 px-3 py-2 text-footnote text-soft ring-1 ring-line">{notice}</p>}
      <div>
        <input
          aria-label="Nome do treino"
          aria-describedby={sameName ? 'nome-repetido' : undefined}
          value={workout.name}
          onChange={(e) => w((x) => { x.name = e.target.value })}
          className="h-12 w-full rounded-control bg-surface px-3 text-xl font-bold ring-1 ring-line-strong outline-none focus:ring-accent"
        />
        {sameName && (
          <p id="nome-repetido" role="status" className="mt-1.5 text-footnote text-soft">
            <span aria-hidden="true">ⓘ </span>Já existe uma ficha com este nome. Um nome diferente evita confusão no Hoje e no Histórico.
          </p>
        )}
      </div>

      <SortableList
        items={workout.blocks}
        getKey={(b) => b.id}
        label={(b) => b.exercises.map((e) => e.name || 'Sem nome').join(' + ')}
        onMove={(from, to) => w((x) => moveItem(x.blocks, from, to))}
      >
      {(b, bi, handle) => {
        const blockName = b.exercises.map((e) => e.name || 'Sem nome').join(' + ')
        const isArmed = armed === b.id
        return (
        <Card className={`space-y-3 ${b.exercises.length > 1 ? 'ring-warning/30' : ''}`}>
          {b.exercises.map((e, ei) => (
            <button key={e.id} onClick={() => setExEdit({ bi, ei })} className="block w-full rounded-xl bg-surface-2/60 p-3 text-left active:bg-surface-2">
              <p className="font-semibold">
                {b.exercises.length > 1 && <span className="mr-1.5 text-warning">{ei === 0 ? 'A1' : 'A2'}</span>}
                {e.name || 'Sem nome'}
              </p>
              <p className="text-footnote text-muted">{TYPE_LABEL[e.type]} · {prescription(e)}</p>
            </button>
          ))}
          <div className="flex items-center gap-2">
            {handle}
            <span className="text-footnote text-muted">Descanso</span>
            <NumField label="Descanso em segundos" value={b.rest} decimal={false} onChange={(v) => w((x) => { x.blocks[bi].rest = v ?? 0 })} className="!h-11 w-20 text-base" />
            <span className="text-footnote text-muted">s</span>
            <div className="flex-1" />
            <button
              className={isArmed ? 'h-11 shrink-0 rounded-control bg-danger px-3 font-semibold text-on-danger active:bg-danger-press' : `${iconBtn} text-danger-fg`}
              aria-label={isArmed ? `Remover? Toque de novo para tirar ${blockName} da ficha` : 'Remover exercício da ficha'}
              onClick={() => (isArmed ? void removeBlock(b.id, blockName) : setArmed(b.id))}
            >
              {isArmed ? 'Remover?' : <IconTrash size={20} className="mx-auto" />}
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-footnote">
            {b.exercises.length === 1 ? (
              <button
                className="min-h-11 rounded-control bg-surface-2 px-3 text-warning-fg"
                onClick={() => {
                  w((x) => { x.blocks[bi].exercises.push(blankExercise({ name: 'Novo exercício' })) })
                  setExEdit({ bi, ei: 1 })
                }}
              >
                + Transformar em supersérie
              </button>
            ) : (
              <button className="min-h-11 rounded-control bg-surface-2 px-3 text-soft" onClick={() => w((x) => { x.blocks[bi].exercises.pop() })}>
                Desfazer supersérie
              </button>
            )}
            <button
              aria-pressed={!!b.warmup}
              className={`min-h-11 rounded-control px-3 ${b.warmup ? 'bg-info/20 text-info-fg' : 'bg-surface-2 text-muted'}`}
              onClick={() => w((x) => { x.blocks[bi].warmup = !x.blocks[bi].warmup })}
            >
              Aquecimento {b.warmup ? '✓' : ''}
            </button>
            <button
              className="min-h-11 rounded-control bg-surface-2 px-3 text-soft active:bg-surface-3"
              aria-label={`Copiar para… ${blockName}`}
              onClick={() => setCopying(b.id)}
            >
              Copiar para…
            </button>
          </div>
          {msg?.blockId === b.id && <p role="status" className="text-footnote text-accent-fg">{msg.text}</p>}
        </Card>
        )
      }}
      </SortableList>

      <Button
        variant="primary"
        className="w-full"
        onClick={() => {
          w((x) => { x.blocks.push({ id: newId(), rest: 120, exercises: [blankExercise({ name: 'Novo exercício' })] }) })
          setExEdit({ bi: workout.blocks.length, ei: 0 })
        }}
      >
        + Exercício
      </Button>

      <div className="grid grid-cols-2 gap-2">
        <Button onClick={duplicate}>Duplicar este treino</Button>
        <Button onClick={() => void share()}>Compartilhar</Button>
      </div>
      {msg && !msg.blockId && <p role="status" className="text-footnote text-accent-fg">{msg.text}</p>}

      {!confirmDelete ? (
        <button className="min-h-11 w-full py-3 text-footnote text-danger-fg" onClick={() => setConfirmDelete(true)}>Excluir este treino</button>
      ) : (
        <Button variant="danger" className="w-full" onClick={() => void deleteWorkout()}>
          Confirmar exclusão (o histórico é mantido)
        </Button>
      )}

      {copyingBlock && (
        <CopySheet
          block={copyingBlock}
          targets={state.workouts.filter((x) => x.id !== workout.id)}
          onClose={() => setCopying(null)}
          onPick={(target) => {
            const copy = copyBlock(copyingBlock)
            update((d) => { d.workouts.find((x) => x.id === target.id)?.blocks.push(copy) })
            setCopying(null)
            setMsg({ blockId: copyingBlock.id, text: `Copiado para ${target.name} (no fim da ficha).` })
          }}
        />
      )}

      {exEdit && workout.blocks[exEdit.bi]?.exercises[exEdit.ei] && (
        <ExerciseEditor
          exercise={workout.blocks[exEdit.bi].exercises[exEdit.ei]}
          onClose={() => setExEdit(null)}
          onSave={(ex, lib) => {
            update((d) => {
              const x = d.workouts.find((x) => x.id === workout.id)
              if (x) x.blocks[exEdit.bi].exercises[exEdit.ei] = ex
              upsertLibrary(d, lib)
            })
            setExEdit(null)
          }}
        />
      )}
    </div>
  )
}

const TYPES: ExerciseType[] = ['traditional', 'cluster', 'myo', 'isometric']
const EQUIPMENTS = Object.keys(EQUIPMENT_LABEL) as Equipment[]
const input = 'h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none focus:ring-2 focus:ring-accent'

function ExerciseEditor({ exercise, onClose, onSave }: { exercise: Exercise; onClose: () => void; onSave: (e: Exercise, lib: LibraryExercise) => void }) {
  const { state } = useStore()
  const [ex, setEx] = useState<Exercise>(exercise)
  const [lib, setLib] = useState<LibraryExercise>(
    () => state.library.find((l) => l.id === exercise.id) ?? libraryEntry(exercise.id, exercise.name, exercise.equipment),
  )
  const [picking, setPicking] = useState(false)
  const inLibrary = state.library.some((l) => l.id === ex.id)
  const [blocksText, setBlocksText] = useState(exercise.miniBlocks.join('+'))
  const set = (patch: Partial<Exercise>) => setEx((e) => ({ ...e, ...patch }))
  const n = (k: keyof Exercise, label: string, hint?: string) => (
    <Field label={label} hint={hint}>
      <NumField className="w-full" value={ex[k] as number} onChange={(v) => set({ [k]: v ?? 0 } as Partial<Exercise>)} />
    </Field>
  )

  return (
    <Sheet title="Exercício" onClose={onClose}>
      <div className="space-y-4">
        <Button className="w-full" onClick={() => setPicking(true)}>Escolher da biblioteca</Button>
        <Field label="Nome" hint={inLibrary ? 'Renomear aqui renomeia na biblioteca. O histórico continua junto.' : 'Exercício novo: entra na biblioteca ao salvar.'}>
          <input className={input} value={ex.name} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <Field label="Tipo de série">
          <div className="grid grid-cols-2 gap-2">
            {TYPES.map((t) => (
              <button key={t} aria-pressed={ex.type === t} onClick={() => set({ type: t })} className={`h-11 rounded-control text-footnote font-bold ${ex.type === t ? 'bg-accent text-on-accent' : 'bg-surface-2 active:bg-surface-3'}`}>
                {TYPE_LABEL[t]}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Equipamento">
          <select className={input} value={ex.equipment} onChange={(e) => {
            const eq = e.target.value as Equipment
            set({ equipment: eq, increment: DEFAULT_INCREMENT[eq] })
          }}>
            {EQUIPMENTS.map((q) => <option key={q} value={q}>{EQUIPMENT_LABEL[q]}</option>)}
          </select>
        </Field>

        <div className="grid grid-cols-2 gap-3">
          {ex.type === 'traditional' && <>{n('sets', 'Séries')}<div />{n('repMin', 'Reps mín.')}{n('repMax', 'Reps máx.')}</>}
          {ex.type === 'cluster' && (
            <>
              {n('sets', 'Séries')}
              <Field label="Miniblocos" hint="ex: 2+2+2">
                <input
                  className={input}
                  inputMode="text"
                  value={blocksText}
                  onChange={(e) => {
                    setBlocksText(e.target.value)
                    const parts = e.target.value.split('+').map((p) => parseInt(p, 10)).filter((p) => p > 0)
                    if (parts.length) set({ miniBlocks: parts })
                  }}
                />
              </Field>
              {n('microRest', 'Micropausa (s)')}
              {n('minRir', 'RIR mín. p/ subir', 'na última série')}
            </>
          )}
          {ex.type === 'myo' && (
            <>
              {n('repMin', 'Ativação mín.')}{n('repMax', 'Ativação máx.')}
              {n('miniSets', 'Mini-séries')}{n('miniReps', 'Reps por mini')}
              {n('microRest', 'Pausa (s)')}
            </>
          )}
          {ex.type === 'isometric' && <>{n('sets', 'Séries')}{n('duration', 'Duração (s)')}</>}
          {ex.type !== 'isometric' && n('increment', 'Incremento (kg)', 'ao bater a meta')}
        </div>

        <MuscleFields muscle={lib.muscle} secondary={lib.secondary} onChange={(muscle, secondary) => setLib((l) => ({ ...l, muscle, secondary }))} />

        <Field label="Nota fixa">
          <input className={input} value={ex.note} placeholder="ex: altura do banco 3" onChange={(e) => set({ note: e.target.value })} />
        </Field>

        <Button variant="primary" className="w-full text-lg" disabled={!ex.name.trim()} onClick={() => {
          const name = ex.name.trim()
          onSave({ ...ex, name }, { ...lib, id: ex.id, name, equipment: ex.equipment, perSide: lib.equipment === ex.equipment ? lib.perSide : ex.equipment === 'dumbbell' })
        }}>
          Salvar
        </Button>
      </div>
      {picking && (
        <LibraryPicker
          excludeId={ex.id}
          onClose={() => setPicking(false)}
          onPick={(l) => {
            setEx((e) => ({ ...e, id: l.id, name: l.name, equipment: l.equipment, increment: e.equipment === l.equipment ? e.increment : DEFAULT_INCREMENT[l.equipment] }))
            setLib(l)
            setPicking(false)
          }}
        />
      )}
    </Sheet>
  )
}
