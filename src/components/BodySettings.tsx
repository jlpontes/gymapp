import { useStore } from '../store'
import { Card, Field, NumField, Segmented } from './ui'
import { GOAL_RATES, GOAL_KIND_LABEL, HEIGHT_RANGE, MAINTAIN_BAND, dayStart } from '../domain/body'
import type { BodyGoal, BodyGoalKind } from '../types'

const fmtDay = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

/** Ajustes › Corpo: altura, sexo e meta de peso. Tudo opcional e só neste iPhone (vai no backup). */
export function BodySettings() {
  const { state, update } = useStore()
  const s = state.settings
  const goal = s.bodyGoal
  const h = s.heightCm
  const badHeight = h != null && (h < HEIGHT_RANGE[0] || h > HEIGHT_RANGE[1])

  const setGoal = (kind: BodyGoalKind | 'none', ratePct?: number) =>
    update((d) => {
      if (kind === 'none') {
        delete d.settings.bodyGoal
        return
      }
      const rate = ratePct ?? (kind === 'maintain' ? 0 : GOAL_RATES[kind][0].value)
      const prev = d.settings.bodyGoal
      // a meta "começa" quando muda o tipo ou o ritmo; mudar só o peso-alvo não reinicia
      const since = prev && prev.kind === kind && prev.ratePct === rate ? prev.since : dayStart(Date.now())
      const next: BodyGoal = { kind, ratePct: rate, since }
      if (prev?.targetWeight != null && kind !== 'maintain') next.targetWeight = prev.targetWeight
      d.settings.bodyGoal = next
    })

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="font-bold">Corpo</h2>
        <p className="text-footnote text-muted">Opcional. Fica só neste iPhone e no backup.</p>
      </div>

      <Field label="Altura (cm)" hint={badHeight ? `Use de ${HEIGHT_RANGE[0]} a ${HEIGHT_RANGE[1]} cm` : 'Usada para estimar a gordura pela fita (pescoço, cintura e altura).'}>
        <NumField label="Altura (cm)" className="w-full" decimal={false} value={h ?? null} onChange={(v) => update((d) => { if (v == null) delete d.settings.heightCm; else d.settings.heightCm = v })} />
      </Field>

      <div>
        <p className="mb-1 text-footnote font-medium text-muted">Sexo</p>
        <Segmented
          options={[{ value: 'm' as const, label: 'Homem' }, { value: 'f' as const, label: 'Mulher' }]}
          value={s.sex ?? null}
          onChange={(v) => update((d) => { d.settings.sex = v })}
        />
        <p className="mt-1 text-caption text-subtle">Só para a estimativa de gordura pela fita: a fórmula da Marinha muda entre homens e mulheres.</p>
      </div>

      <div>
        <p className="mb-1 text-footnote font-medium text-muted">Meta de peso</p>
        <Segmented
          options={[
            { value: 'none' as const, label: 'Nenhuma' },
            { value: 'gain' as const, label: GOAL_KIND_LABEL.gain },
            { value: 'maintain' as const, label: GOAL_KIND_LABEL.maintain },
            { value: 'lose' as const, label: GOAL_KIND_LABEL.lose },
          ]}
          value={goal?.kind ?? 'none'}
          onChange={(v) => setGoal(v)}
        />
        {goal && goal.kind !== 'maintain' && (
          <div className="mt-3 space-y-1">
            <p className="text-footnote font-medium text-muted">Ritmo (% do peso por semana)</p>
            <Segmented
              options={GOAL_RATES[goal.kind].map((r) => ({ value: r.value, label: `${String(r.value).replace('.', ',')}%` }))}
              value={goal.ratePct}
              onChange={(v) => setGoal(goal.kind, v)}
            />
            <p className="text-caption text-subtle">{GOAL_RATES[goal.kind].find((r) => r.value === goal.ratePct)?.label ?? ''}</p>
          </div>
        )}
        {goal && (
          <p className="mt-2 text-caption text-subtle">
            {goal.kind === 'gain' && 'Ganhar devagar (0,25 a 0,5% do peso por semana) põe mais músculo e menos gordura.'}
            {goal.kind === 'lose' && 'Perder 0,5 a 1% do peso por semana preserva o músculo.'}
            {goal.kind === 'maintain' && `Manter: o peso pode variar até ${String(MAINTAIN_BAND).replace('.', ',')}% por semana.`} Desde {fmtDay(goal.since)}.
          </p>
        )}
        {goal && goal.kind !== 'maintain' && (
          <div className="mt-3">
          <Field label="Peso-alvo (kg, opcional)">
            <NumField
              label="Peso-alvo (kg, opcional)"
              className="mt-1 w-full"
              value={goal.targetWeight ?? null}
              onChange={(v) => update((d) => { if (!d.settings.bodyGoal) return; if (v == null) delete d.settings.bodyGoal.targetWeight; else d.settings.bodyGoal.targetWeight = v })}
            />
          </Field>
          </div>
        )}
      </div>
    </Card>
  )
}
