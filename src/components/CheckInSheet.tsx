import { useState } from 'react'
import type { Adversity, BodyPart, DayCheckIn } from '../types'
import { ADVERSITY_INFO, ADVERSITY_ORDER, BODY_PARTS, BODY_PART_LABEL, dayPlan, pct } from '../domain/dayState'
import { NumField, Sheet } from './ui'

/**
 * "Como você está hoje?" — check-in opcional antes do treino (docs/ESTADO-DO-DIA.md).
 * Um toque em "Estou bem" começa sem ajuste. Fechar (×) volta para o Hoje sem começar.
 */
export function CheckInSheet({ onStart, onClose }: { onStart: (checkin: DayCheckIn) => void; onClose: () => void }) {
  const [items, setItems] = useState<Adversity[]>([])
  const [painPart, setPainPart] = useState<BodyPart | undefined>()
  const [bodyBattery, setBodyBattery] = useState<number | null>(null)
  const [note, setNote] = useState('')

  const toggle = (a: Adversity) => setItems((xs) => (xs.includes(a) ? xs.filter((x) => x !== a) : [...xs, a]))
  const bb = bodyBattery == null ? undefined : Math.min(100, Math.max(0, Math.round(bodyBattery)))
  const text = note.trim()
  const draft: DayCheckIn = {
    at: 0,
    items: text ? [...items, 'other'] : items,
    ...(bb != null ? { bodyBattery: bb } : {}),
    ...(items.includes('pain') && painPart ? { painPart } : {}),
    ...(text ? { note: text } : {}),
  }
  const empty = !items.length && bb == null && !text
  const full = dayPlan(draft)
  // Dor com parte do corpo pesa só nos exercícios daquela parte: a prévia mostra à parte.
  const localPain = items.includes('pain') && !!painPart
  const plan = localPain ? { ...dayPlan({ ...draft, items: draft.items.filter((x) => x !== 'pain') }), warning: full.warning } : full
  const adjusts = full.factor < 0 || full.light || full.noPR

  const start = () => {
    const at = Date.now()
    onStart(empty ? { at, ok: true, items: [] } : { ...draft, at })
  }

  return (
    <Sheet title="Como você está hoje?" onClose={onClose}>
      <p className="-mt-2 mb-4 text-sm text-neutral-400">Opcional. Toque no que vale para hoje e as cargas sugeridas se ajustam.</p>

      <div className="grid grid-cols-2 gap-2">
        {ADVERSITY_ORDER.map((a) => {
          const on = items.includes(a)
          return (
            <button
              key={a}
              aria-pressed={on}
              onClick={() => toggle(a)}
              className={`min-h-12 rounded-xl px-3 text-left text-sm font-semibold leading-tight ${
                on ? 'bg-amber-400 text-black' : 'bg-neutral-800 text-neutral-200 active:bg-neutral-700'
              }`}
            >
              {ADVERSITY_INFO[a].label}
            </button>
          )
        })}
      </div>

      {items.includes('pain') && (
        <fieldset className="mt-4">
          <legend className="mb-2 text-sm font-medium text-neutral-400">Onde dói?</legend>
          <div className="grid grid-cols-3 gap-2">
            {BODY_PARTS.map((p) => (
              <button
                key={p}
                aria-pressed={painPart === p}
                onClick={() => setPainPart(painPart === p ? undefined : p)}
                className={`min-h-11 rounded-xl px-2 text-sm font-semibold ${
                  painPart === p ? 'bg-amber-400 text-black' : 'bg-neutral-800 text-neutral-200 active:bg-neutral-700'
                }`}
              >
                {BODY_PART_LABEL[p]}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="mt-4 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3">
        <label htmlFor="checkin-bb" className="text-sm font-medium text-neutral-300">
          Body Battery
          <span className="block text-xs font-normal text-neutral-500">Garmin, 0–100</span>
        </label>
        <NumField id="checkin-bb" value={bodyBattery} onChange={setBodyBattery} decimal={false} placeholder="—" className="w-24 justify-self-start" />
        <label htmlFor="checkin-note" className="text-sm font-medium text-neutral-300">Outra coisa</label>
        <input
          id="checkin-note"
          type="text"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="opcional"
          enterKeyHint="done"
          className="h-12 min-w-0 rounded-xl bg-black px-3 text-white ring-1 ring-white/20 outline-none placeholder:text-neutral-500 focus:ring-2 focus:ring-emerald-500"
        />
      </div>

      <div className="sticky -bottom-5 -mx-5 mt-4 bg-neutral-950 px-5 pb-5 pt-3">
        <p role="status" className="mb-2 min-h-5 text-sm">
          {empty ? (
            <span className="text-neutral-400">Nada marcado: cargas de sempre.</span>
          ) : plan.light ? (
            <span className="text-amber-300">Treino leve hoje: mesma carga, 1 série a menos, pare 2–3 reps antes da falha.</span>
          ) : plan.factor < 0 ? (
            <span className="text-amber-300">Cargas sugeridas {pct(plan.factor)} hoje{plan.noPR ? ', sem tentar recorde' : ''}.</span>
          ) : plan.noPR ? (
            <span className="text-amber-300">Sem subir carga nem tentar recorde hoje.</span>
          ) : localPain ? null : (
            <span className="text-neutral-400">Sem ajuste de carga.</span>
          )}
          {localPain && (
            <span className="mt-1 block text-amber-300">
              Exercícios que usam {BODY_PART_LABEL[painPart!].toLowerCase()}: carga menor, sem recorde.
            </span>
          )}
          {plan.warning && <span className="mt-1 block text-neutral-300">{plan.warning}</span>}
        </p>
        <button
          onClick={start}
          className="min-h-12 w-full rounded-xl bg-emerald-500 px-4 text-lg font-bold text-black active:bg-emerald-400"
        >
          {empty ? 'Estou bem · começar' : adjusts ? 'Começar com ajuste' : 'Salvar e começar'}
        </button>
      </div>
    </Sheet>
  )
}
