import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { Card } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { LineChart } from '../components/LineChart'
import { SignalChip } from '../components/SignalChip'
import { Explain, InfoDot, type ExplainText } from '../components/Explain'
import { BREAK_DAYS, STAGNATION_SESSIONS, adviceFor, comebacks, compare, entriesFor, progressState, type Comeback, type Entry } from '../domain/signals'
import { exerciseLogs, exerciseRecords, isCelebrated, logSetsText, recordChange, volumeOf, type ExerciseLogItem } from '../domain/records'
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
  | { kind: 'entry'; item: ExerciseLogItem; entry?: Entry; back?: Comeback }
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
  // recordes e histórico completo (inclui isometria, peso do corpo sem carga e aquecimento)
  const rec = useMemo(() => exerciseRecords(sessions, id), [sessions, id])
  const logs = useMemo(() => exerciseLogs(sessions, id), [sessions, id])
  const [allRecords, setAllRecords] = useState(false)
  const rest = useMemo(() => restStats(sessions, id), [sessions, id])
  const injuries = useMemo(() => events.filter((e) => e.kind === 'injury'), [events])
  const name = info?.name ?? logs[logs.length - 1]?.log.def.name ?? 'Exercício'
  const last = entries[entries.length - 1]
  const prev = entries[entries.length - 2]
  const cmp = last ? compare(last, prev) : null
  const lastIsBack = !!prog.comeback && prog.comeback.index === entries.length - 1
  // prescrição atual da ficha (ou a do último treino, se saiu da ficha)
  const def = useMemo(
    () => workouts.flatMap((w) => w.blocks.flatMap((b) => b.exercises)).find((e) => e.id === id) ?? logs[logs.length - 1]?.log.def,
    [workouts, id, logs],
  )
  const suggestion = useMemo(
    () => (def ? suggestLoad(def, suggestContext({ sessions, library, events, meta }, now)) : null),
    [def, sessions, library, events, meta, now],
  )
  const advice = adviceFor(prog)
  const trend = last && (last.log.def.type === 'cluster' || last.log.def.type === 'myo')
  const noLoad = !def || def.type === 'isometric' || def.equipment === 'bodyweight'
  // 1RM e "melhor série por carga" da família da prescrição atual: Cluster só se compara com Cluster
  const family = def?.type === 'cluster' ? 'cluster' : 'normal'
  const otherFamily = family === 'cluster' ? 'normal' : 'cluster'
  const bestRm = rec?.bestE1rm[family]
  const otherRm = rec?.bestE1rm[otherFamily]
  const byLoad = (rec?.byLoad[family] ?? []).slice(0, 6)
  const recordEvents = useMemo(() => [...(rec?.events ?? [])].reverse(), [rec])
  const maxLoad = rec?.maxLoad
  const lastLog = logs[logs.length - 1]
  const prevLog = logs[logs.length - 2]

  const chart = useMemo(() => {
    const pts = entries.slice(-24)
    if (pts.length < 2) return null
    const breaks = backs.filter((b) => b.gapDays >= BREAK_DAYS).map((b) => ({ from: b.prevTs, to: b.ts, label: `pausa ${b.gapDays} d` }))
    const markers = injuries.flatMap((e) => [{ ts: e.date, label: 'lesão' }, ...(e.clearedAt ? [{ ts: e.clearedAt, label: 'liberado' }] : [])])
    const first = pts[0]
    const end = pts[pts.length - 1]
    const label =
      `Evolução de ${short(first.ts)} a ${short(end.ts)}: carga máxima de ${num(first.maxLoad)} para ${num(end.maxLoad)} kg` +
      (maxLoad ? `; recorde ${num(maxLoad.value)} kg` : '') +
      breaks.map((b) => `; pausa de ${b.label.replace('pausa ', '').replace(' d', ' dias')} (${short(b.from)}–${short(b.to)})`).join('')
    return { points: pts.map((e) => ({ ts: e.ts, maxLoad: e.maxLoad, e1rm: e.bestE1rm })), breaks, markers, label }
  }, [entries, backs, injuries, maxLoad])

  const history = useMemo(() => {
    const items: HistoryItem[] = []
    // pausas e 1RM vêm do histórico com carga; a lista mostra todos os treinos (isometria e sem carga também)
    const backAt = new Map(backs.map((b) => [b.ts, b]))
    const entryAt = new Map<string, Entry>()
    for (const e of entries) if (!entryAt.has(e.sessionId)) entryAt.set(e.sessionId, e)
    const lastTs = logs[logs.length - 1]?.ts ?? 0
    // lesão depois do último treino deste exercício: aparece no topo
    for (const e of injuries) if (e.date > lastTs) items.push({ kind: 'injury', event: e })
    for (let i = logs.length - 1; i >= 0; i--) {
      const it = logs[i]
      const b = it.warmup ? undefined : backAt.get(it.ts)
      if (b) backAt.delete(it.ts)
      items.push({ kind: 'entry', item: it, entry: it.warmup ? undefined : entryAt.get(it.sessionId), back: b })
      if (!b) continue
      for (const e of injuries) if (e.date > b.prevTs && e.date <= b.ts) items.push({ kind: 'injury', event: e })
      if (b.gapDays >= BREAK_DAYS) items.push({ kind: 'break', from: b.prevTs, to: b.ts, days: b.gapDays })
    }
    return items
  }, [entries, logs, backs, injuries])

  const tile = (key: string, label: string, value: ReactNode, sub: ReactNode, text: ExplainText) => (
    <Explain key={key} title={label} text={text} icon={false} className="rounded-card bg-surface p-3 ring-1 ring-line">
      <span className="block text-caption text-muted">{label}<InfoDot /></span>
      <span className="block text-lg font-bold tabular-nums">{value}</span>
      {sub && <span className="block text-caption text-subtle">{sub}</span>}
    </Explain>
  )
  const loadKind = info?.perSide ? 'Carga de um halter (a que você anota).' : 'Carga total (a que você anota).'
  const perHalter = info?.perSide ? ' por halter' : ''
  const loadLabel = (load: number) => (load > 0 ? kg(load) : 'peso do corpo')

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title={name} back={onBack} />
      {info && (
        <p className="-mt-2 text-footnote text-muted">
          {MUSCLE_LABEL[info.muscle]}
          {info.secondary.length > 0 && ` · ${info.secondary.map((m) => MUSCLE_LABEL[m]).join(', ')}`}
          {info.perSide && ' · carga por lado'}
        </p>
      )}

      {!lastLog ? (
        <Card>
          <p className="text-soft">Ainda sem registros.</p>
          <p className="mt-1 text-footnote text-subtle">Depois do primeiro treino com este exercício, aparecem aqui a comparação, os recordes e o gráfico.</p>
        </Card>
      ) : (
        <>
          {!last ? (
            <Card className="space-y-3">
              <Explain
                heading
                title="Último treino"
                className="-mt-2 font-bold"
                text={{
                  what: 'As séries feitas nos dois últimos treinos com este exercício.',
                  how: def?.type === 'isometric'
                    ? 'Na isometria, o app guarda que a série foi feita com o tempo da ficha (não o tempo que você aguentou).'
                    : 'Sem carga anotada, conta como peso do corpo: o que importa são as reps.',
                }}
              >
                Último treino
              </Explain>
              <div className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1.5 text-[15px] tabular-nums">
                {prevLog && (
                  <>
                    <span className="text-subtle">{short(prevLog.ts)}</span>
                    <span className="text-soft">{logSetsText(prevLog.log)}{prevLog.warmup && <span className="text-subtle"> · aquec.</span>}</span>
                  </>
                )}
                <span className="text-subtle">{short(lastLog.ts)}</span>
                <span className="font-semibold">{logSetsText(lastLog.log)}{lastLog.warmup && <span className="font-normal text-subtle"> · aquec.</span>}</span>
              </div>
            </Card>
          ) : (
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
                  <span className="text-subtle">{short(prev.ts)}</span>
                  <span className="text-soft">{setsText(prev)}</span>
                </>
              )}
              <span className="text-subtle">{short(last.ts)}</span>
              <span className="font-semibold">{setsText(last)}</span>
            </div>
            {cmp && (
              <p className="text-footnote text-muted">
                {cmp.detail}
                {lastIsBack && ` · primeiro treino depois de ${afterWhat(prog.comeback!)}`}
              </p>
            )}
          </Card>
          )}

          {(!noLoad || advice) && (
            <Card className="space-y-2 ring-warning/30">
              <Explain
                heading
                title="Próximo treino"
                className="-mt-2 font-bold text-warning-fg"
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
                  <p className="text-2xl font-black tabular-nums">{kg(suggestion.load)}{suggestion.weak && <span className="ml-2 text-footnote font-semibold text-muted">estimativa</span>}</p>
                  <p className="text-footnote text-soft">{suggestion.reason}</p>
                  {suggestion.pr && <p className="text-footnote text-muted">Seu recorde: {num(suggestion.pr.load)} kg × {suggestion.pr.reps}</p>}
                  {suggestion.warning && <p className="text-footnote text-warning-fg">{suggestion.warning}</p>}
                </div>
              ) : (
                def && !noLoad && last && (
                  <p className="text-footnote text-soft">
                    Sem mudança de carga: repita {kg(last.maxLoad)} até bater a meta ({goalText(def)}).
                  </p>
                )
              )}
              {advice && <p className="text-footnote text-soft">{advice}</p>}
              <p className="text-caption text-subtle">Nada é alterado sozinho. Você decide no próximo treino.</p>
            </Card>
          )}

          <div className="grid grid-cols-2 gap-2">
            {maxLoad &&
              tile('max', `Maior carga${perHalter}`, kg(maxLoad.value), `× ${maxLoad.reps} · ${short(maxLoad.ts)}`, {
                what: 'O seu recorde de carga: a maior carga já usada numa série feita deste exercício, e o máximo de reps que você fez com ela.',
                how: `${loadKind} Só séries marcadas como feitas contam; aquecimento não conta. Um afastamento nunca baixa nem apaga o recorde.`,
                period: `Todo o histórico · data da melhor série com essa carga: ${short(maxLoad.ts)}.`,
              })}
            {!rec?.bodyweight && (bestRm || otherRm) &&
              tile('rm', `Melhor 1RM est.${perHalter}`, bestRm ? kg(bestRm.value) : '–', bestRm && `${num(bestRm.load)} kg × ${bestRm.reps} · ${short(bestRm.ts)}`, {
                what: 'Quanto você levantaria uma única vez, estimado a partir da sua melhor série. Serve para comparar séries com cargas e reps diferentes.',
                how: 'Fórmula de Epley: carga × (1 + reps ÷ 30), na melhor série. No Myo-Reps, só a série de ativação conta. Acima de ~12 reps a estimativa fica fraca.',
                period: bestRm ? `Todo o histórico · em ${short(bestRm.ts)}.` : 'Todo o histórico.',
                note: [
                  family === 'cluster'
                    ? 'No Cluster as reps dos miniblocos são somadas, então o 1RM serve como tendência. Ele só se compara com outros treinos em Cluster.'
                    : trend ? 'No Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.' : '',
                  otherRm ? `Nos treinos em ${otherFamily === 'cluster' ? 'Cluster' : 'outro formato'}, o melhor foi ${kg(otherRm.value)} (${short(otherRm.ts)}). Os dois não se misturam, para não dar recorde falso quando o formato muda.` : '',
                ].filter(Boolean).join(' ') || undefined,
              })}
            {maxLoad &&
              tile('reps', `Reps em ${num(maxLoad.value)} kg`, String(maxLoad.reps), short(maxLoad.ts), {
                what: 'O máximo de repetições numa única série feita com a sua maior carga.',
                how: 'Entre todas as séries com a maior carga já usada, a que teve mais reps. No Cluster, soma dos miniblocos da série.',
                period: 'Todo o histórico.',
              })}
            {rec?.bodyweight && rec.mostReps &&
              tile('most', 'Mais reps numa série', rec.mostReps.load > 0 ? `${rec.mostReps.reps} × ${num(rec.mostReps.load)} kg` : `${rec.mostReps.reps} reps`, short(rec.mostReps.ts), {
                what: 'O seu recorde de reps numa única série deste exercício.',
                how: 'Série sem carga anotada conta como peso do corpo. Com lastro, a carga anotada vale e conta como recorde de carga. Peso do corpo não tem 1RM estimado. Aquecimento não conta.',
                period: 'Todo o histórico.',
              })}
            {rec?.longestHold &&
              tile('hold', 'Maior duração completada', `${rec.longestHold.value} s`, short(rec.longestHold.ts), {
                what: 'A maior duração de isometria que você completou numa série.',
                how: 'O app guarda que a série foi feita com o tempo da ficha, não o tempo que você realmente aguentou. Por isso aparece só aqui, sem comemoração. Aquecimento não conta.',
                period: 'Todo o histórico.',
              })}
            {rec?.volume &&
              tile('vol', 'Maior volume num treino', `${volumeOf(rec.volume.value, !!info?.perSide).toLocaleString('pt-BR')} kg`, short(rec.volume.ts), {
                what: 'O maior volume (carga × reps, todas as séries) deste exercício num treino.',
                how: `${info?.perSide ? 'Carga de um lado (halter) conta em dobro, como no volume do treino. ' : ''}Aquecimento não conta. Não é comemorado: sobe só por fazer mais séries.`,
                period: `Todo o histórico · em ${short(rec.volume.ts)}.`,
              })}
            {last &&
              (prog.returning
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
                }))}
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
              <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote" aria-hidden="true">
                <span className="font-semibold text-accent-fg">━ Carga máxima</span>
                <span className="font-semibold text-warning-fg">┅ 1RM estimado</span>
                <span className="text-soft">┄ recorde</span>
                {chart.breaks.length > 0 && <span className="text-muted"><span className="mr-1 inline-block h-3 w-3 translate-y-0.5 rounded-sm bg-white/15" />pausa</span>}
              </div>
              <LineChart points={chart.points} breaks={chart.breaks} markers={chart.markers} record={maxLoad?.value} label={chart.label} />
            </Card>
          )}

          {byLoad.length > 1 && (
            <Card className="space-y-1">
              <Explain
                heading
                title="Melhor série por carga"
                className="-mt-2 font-bold"
                text={{
                  what: 'Para cada carga que você já usou, o máximo de reps numa série. Mostra onde dá para bater um recorde de reps.',
                  how: `Recorde de reps = uma série com carga e reps que nenhuma série anterior igualou (carga maior ou igual e reps maiores ou iguais). ${family === 'cluster' ? 'Só treinos em Cluster (reps somadas dos miniblocos). ' : ''}${loadKind} Aquecimento e mini-séries do Myo-Reps não contam.`,
                  period: `Todo o histórico · as ${byLoad.length} maiores cargas.`,
                }}
              >
                Melhor série por carga
              </Explain>
              <ul className="divide-y divide-line text-[15px] tabular-nums">
                {byLoad.map((b) => (
                  <li key={b.load} className="flex items-baseline justify-between gap-2 py-1.5">
                    <span className="font-semibold">{loadLabel(b.load)}</span>
                    <span className="flex-1 text-soft">{b.reps} reps</span>
                    <span className="text-footnote text-subtle">{short(b.ts)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {recordEvents.length > 0 && (
            <Card className="space-y-1">
              <Explain
                heading
                title="Histórico de recordes"
                className="-mt-2 font-bold"
                text={{
                  what: 'Cada vez que você bateu um recorde neste exercício, do mais novo para o mais antigo.',
                  how: 'Recorde de carga: maior carga que todas as anteriores. Recorde de reps: mais reps com uma carga do que qualquer série anterior com carga igual ou maior. 1RM est.: melhor série pela fórmula de Epley. Empate não conta, o primeiro treino não conta e aquecimento não conta. No Cluster, reps e 1RM só se comparam com Cluster.',
                  period: 'Todo o histórico.',
                  note: 'Um recorde nunca é rebaixado por pausa, lesão ou sugestão. Só muda se você corrigir ou apagar o treino em que ele foi batido.',
                }}
              >
                Histórico de recordes
              </Explain>
              <ul className="divide-y divide-line text-footnote">
                {(allRecords ? recordEvents : recordEvents.slice(0, 5)).map((e, i) => (
                  <li key={`${e.sessionId}-${e.kind}-${i}`} className="flex gap-3 py-2">
                    <span className="w-11 shrink-0 tabular-nums text-subtle">{short(e.ts)}</span>
                    <span className={`tabular-nums ${isCelebrated(e.kind) ? 'font-semibold text-fg' : 'text-soft'}`}>
                      {isCelebrated(e.kind) && <span aria-hidden="true">★ </span>}
                      {recordChange(e)}
                    </span>
                  </li>
                ))}
              </ul>
              {recordEvents.length > 5 && (
                <button
                  aria-expanded={allRecords}
                  onClick={() => setAllRecords((v) => !v)}
                  className="min-h-11 w-full rounded-control text-footnote font-semibold text-soft ring-1 ring-line-strong active:bg-white/5"
                >
                  {allRecords ? 'Mostrar menos' : `Ver todos (${recordEvents.length})`}
                </button>
              )}
            </Card>
          )}

          {rest && (
            <Explain
              title="Descanso real"
              className="w-full px-1 text-footnote text-muted"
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
                  how: 'Carga × reps de cada série feita e o RIR da última série. À direita, o 1RM estimado daquele dia (exercícios com carga). Isometria mostra o tempo da ficha × séries; peso do corpo, as reps. Treinos em que o exercício foi aquecimento aparecem marcados. Pausas de 14+ dias e lesões da Jornada aparecem entre os treinos.',
                  period: 'Todo o histórico, do mais recente para o mais antigo.',
                }}
              >
                Histórico
              </Explain>
            </div>
            <div className="divide-y divide-line">
              {history.map((it, hi) => {
                if (it.kind === 'break') {
                  return (
                    <p key={`b-${it.from}`} className="bg-white/[0.03] px-4 py-2.5 text-footnote text-info-fg">
                      <span aria-hidden="true">⏸ </span>Pausa de {it.days} dias sem este exercício ({short(it.from)}–{short(it.to)})
                    </p>
                  )
                }
                if (it.kind === 'injury') {
                  return (
                    <p key={`i-${it.event.id}`} className="bg-danger-press/5 px-4 py-2.5 text-footnote text-red-200">
                      <span aria-hidden="true">✚ </span>Lesão: {it.event.title} ({short(it.event.date)}{it.event.clearedAt ? `, liberado em ${short(it.event.clearedAt)}` : ''})
                    </p>
                  )
                }
                const { log, sessionId, ts, warmup } = it.item
                const e = it.entry
                return (
                  <button key={`${sessionId}-${hi}`} onClick={() => nav.openSession(sessionId)} className="block w-full px-4 py-3 text-left active:bg-white/5">
                    <span className="flex justify-between gap-2 text-footnote">
                      <span className="text-muted">{dateLabel(ts)}{warmup && ' · aquecimento'}</span>
                      {e && !rec?.bodyweight && <span className="tabular-nums text-warning-fg"><span className="text-caption text-subtle">1RM est. </span>{kg(e.bestE1rm)}</span>}
                    </span>
                    <span className="block text-[15px] tabular-nums">{e ? setsText(e) : logSetsText(log)}{log.rir != null && <span className="text-subtle"> · RIR {log.rir === 3 ? '3+' : log.rir}</span>}</span>
                    {it.back && <span className="block text-caption text-info-fg">↺ primeiro treino depois {it.back.gapDays >= BREAK_DAYS ? 'da pausa' : 'da lesão'}</span>}
                    {(log.tags?.length || log.substitutedFrom) && (
                      <span className="block text-caption text-subtle">
                        {log.substitutedFrom && `no lugar de ${log.substitutedFrom.name}`}
                        {log.tags?.length ? ` ${log.tags.join(' · ')}` : ''}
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
