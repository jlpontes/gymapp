import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Muscle } from '../types'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { num } from '../lib/format'
import { MUSCLE_LABEL, MUSCLES } from '../domain/muscles'
import {
  balanceRatio, HEAT_LEGEND, muscleVolume, rankedMuscles, roundHalf, VOLUME_LEVEL_LABEL, volumePeriodText, volumeSummary,
  type HeatLevel, type MuscleRow, type VolumePeriod,
} from '../domain/volume'
import { BodyMap } from './BodyMap'
import { Explain } from './Explain'
import { MuscleDetailSheet } from './MuscleDetailSheet'
import { Card, Segmented } from './ui'

const PERIODS: { value: VolumePeriod; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'month', label: 'Mês' },
  { value: 'year', label: 'Ano' },
  { value: 'all', label: 'Tudo' },
]

const sets = (n: number) => num(roundHalf(n))

/** Nível em 5 placas (repete a cor do mapa com forma: quantas placas acesas). */
function LevelPlates({ heat }: { heat: HeatLevel }) {
  return (
    <span className="flex shrink-0 gap-[3px]" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className="h-2.5 w-4 rounded-[3px]" style={{ background: i <= heat ? `var(--color-heat-${heat})` : 'var(--color-heat-0)' }} />
      ))}
    </span>
  )
}

/**
 * Progresso › Painel › Músculos: séries por semana de cada grupo muscular no mapa do corpo (frente e costas),
 * com a lista de números ao lado (o caminho acessível) e o equilíbrio entre lados. As contas são de src/domain/volume.ts.
 */
