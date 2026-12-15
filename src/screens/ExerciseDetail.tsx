import { useMemo, type ReactNode } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { Card } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { LineChart } from '../components/LineChart'
import { SignalChip } from '../components/SignalChip'
import { Explain, InfoDot, type ExplainText } from '../components/Explain'
import { BREAK_DAYS, STAGNATION_SESSIONS, adviceFor, comebacks, compare, entriesFor, progressState, recordsOf, type Comeback, type Entry } from '../domain/signals'
import { suggestContext, suggestLoad } from '../domain/suggest'
import { MUSCLE_LABEL } from '../domain/muscles'
import { restStats } from '../domain/rest'
import { dateLabel, kg, num } from '../lib/format'
import { useNav } from '../nav'
import type { Exercise, TimelineEvent } from '../types'

const short = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const setsText = (e: Entry) => {
  const loads = new Set(e.sets.map((s) => s.load))
  if (loads.size === 1) return `${num(e.sets[0].load)} kg × ${e.sets.map((s) => s.reps).join(', ')}`
  return e.sets.map((s) => `${num(s.load)}×${s.reps}`).join(', ')
}

/** Meta de progressão do exercício, em palavras (só explicação: a regra está em lib/progress.ts). */
function goalText(def: Exercise): string {
  switch (def.type) {
    case 'cluster':
      return `todos os miniblocos (${def.miniBlocks.join('+')}) nas ${def.sets} séries, com RIR ≥ ${def.minRir}`
    case 'myo':
      return `${def.repMax} reps na ativação + ${def.miniSets} minis de ${def.miniReps}`
    default:
      return `${def.repMax} reps em todas as ${def.sets} séries`
  }
}

/** "28 dias sem este exercício" ou "a lesão (Dor no ombro)". */
const afterWhat = (c: Comeback) => (c.gapDays >= BREAK_DAYS || !c.injury ? `${c.gapDays} dias sem este exercício` : `a lesão (${c.injury.title})`)

/** Uma linha do histórico: um treino, ou um marco entre treinos (pausa, lesão). */
type HistoryItem =
  | { kind: 'entry'; entry: Entry; back?: Comeback }
  | { kind: 'break'; from: number; to: number; days: number }
  | { kind: 'injury'; event: TimelineEvent }

