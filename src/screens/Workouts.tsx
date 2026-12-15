import { useState } from 'react'
import { useStore } from '../store'
import { Button, Card, Field, NumField, Sheet } from '../components/ui'
import { blankExercise, DEFAULT_INCREMENT, newId } from '../data/seed'
import { EQUIPMENT_LABEL, prescription, TYPE_LABEL } from '../lib/format'
import type { Equipment, Exercise, ExerciseType, LibraryExercise, Workout } from '../types'
import { LibraryPicker } from '../components/LibraryPicker'
import { MuscleFields } from '../components/LibraryPanel'
import { libraryEntry } from '../domain/muscles'
import { upsertLibrary } from '../domain/library'
import { moveItem } from '../lib/reorder'
import { SortableList } from '../components/Sortable'

const iconBtn = 'h-11 w-11 shrink-0 rounded-xl bg-neutral-800 text-base active:bg-neutral-700 disabled:opacity-30'

export function Workouts() {
  const { state, update } = useStore()
  const [editingId, setEditingId] = useState<string | null>(null)
  const editing = state.workouts.find((w) => w.id === editingId)

  if (editing) return <WorkoutEditor workout={editing} onBack={() => setEditingId(null)} />

  return (
    <div className="space-y-3">
      <SortableList
        items={state.workouts}
        getKey={(w) => w.id}
        label={(w) => w.name}
        onMove={(from, to) => update((d) => moveItem(d.workouts, from, to))}
      >
        {(w, _i, handle) => (
          <Card className="flex items-center gap-1 !py-2 !pl-1 !pr-3">
            {handle}
            <button className="min-h-12 min-w-0 flex-1 text-left" onClick={() => setEditingId(w.id)}>
              <span className="block truncate font-semibold">{w.name}</span>
              <span className="block text-sm text-neutral-400">{w.blocks.reduce((n, b) => n + b.exercises.length, 0)} exercícios · editar</span>
            </button>
          </Card>
        )}
      </SortableList>
      <Button
        variant="primary"
        className="w-full"
        onClick={() => {
          const w: Workout = { id: newId(), name: `Treino ${String.fromCharCode(65 + state.workouts.length)}`, blocks: [] }
          update((d) => { d.workouts.push(w) })
          setEditingId(w.id)
        }}
      >
        + Novo treino
      </Button>
      <p className="text-sm text-neutral-400">Arraste pela alça ☰ para mudar a ordem. A ordem define a sugestão de próximo treino.</p>
    </div>
  )
}

function WorkoutEditor({ workout, onBack }: { workout: Workout; onBack: () => void }) {
  const { update } = useStore()
  const [exEdit, setExEdit] = useState<{ bi: number; ei: number } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const w = (fn: (w: Workout) => void) =>
    update((d) => {
      const x = d.workouts.find((x) => x.id === workout.id)
      if (x) fn(x)
    })

  return (
    <div className="space-y-4 pb-32">
      <button onClick={onBack} className="h-11 font-semibold text-emerald-400">‹ Fichas</button>
      <input
        value={workout.name}
        onChange={(e) => w((x) => { x.name = e.target.value })}
        className="h-12 w-full rounded-xl bg-neutral-900 px-3 text-xl font-bold ring-1 ring-white/10 outline-none focus:ring-emerald-500"
      />

      <SortableList
        items={workout.blocks}
        getKey={(b) => b.id}
        label={(b) => b.exercises.map((e) => e.name || 'Sem nome').join(' + ')}
        onMove={(from, to) => w((x) => moveItem(x.blocks, from, to))}
      >
      {(b, bi, handle) => (
        <Card className={`space-y-3 ${b.exercises.length > 1 ? 'ring-amber-400/30' : ''}`}>
          {b.exercises.map((e, ei) => (
            <button key={e.id} onClick={() => setExEdit({ bi, ei })} className="block w-full rounded-xl bg-neutral-800/60 p-3 text-left active:bg-neutral-800">
              <p className="font-semibold">
                {b.exercises.length > 1 && <span className="mr-1.5 text-amber-400">{ei === 0 ? 'A1' : 'A2'}</span>}
                {e.name || 'Sem nome'}
              </p>
              <p className="text-sm text-neutral-400">{TYPE_LABEL[e.type]} · {prescription(e)}</p>
            </button>
          ))}
          <div className="flex items-center gap-2">
            {handle}
            <span className="text-sm text-neutral-400">Descanso</span>
            <NumField label="Descanso em segundos" value={b.rest} decimal={false} onChange={(v) => w((x) => { x.blocks[bi].rest = v ?? 0 })} className="!h-11 w-20 text-base" />
            <span className="text-sm text-neutral-400">s</span>
            <div className="flex-1" />
            <button className={`${iconBtn} text-red-400`} aria-label="Remover exercício da ficha" onClick={() => w((x) => { x.blocks.splice(bi, 1) })}>✕</button>
          </div>
          <div className="flex flex-wrap gap-2 text-sm">
            {b.exercises.length === 1 ? (
              <button
                className="min-h-11 rounded-lg bg-neutral-800 px-3 text-amber-300"
                onClick={() => {
                  w((x) => { x.blocks[bi].exercises.push(blankExercise({ name: 'Novo exercício' })) })
                  setExEdit({ bi, ei: 1 })
                }}
              >
                + Transformar em supersérie
              </button>
            ) : (
              <button className="min-h-11 rounded-lg bg-neutral-800 px-3 text-neutral-300" onClick={() => w((x) => { x.blocks[bi].exercises.pop() })}>
                Desfazer supersérie
              </button>
            )}
            <button
              className={`min-h-11 rounded-lg px-3 ${b.warmup ? 'bg-sky-500/20 text-sky-300' : 'bg-neutral-800 text-neutral-400'}`}
              onClick={() => w((x) => { x.blocks[bi].warmup = !x.blocks[bi].warmup })}
            >
              Aquecimento {b.warmup ? '✓' : ''}
            </button>
          </div>
        </Card>
      )}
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

      {!confirmDelete ? (
        <button className="w-full py-3 text-sm text-red-400" onClick={() => setConfirmDelete(true)}>Excluir este treino</button>
      ) : (
        <Button variant="danger" className="w-full" onClick={() => { update((d) => { d.workouts = d.workouts.filter((x) => x.id !== workout.id) }); onBack() }}>
          Confirmar exclusão (o histórico é mantido)
        </Button>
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
const input = 'h-12 w-full rounded-xl bg-neutral-800 px-3 text-base outline-none focus:ring-2 focus:ring-emerald-500'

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
              <button key={t} onClick={() => set({ type: t })} className={`h-11 rounded-xl text-sm font-bold ${ex.type === t ? 'bg-emerald-500 text-black' : 'bg-neutral-800'}`}>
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