export function MusclesCard() {
  const { state } = useStore()
  const now = useNow()
  const { sessions, library } = state
  const [period, setPeriod] = useState<VolumePeriod>('month')
  const [selected, setSelected] = useState<Muscle | null>(null)
  const [open, setOpen] = useState<Muscle | null>(null)
  const v = useMemo(() => muscleVolume(sessions, library, period, now), [sessions, library, period, now])
  const ranked = rankedMuscles(v)
  const none = MUSCLES.filter((m) => v.rows[m].total === 0)
  const levels = useMemo(() => Object.fromEntries(MUSCLES.map((m) => [m, v.rows[m].heat])) as Record<Muscle, HeatLevel>, [v])
  const periodText = volumePeriodText(v)
  const sel = selected ? v.rows[selected] : null
  const b = v.balance

  return (
    <Card className="space-y-3">
      <Explain
        heading
        title="Músculos"
        className="-mt-2 font-bold"
        text={{
          what: 'Quantas séries por semana cada grupo muscular recebeu, no desenho do corpo e na lista com os números.',
          how: (
            <ul className="list-disc space-y-1 pl-5">
              <li>Cada série feita conta 1 para o músculo principal do exercício e 0,5 para os secundários (Rotina › Biblioteca).</li>
              <li>Myo-Reps: ativação = 1 e cada 2 mini-séries = 1. Cluster: a série conta quando você a fecha. Aquecimento e isometria não contam.</li>
              <li>Cores por faixas fixas de séries por semana, iguais em todo período: 0 · menos de 6 (pouco) · 6 a 9 (moderado) · 10 a 14 e 15 a 20 (faixa comum, 10 a 20) · mais de 20 (acima da faixa comum, listrado).</li>
            </ul>
          ),
          period: `${periodText}. Semana = os últimos 7 dias. Mês, Ano e Tudo usam semanas completas, de segunda a domingo (a semana em andamento fica de fora até acabar), e semanas sem nenhum treino (afastamento, viagem) não puxam a média para baixo.`,
          note: 'As faixas descrevem quantidade, não são meta: músculo sem séries pode ser escolha sua. Mais volume não significa automaticamente mais resultado. Base: Schoenfeld, Ogborn e Krieger (2017); Baz-Valle e outros (2022).',
        }}
      >
        Músculos
      </Explain>
      <Segmented options={PERIODS} value={period} onChange={(p) => { setPeriod(p); setSelected(null) }} />
      <p className="text-caption text-subtle">{periodText}</p>

      {v.weeksUsed === 0 ? (
        <p className="text-footnote text-muted">
          {period === 'week' ? 'Nenhum treino finalizado nos últimos 7 dias.' : 'Nenhuma semana completa com treino neste período. A semana em andamento aparece em Semana.'}
        </p>
      ) : (
        <>
          <div>
            <BodyMap
              levels={levels}
              selected={selected}
              onSelect={(m) => setSelected((cur) => (cur === m ? null : m))}
              label={`Mapa muscular, ${periodText}: ${volumeSummary(v)}`}
              className="mx-auto max-w-[400px]"
            />
            <div className="mx-auto grid max-w-[400px] grid-cols-2 text-center text-caption font-semibold uppercase tracking-wider text-subtle" aria-hidden="true">
              <span>Frente</span>
              <span>Costas</span>
            </div>
            <div className="mt-2 flex flex-wrap justify-center gap-x-3 gap-y-1 text-caption text-muted" aria-hidden="true">
              {HEAT_LEGEND.map((l) => (
                <span key={l.level} className="flex items-center gap-1">
                  <span className="relative h-3 w-3 overflow-hidden rounded-[3px]" style={{ background: `var(--color-heat-${l.level})` }}>
                    {l.level === 5 && <span className="absolute inset-0 bg-[repeating-linear-gradient(45deg,transparent_0_2px,var(--color-surface)_2px_3.5px)] opacity-60" />}
                  </span>
                  {l.label}
                </span>
              ))}
            </div>
          </div>

          {sel && (
            <div className="flex items-center gap-2 rounded-control bg-surface-2 py-1 pl-3 pr-1" aria-live="polite">
              <p className="min-w-0 flex-1 text-footnote">
                <b>{MUSCLE_LABEL[sel.muscle]}</b> · {sel.total ? `${sets(sel.perWeek)} séries/sem, ${VOLUME_LEVEL_LABEL[sel.level]}` : 'sem séries no período'}
              </p>
              <button type="button" aria-haspopup="dialog" onClick={() => setOpen(sel.muscle)} className="min-h-11 shrink-0 rounded-control px-3 text-footnote font-semibold text-accent-fg active:bg-surface-3">
                Ver detalhe
              </button>
            </div>
          )}

          <div>
            <div className="flex items-baseline justify-between px-1 pb-1 text-caption text-subtle" aria-hidden="true">
              <span>Toque para ver o detalhe</span>
              <span>séries/sem</span>
            </div>
            <ul className="divide-y divide-line">
              {ranked.map((r) => (
                <MuscleLine key={r.muscle} row={r} selected={selected === r.muscle} onOpen={() => { setSelected(r.muscle); setOpen(r.muscle) }} />
              ))}
            </ul>
            {none.length > 0 && (
              <p className="mt-2 px-1 text-caption text-muted">Sem séries no período: {none.map((m) => MUSCLE_LABEL[m]).join(', ')}</p>
            )}
          </div>

          <div className="space-y-1 border-t border-line pt-3">
            <Explain
              title="Equilíbrio"
              className="text-footnote font-bold text-soft"
              text={{
                what: 'Séries por semana de cada lado, contando só o músculo principal de cada exercício (sem os secundários, para não contar a mesma série duas vezes).',
                how: (
                  <ul className="list-disc space-y-1 pl-5">
                    <li><b>Empurrar × puxar</b>: pelo padrão de movimento do exercício (Rotina › Biblioteca). Exercícios de perna, panturrilha e abdômen ficam de fora.</li>
                    <li><b>Superior × inferior</b>: peito, costas, ombros, bíceps e tríceps × quadríceps, posterior de coxa, glúteos e panturrilha. Abdômen fica de fora.</li>
                    <li><b>Frente × trás</b>: peito, bíceps, quadríceps, abdômen e ombro de empurrar × costas, tríceps, posterior de coxa, glúteos, panturrilha e ombro de puxar (crucifixo inverso, face pull).</li>
                  </ul>
                ),
                period: periodText,
                note: 'É só informação: não existe uma proporção ideal comprovada, e o app não dá alerta por isso.',
              }}
            >
              Equilíbrio · séries diretas por semana
            </Explain>
            <BalanceLine a="Empurrar" av={b.push} b="Puxar" bv={b.pull} />
            <BalanceLine a="Superior" av={b.upper} b="Inferior" bv={b.lower} />
            <BalanceLine a="Frente" av={b.front} b="Trás" bv={b.back} />
          </div>
        </>
      )}

      {open && createPortal(<MuscleDetailSheet muscle={open} volume={v} onClose={() => setOpen(null)} />, document.body)}
    </Card>
  )
}

function MuscleLine({ row, selected, onOpen }: { row: MuscleRow; selected: boolean; onOpen: () => void }) {
  return (
    <li>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={onOpen}
        className={`relative flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left active:bg-surface-3 ${selected ? 'bg-surface-2' : ''}`}
      >
        {selected && <span className="absolute inset-y-1 left-0 w-1 rounded-full bg-fg" aria-hidden="true" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-body">{MUSCLE_LABEL[row.muscle]}</span>
          <span className="block text-caption text-muted">{VOLUME_LEVEL_LABEL[row.level]}</span>
        </span>
        <LevelPlates heat={row.heat} />
        <span className="w-12 shrink-0 text-right text-headline font-bold tabular-nums">{sets(row.perWeek)}</span>
        <span className="sr-only">séries por semana</span>
      </button>
    </li>
  )
}

function BalanceLine({ a, av, b, bv }: { a: string; av: number; b: string; bv: number }) {
  const ratio = balanceRatio(av, bv)
  return (
    <p className="flex items-baseline justify-between gap-2 text-footnote">
      <span>
        {a} <b className="tabular-nums">{sets(av)}</b> · {b} <b className="tabular-nums">{sets(bv)}</b>
      </span>
      {ratio && <span className="shrink-0 tabular-nums text-muted">{ratio}</span>}
    </p>
  )
}