export function ExerciseDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const { sessions, library, events, workouts, meta } = state
  const info = library.find((e) => e.id === id)
  const entries = useMemo(() => entriesFor(sessions, id), [sessions, id])
  const backs = useMemo(() => comebacks(entries, events), [entries, events])
  const prog = useMemo(() => progressState(entries, events), [entries, events])
  const records = useMemo(() => recordsOf(entries), [entries])
  const rest = useMemo(() => restStats(sessions, id), [sessions, id])
  const injuries = useMemo(() => events.filter((e) => e.kind === 'injury'), [events])
  const name = info?.name ?? entries[entries.length - 1]?.log.def.name ?? 'Exercício'
  const last = entries[entries.length - 1]
  const prev = entries[entries.length - 2]
  const cmp = last ? compare(last, prev) : null
  const lastIsBack = !!prog.comeback && prog.comeback.index === entries.length - 1
  // prescrição atual da ficha (ou a do último treino, se saiu da ficha)
  const def = useMemo(
    () => workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises)).find((e) => e.id === id) ?? last?.log.def,
    [workouts, id, last],
  )
  const suggestion = useMemo(
    () => (def ? suggestLoad(def, suggestContext({ sessions, library, events, meta }, now)) : null),
    [def, sessions, library, events, meta, now],
  )
  const advice = adviceFor(prog)
  const trend = last && (last.log.def.type === 'cluster' || last.log.def.type === 'myo')
  const noLoad = !def || def.type === 'isometric' || def.equipment === 'bodyweight'

  const chart = useMemo(() => {
    const pts = entries.slice(-24)
    if (pts.length < 2) return null
    const breaks = backs.filter((b) => b.gapDays >= BREAK_DAYS).map((b) => ({ from: b.prevTs, to: b.ts, label: `pausa ${b.gapDays} d` }))
    const markers = injuries.flatMap((e) => [{ ts: e.date, label: 'lesão' }, ...(e.clearedAt ? [{ ts: e.clearedAt, label: 'liberado' }] : [])])
    const first = pts[0]
    const end = pts[pts.length - 1]
    const label =
      `Evolução de ${short(first.ts)} a ${short(end.ts)}: carga máxima de ${num(first.maxLoad)} para ${num(end.maxLoad)} kg` +
      (records.maxLoad ? `; recorde ${num(records.maxLoad.value)} kg` : '') +
      breaks.map((b) => `; pausa de ${b.label.replace('pausa ', '').replace(' d', ' dias')} (${short(b.from)}–${short(b.to)})`).join('')
    return { points: pts.map((e) => ({ ts: e.ts, maxLoad: e.maxLoad, e1rm: e.bestE1rm })), breaks, markers, label }
  }, [entries, backs, injuries, records])

  const history = useMemo(() => {
    const items: HistoryItem[] = []
    const backAt = new Map(backs.map((b) => [b.index, b]))
    const lastTs = entries[entries.length - 1]?.ts ?? 0
    // lesão depois do último treino deste exercício: aparece no topo
    for (const e of injuries) if (e.date > lastTs) items.push({ kind: 'injury', event: e })
    for (let i = entries.length - 1; i >= 0; i--) {
      const b = backAt.get(i)
      items.push({ kind: 'entry', entry: entries[i], back: b })
      if (!b) continue
      for (const e of injuries) if (e.date > b.prevTs && e.date <= b.ts) items.push({ kind: 'injury', event: e })
      if (b.gapDays >= BREAK_DAYS) items.push({ kind: 'break', from: b.prevTs, to: b.ts, days: b.gapDays })
    }
    return items
  }, [entries, backs, injuries])

  const tile = (key: string, label: string, value: ReactNode, sub: ReactNode, text: ExplainText) => (
    <Explain key={key} title={label} text={text} icon={false} className="rounded-2xl bg-neutral-900 p-3 ring-1 ring-white/5">
      <span className="block text-xs text-neutral-400">{label}<InfoDot /></span>
      <span className="block text-lg font-bold tabular-nums">{value}</span>
      {sub && <span className="block text-xs text-neutral-500">{sub}</span>}
    </Explain>
  )
  const loadKind = info?.perSide ? 'Carga de um halter (a que você anota).' : 'Carga total (a que você anota).'

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title={name} back={onBack} />
      {info && (
        <p className="-mt-2 text-sm text-neutral-400">
          {MUSCLE_LABEL[info.muscle]}
          {info.secondary.length > 0 && ` · ${info.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}`}
          {info.perSide && ' · carga por lado'}
        </p>
      )}

      {!last ? (
        <Card>
          <p className="text-neutral-300">Ainda sem registros.</p>
          <p className="mt-1 text-sm text-neutral-500">Depois do primeiro treino com este exercício, aparecem aqui a comparação, os recordes e o gráfico.</p>
        </Card>
      ) : (
        <>
          <Card className="space-y-3">
            <div className="-mt-2 flex items-center justify-between gap-2">
              <Explain
                heading
                title="Anterior × último"
                className="font-bold"
                text={{
                  what: 'Compara o último treino deste exercício com o anterior.',
                  how: 'Primeiro a maior carga; se for a mesma, as reps feitas com essa carga. Subir carga conta mais que subir reps.',
                  note: lastIsBack ? `O último treino foi o primeiro depois de ${afterWhat(prog.comeback!)}: uma queda é esperada e não é regressão.` : undefined,
                }}
              >
                Anterior × último
              </Explain>
              {cmp && <SignalChip signal={cmp.signal} stagnant={prog.stagnant} returningPct={prog.returning?.pct} />}
            </div>
            <div className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1.5 text-[15px] tabular-nums">
              {prev && (
                <>
                  <span className="text-neutral-500">{short(prev.ts)}</span>
                  <span className="text-neutral-300">{setsText(prev)}</span>
                </>
              )}
              <span className="text-neutral-500">{short(last.ts)}</span>
              <span className="font-semibold">{setsText(last)}</span>
            </div>
            {cmp && (
              <p className="text-sm text-neutral-400">
                {cmp.detail}
                {lastIsBack && ` · primeiro treino depois de ${afterWhat(prog.comeback!)}`}
              </p>
            )}
          </Card>

          {(!noLoad || advice) && (
            <Card className="space-y-2 ring-amber-400/30">
              <Explain
                heading
                title="Próximo treino"
                className="-mt-2 font-bold text-amber-300"
                text={{
                  what: 'Com quanto começar este exercício na próxima vez. É a mesma sugestão que aparece como botão durante o treino.',
                  how: def && !noLoad
                    ? `Quando você bate a meta (${goalText(def)}), sugere a carga da última vez + ${num(def.increment)} kg. Voltando de afastamento ou num exercício novo, a sugestão parte do seu histórico com um desconto. O motivo aparece logo abaixo da carga.`
                    : 'Este exercício não tem sugestão de carga.',
                  note: 'Nada é alterado sozinho: a carga só muda se você tocar no botão durante o treino.',
                }}
              >
                Próximo treino
              </Explain>
              {suggestion ? (
                <div>
                  <p className="text-2xl font-black tabular-nums">{kg(suggestion.load)}{suggestion.weak && <span className="ml-2 text-sm font-semibold text-neutral-400">estimativa</span>}</p>
                  <p className="text-sm text-neutral-300">{suggestion.reason}</p>
                  {suggestion.pr && <p className="text-sm text-neutral-400">Seu recorde: {num(suggestion.pr.load)} kg × {suggestion.pr.reps}</p>}
                  {suggestion.warning && <p className="text-sm text-amber-200">{suggestion.warning}</p>}
                </div>
              ) : (
                def && !noLoad && (
                  <p className="text-sm text-neutral-300">
                    Sem mudança de carga: repita {kg(last.maxLoad)} até bater a meta ({goalText(def)}).
                  </p>
                )
              )}
              {advice && <p className="text-sm text-neutral-300">{advice}</p>}
              <p className="text-xs text-neutral-500">Nada é alterado sozinho. Você decide no próximo treino.</p>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-2">
            {tile('max', 'Maior carga', records.maxLoad ? kg(records.maxLoad.value) : '–', records.maxLoad && short(records.maxLoad.ts), {
              what: 'O seu recorde de carga: a maior carga já usada numa série feita deste exercício.',
              how: `${loadKind} Só séries marcadas como feitas contam. Um afastamento nunca baixa nem apaga o recorde.`,
              period: records.maxLoad ? `Todo o histórico · batido em ${short(records.maxLoad.ts)}.` : 'Todo o histórico.',
            })}
            {tile('rm', 'Melhor 1RM est.', records.bestE1rm ? kg(records.bestE1rm.value) : '–', records.bestE1rm && short(records.bestE1rm.ts), {
              what: 'Quanto você levantaria uma única vez, estimado a partir da sua melhor série. Serve para comparar séries com cargas e reps diferentes.',
              how: 'Fórmula de Epley: carga × (1 + reps ÷ 30), na melhor série do treino. No Myo-Reps, só a série de ativação conta.',
              period: records.bestE1rm ? `Todo o histórico · em ${short(records.bestE1rm.ts)}.` : 'Todo o histórico.',
              note: trend ? 'Em Cluster e Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.' : undefined,
            })}
            {tile(
              'reps',
              'Mais reps na maior carga',
              records.mostRepsAtMax ? `${records.mostRepsAtMax.reps} × ${num(records.mostRepsAtMax.load)} kg` : '–',
              records.mostRepsAtMax && short(records.mostRepsAtMax.ts),
              {
                what: 'O máximo de repetições numa única série feita com a sua maior carga.',
                how: 'Entre todas as séries com a maior carga já usada, a que teve mais reps. No Cluster, soma dos miniblocos da série.',
                period: 'Todo o histórico.',
              },
            )}
            {prog.returning
              ? tile('since', 'Voltando de afastamento', `${prog.returning.pct}% do recorde`, `${prog.returning.sessions} treino${prog.returning.sessions > 1 ? 's' : ''} desde ${short(prog.comeback!.ts)}`, {
                  what: 'Quanto do seu nível de antes da pausa você já recuperou.',
                  how: `Melhor 1RM estimado desde a volta (${kg(prog.returning.bestE1rm)}) ÷ melhor antes da pausa (${kg(prog.returning.prE1rm)}). Conta como pausa ficar ${BREAK_DAYS}+ dias sem o exercício, ou uma lesão registrada na Jornada.`,
                  period: `Desde a volta em ${short(prog.comeback!.ts)}, depois de ${afterWhat(prog.comeback!)}.`,
                  note: 'Enquanto você volta, o exercício não conta como estagnado. O recorde continua valendo.',
                })
              : tile('since', 'Sessões sem melhorar', String(prog.sincePR), prog.comeback ? `desde a volta em ${short(prog.comeback.ts)}` : prog.stagnant ? 'estagnado' : null, {
                  what: `Quantos treinos seguidos sem superar a sua melhor marca (1RM estimado). Com ${STAGNATION_SESSIONS} ou mais, o exercício aparece como estagnado.`,
                  how: `0 = o último treino foi a melhor marca. Depois de um afastamento (${BREAK_DAYS}+ dias sem o exercício) ou de uma lesão registrada na Jornada, a contagem recomeça e vale a melhor marca desde a volta.`,
                  period: prog.comeback ? `Desde a volta em ${short(prog.comeback.ts)}.` : 'Todo o histórico.',
                })}
          </div>

          {chart && (
            <Card>
              <Explain
                heading
                title="Evolução"
                className="-mt-2 font-bold"
                text={{
                  what: 'A maior carga de cada treino (linha verde) e o 1RM estimado (linha amarela tracejada).',
                  how: `O eixo do tempo segue as datas: uma pausa aparece como um vão com faixa cinza, ligado por pontinhos. A linha clara pontilhada é o seu recorde de carga. Lesões registradas na Jornada aparecem como linha vermelha.`,
                  period: `Últimos ${chart.points.length} treinos com este exercício.`,
                  note: trend ? 'Em Cluster e Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.' : undefined,
                }}
              >
                Evolução
              </Explain>
              <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-hidden="true">
                <span className="font-semibold text-emerald-400">━ Carga máxima</span>
                <span className="font-semibold text-amber-300">┅ 1RM estimado</span>
                <span className="text-neutral-300">┄ recorde</span>
                {chart.breaks.length > 0 && <span className="text-neutral-400"><span className="mr-1 inline-block h-3 w-3 translate-y-0.5 rounded-sm bg-white/15" />pausa</span>}
              </div>
              <LineChart points={chart.points} breaks={chart.breaks} markers={chart.markers} record={records.maxLoad?.value} label={chart.label} />
            </Card>
          )}

          {rest && (
            <Explain
              title="Descanso real"
              className="w-full px-1 text-sm text-neutral-400"
              text={{
                what: 'Quanto você realmente descansa entre as séries deste exercício, comparado com o descanso planejado na ficha.',
                how: 'Diferença entre os horários em que você marcou uma série e a seguinte. Ficam de fora intervalos menores que 20 s ou maiores que 10 min (toques acidentais e pausas longas) e o Myo-Reps.',
                period: `Últimos treinos com este exercício: ${rest.samples} pausas.`,
              }}
            >
              Descanso real médio: <b className="text-white">{rest.avg}s</b> (planejado {rest.planned}s, últimas {rest.samples} pausas)
            </Explain>
          )}

          <Card className="!p-0">
            <div className="px-4 pt-2">
              <Explain
                heading
                title="Histórico"
                className="font-bold"
                text={{
                  what: 'Cada linha é um treino com este exercício. Toque nela para abrir o treino.',
                  how: 'Carga × reps de cada série feita e o RIR da última série. À direita, o 1RM estimado daquele dia. Pausas de 14+ dias e lesões da Jornada aparecem entre os treinos.',
                  period: 'Todo o histórico, do mais recente para o mais antigo.',
                }}
              >
                Histórico
              </Explain>
            </div>
            <div className="divide-y divide-white/5">
              {history.map((it) => {
                if (it.kind === 'break') {
                  return (
                    <p key={`b-${it.from}`} className="bg-white/[0.03] px-4 py-2.5 text-sm text-sky-300">
                      <span aria-hidden="true">⏸ </span>Pausa de {it.days} dias sem este exercício ({short(it.from)}–{short(it.to)})
                    </p>
                  )
                }
                if (it.kind === 'injury') {
                  return (
                    <p key={`i-${it.event.id}`} className="bg-red-500/5 px-4 py-2.5 text-sm text-red-200">
                      <span aria-hidden="true">✚ </span>Lesão: {it.event.title} ({short(it.event.date)}{it.event.clearedAt ? `, liberado em ${short(it.event.clearedAt)}` : ''})
                    </p>
                  )
                }
                const e = it.entry
                return (
                  <button key={e.sessionId} onClick={() => nav.openSession(e.sessionId)} className="block w-full px-4 py-3 text-left active:bg-white/5">
                    <span className="flex justify-between gap-2 text-sm">
                      <span className="text-neutral-400">{dateLabel(e.ts)}</span>
                      <span className="tabular-nums text-amber-300"><span className="text-xs text-neutral-500">1RM est. </span>{kg(e.bestE1rm)}</span>
                    </span>
                    <span className="block text-[15px] tabular-nums">{setsText(e)}{e.log.rir != null && <span className="text-neutral-500"> · RIR {e.log.rir === 3 ? '3+' : e.log.rir}</span>}</span>
                    {it.back && <span className="block text-xs text-sky-300">↺ primeiro treino depois {it.back.gapDays >= BREAK_DAYS ? 'da pausa' : 'da lesão'}</span>}
                    {(e.log.tags?.length || e.log.substitutedFrom) && (
                      <span className="block text-xs text-neutral-500">
                        {e.log.substitutedFrom && `no lugar de ${e.log.substitutedFrom.name}`}
                        {e.log.tags?.length ? ` ${e.log.tags.join(' · ')}` : ''}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </Card>
        </>
      )}
    </div>
  )
}
