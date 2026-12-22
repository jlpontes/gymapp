import { useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useNow } from '../lib/useNow'
import { AnalysisButtons } from '../components/ClaudeButton'
import { canAnalyzeExercise, exerciseCoachContext } from '../domain/coachAnalyses'
import { Card, Segmented } from '../components/ui'
import { PageHeader } from '../components/PageHeader'
import { LineChart } from '../components/LineChart'
import { EffortStrip, VolumeBars } from '../components/ExerciseCharts'
import { SignalChip } from '../components/SignalChip'
import { Explain, InfoDot, type ExplainText } from '../components/Explain'
import { BREAK_DAYS, STAGNATION_SESSIONS, adviceFor, comebacks, compare, entriesFor, progressState, type Comeback, type Entry } from '../domain/signals'
import { exerciseLogs, exerciseRecords, isCelebrated, logSetsText, recordChange, volumeOf, type ExerciseLogItem } from '../domain/records'
import { suggestContext, suggestLoad } from '../domain/suggest'
import { MUSCLE_LABEL } from '../domain/muscles'
import { restStats } from '../domain/rest'
import { TAG_LABEL } from '../domain/tags'
import { STATUS_LABEL, analyzeExercise, volumeSeries, type StatusKind } from '../domain/exerciseAnalysis'
import { effortSpoken, rirLabel } from '../domain/effort'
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

/** Selo do "Como está": sempre símbolo + palavra (nunca só cor). Laranja = atenção (decisão do dono, 22/12/2026). */
const STATUS_CHIP: Record<StatusKind, { icon: string; tone: string }> = {
  subindo: { icon: '▲', tone: 'bg-accent/15 text-accent-fg ring-accent/40' },
  estavel: { icon: '=', tone: 'bg-fg/5 text-soft ring-line-strong' },
  caindo: { icon: '▼', tone: 'bg-warning/15 text-warning-fg ring-warning/40' },
  estagnado: { icon: '◆', tone: 'bg-warning/15 text-warning-fg ring-warning/40' },
  voltando: { icon: '↺', tone: 'bg-info/10 text-info-fg ring-info/30' },
  'poucos-dados': { icon: '…', tone: 'bg-fg/5 text-muted ring-line-strong' },
  'sem-carga': { icon: '◷', tone: 'bg-info/10 text-info-fg ring-info/30' },
}

const signedPct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}%`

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
  const perSide = !!info?.perSide
  const an = useMemo(
    () => analyzeExercise({ sessions, events, exerciseId: id, def, perSide, now, suggestedLoad: suggestion?.load }),
    [sessions, events, id, def, perSide, now, suggestion],
  )
  const volumes = useMemo(() => volumeSeries(logs, perSide), [logs, perSide])
  const [view, setView] = useState<'carga' | 'volume'>('carga')
  const effort = an.effort
  // análise com IA (copiar ou Coach): só com 2 treinos ou mais; o texto é montado no toque
  const canAnalyze = useMemo(() => canAnalyzeExercise(sessions, id), [sessions, id])
  const chip = STATUS_CHIP[an.status.kind]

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
          <Card className="space-y-2">
            <div className="-mt-2 flex items-center justify-between gap-2">
              <Explain
                heading
                title="Como está"
                className="font-bold"
                text={{
                  what: 'Uma frase sobre a direção deste exercício: subindo, estável, caindo, estagnado ou voltando de afastamento.',
                  how: `Primeiro vem "voltando" (depois de ${BREAK_DAYS}+ dias sem o exercício ou de uma lesão, até igualar o recorde ou por 8 treinos). Depois "estagnado" (${STAGNATION_SESSIONS} ou mais treinos seguidos sem superar o melhor 1RM estimado desde a última volta). Se não, a tendência do 1RM estimado: a inclinação das últimas 8 sessões (método de Theil–Sen, que ignora um dia ruim isolado), em % por mês. A partir de +1% = subindo; −1% ou menos = caindo; entre os dois = estável.`,
                  period: 'Últimas 8 sessões desde a última volta. A tendência precisa de 4 sessões cobrindo pelo menos 3 semanas.',
                  note: 'Só explica: não muda a sugestão de carga, o selo nem o recorde.',
                }}
              >
                Como está
              </Explain>
              <span className={`inline-flex shrink-0 rounded-full px-2 py-0.5 text-caption font-bold ring-1 ${chip.tone}`}>
                <span aria-hidden="true">{chip.icon}&nbsp;</span>{STATUS_LABEL[an.status.kind]}
              </span>
            </div>
            <p className="text-body font-semibold text-fg">{an.status.text}</p>
            {an.target && (
              <Explain
                title="Alvo para sair do estagnado"
                className="w-full rounded-control bg-warning/10 p-3 text-footnote text-soft ring-1 ring-warning/30"
                text={{
                  what: 'O que tira o exercício do estagnado, pelas regras de hoje. Não é uma ordem de subir carga.',
                  how: `A meta da ficha na carga atual (${an.target.goal}): batendo a meta, o motor de carga sugere subir, como sempre. E a menor série nessa carga cujo 1RM estimado (Epley) passa a sua melhor marca desde a última volta (${kg(an.target.best)}): isso zera as "sessões sem melhorar".`,
                  period: prog.comeback ? `Melhor marca desde a volta em ${short(prog.comeback.ts)}.` : 'Melhor marca de todo o histórico.',
                }}
              >
                <b className="text-warning-fg"><span aria-hidden="true">◆ </span>Alvo</b> {an.target.text}
              </Explain>
            )}
            {(an.strength || an.volume) && (
              <div className="grid grid-cols-2 gap-2">
                {an.strength &&
                  tile('trend-rm', 'Força (1RM est.)', `${signedPct(an.strength.pctPerMonth)}/mês`, `${an.strength.sessions} sessões · ${num(an.strength.first)} → ${num(an.strength.last)} kg`, {
                    what: 'Quanto o seu 1RM estimado está mudando por mês.',
                    how: 'Inclinação de Theil–Sen (a mediana das inclinações entre todos os pares de treinos) do melhor 1RM estimado de cada treino, dividida pela mediana do período. Uma sessão ruim isolada quase não mexe no resultado.',
                    period: `De ${short(an.strength.from)} a ${short(an.strength.to)} (${an.strength.sessions} sessões desde a última volta).`,
                    note: trend ? 'Em Cluster e Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.' : undefined,
                  })}
                {an.volume &&
                  tile('trend-vol', 'Volume por treino', `${signedPct(an.volume.pctPerMonth)}/mês`, `${an.volume.sessions} sessões · último ${num(an.volume.last)} kg`, {
                    what: 'Quanto o volume deste exercício (carga × reps de todas as séries) está mudando por mês.',
                    how: `Mesma conta da força, com o volume de cada treino.${perSide ? ' Halter conta em dobro, como no volume do treino.' : ''} Aquecimento não conta. O volume sobe também só por fazer mais séries.`,
                    period: `De ${short(an.volume.from)} a ${short(an.volume.to)}.`,
                  })}
              </div>
            )}
            {an.fatigue && (
              <Explain
                title="Sinal de fadiga"
                className="w-full text-footnote text-soft"
                text={{
                  what: 'Reps caindo com pouca sobra (RIR 0 ou 1 na última série).',
                  how: 'Dentro do treino: com a mesma carga em todas as séries, a última teve 25% menos reps que a 1ª (com 3 ou mais treinos anteriores, precisa passar o seu normal em 10 pontos). Entre treinos: na mesma carga, o total de reps caiu 3 treinos seguidos.',
                  note: 'É informação, não muda a sugestão de carga. O descanso real, o sono e o check-in do dia ajudam a entender.',
                }}
              >
                <b className="text-warning-fg"><span aria-hidden="true">▼ </span>Fadiga</b> {an.fatigue.text}
              </Explain>
            )}
            {an.consistency && (
              <Explain
                title="Consistência"
                className="w-full text-footnote text-muted"
                text={{
                  what: 'Com que frequência você faz este exercício e quantas séries da ficha completa.',
                  how: `Treinos com o exercício nas últimas 4 semanas ÷ 4. Intervalo típico = mediana dos dias entre os últimos treinos (uma pausa isolada não pesa). Séries marcadas como feitas ÷ séries da ficha (Myo-Reps: ativação + minis). ${an.consistency.warmupOnly ? 'Este exercício só aparece no aquecimento, então o aquecimento conta.' : 'Aquecimento não conta.'}`,
                  period: `Últimas 4 semanas; séries dos últimos ${an.consistency.recentSessions} treinos.`,
                }}
              >
                <span className="text-soft">Consistência:</span> {num(an.consistency.perWeek)} por semana
                {an.consistency.medianGapDays != null && ` · intervalo típico ${an.consistency.medianGapDays} dia${an.consistency.medianGapDays === 1 ? '' : 's'}`}
                {` · ${an.consistency.setsDone} de ${an.consistency.setsPlanned} séries`}
              </Explain>
            )}
          </Card>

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

          {(!noLoad || (advice && !prog.returning)) && (
            <Card className="space-y-2">
              <Explain
                heading
                title="Próximo treino"
                className="-mt-2 font-bold"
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
              {advice && !prog.returning && <p className="text-footnote text-soft">{advice}</p>}
              <p className="text-caption text-subtle">Nada é alterado sozinho. Você decide no próximo treino.</p>
            </Card>
          )}

          {canAnalyze && (
            <AnalysisButtons
              kind="exercicio"
              label="Analisar este exercício com o Coach"
              reading="o histórico deste exercício"
              build={(t) => exerciseCoachContext(state, id, t)}
              saveKey={`exercicio:${id}`}
            />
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
                  what: 'A maior carga de cada treino (linha cheia) e o 1RM estimado (linha clara tracejada). Em "Volume", carga × reps de todas as séries de cada treino.',
                  how: `O eixo do tempo segue as datas: uma pausa aparece como um vão com faixa clara, ligado por pontinhos. A linha pontilhada com ★ é o seu recorde de carga. Lesões registradas na Jornada aparecem como fio rosa tracejado. No volume, a barra mais forte é o último treino${perSide ? ' e o halter conta em dobro' : ''}.`,
                  period: `Últimos ${chart.points.length} treinos com este exercício (volume: últimos ${volumes.length}).`,
                  note: trend ? 'Em Cluster e Myo-Reps o 1RM estimado serve como tendência, não como valor absoluto.' : undefined,
                }}
              >
                Evolução
              </Explain>
              {volumes.length > 1 && (
                <div className="mb-3">
                  <Segmented
                    options={[{ value: 'carga' as const, label: 'Carga e 1RM' }, { value: 'volume' as const, label: 'Volume' }]}
                    value={view}
                    onChange={setView}
                  />
                </div>
              )}
              {view === 'volume' && volumes.length > 1 ? (
                <VolumeBars
                  points={volumes}
                  label={`Volume por treino de ${short(volumes[0].ts)} a ${short(volumes[volumes.length - 1].ts)}: ${volumes.map((v) => `${num(v.v)} kg`).join(', ')}.`}
                />
              ) : (
                <>
                  <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-footnote" aria-hidden="true">
                    <span className="font-semibold text-accent-fg">━ Carga máxima</span>
                    <span className="font-semibold text-soft">┅ 1RM estimado</span>
                    <span className="text-soft">★ recorde</span>
                    {chart.breaks.length > 0 && <span className="text-muted"><span className="mr-1 inline-block h-3 w-3 translate-y-0.5 rounded-sm bg-fg/15" />pausa</span>}
                  </div>
                  <LineChart points={chart.points} breaks={chart.breaks} markers={chart.markers} record={maxLoad?.value} label={chart.label} />
                </>
              )}
            </Card>
          )}

          {effort && (
            <Card className="space-y-2">
              <Explain
                heading
                title="Esforço"
                className="-mt-2 font-bold"
                text={{
                  what: 'Quanto sobrou na última série de cada treino: o RIR (reps em reserva) que você anota depois da última série, e o RPE equivalente.',
                  how: 'RPE = 10 − RIR. RIR 0 = RPE 10 (nada sobrando); RIR 1 = RPE 9; RIR 2 = RPE 8; RIR 3+ = RPE 7 ou menos. A placa é mais alta quanto mais perto do limite. A média usa os 4 últimos treinos com RIR (3+ conta como 3). "Ficou mais fácil/difícil" só compara treinos seguidos com a mesma carga (3 ou mais).',
                  period: `Últimos ${effort.points.length} treinos com este exercício.`,
                  note: 'O RIR é anotado uma vez, depois da última série (decisão sua). É um palpite: em média as pessoas acham que sobra cerca de 1 rep a menos do que sobra de verdade. Nada aqui muda a sugestão de carga.',
                }}
              >
                Esforço
              </Explain>
              {effort.withRir > 0 ? (
                <>
                  <EffortStrip points={effort.points} label={effortSpoken(effort.points)} />
                  <p className="text-footnote text-soft tabular-nums">
                    RIR médio <b className="text-fg">{num(effort.avgRir!)}</b> · RPE médio <b className="text-fg">{num(effort.avgRpe!)}</b>
                    <span className="text-muted"> (últimos treinos com RIR)</span>
                  </p>
                  <p className="text-caption text-muted tabular-nums">
                    {([0, 1, 2, 3] as const).map((r) => `RIR ${rirLabel(r)}: ${effort.distribution[r]}`).join(' · ')}
                  </p>
                  {effort.zeroStreak >= 2 && (
                    <p className="text-footnote text-soft">
                      <b className="text-warning-fg"><span aria-hidden="true">◆ </span>No limite:</b> {effort.zeroStreak} treinos seguidos com RIR 0 (RPE 10).
                    </p>
                  )}
                  {effort.trendAtLoad && (
                    <p className="text-footnote text-soft">
                      Com {kg(effort.trendAtLoad.load)}, o RIR foi de {rirLabel(effort.trendAtLoad.from)} para {rirLabel(effort.trendAtLoad.to)} em {effort.trendAtLoad.sessions} treinos:{' '}
                      <b className="text-fg">{effort.trendAtLoad.direction === 'easier' ? 'ficou mais fácil' : 'ficou mais difícil'}</b>.
                    </p>
                  )}
                  {effort.withRir < effort.points.length && (
                    <p className="text-caption text-muted">
                      RIR anotado em {effort.withRir} de {effort.points.length} treinos.
                      {def?.type === 'cluster' && ' No Cluster, sem RIR a meta não conta como batida.'}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-footnote text-muted">
                  Nenhum RIR anotado ainda. Depois da última série, toque em quantas reps sobraram (0, 1, 2 ou 3+).
                </p>
              )}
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
                  className="min-h-11 w-full rounded-control text-footnote font-semibold text-soft ring-1 ring-line-strong active:bg-fg/5"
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
              Descanso real médio: <b className="text-fg">{rest.avg}s</b> (planejado {rest.planned}s, últimas {rest.samples} pausas)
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
                    <p key={`b-${it.from}`} className="bg-fg/[0.03] px-4 py-2.5 text-footnote text-info-fg">
                      <span aria-hidden="true">⏸ </span>Pausa de {it.days} dias sem este exercício ({short(it.from)}–{short(it.to)})
                    </p>
                  )
                }
                if (it.kind === 'injury') {
                  return (
                    <p key={`i-${it.event.id}`} className="bg-injury/10 px-4 py-2.5 text-footnote text-injury">
                      <span aria-hidden="true">✚ </span>Lesão: {it.event.title} ({short(it.event.date)}{it.event.clearedAt ? `, liberado em ${short(it.event.clearedAt)}` : ''})
                    </p>
                  )
                }
                const { log, sessionId, ts, warmup } = it.item
                const e = it.entry
                return (
                  <button key={`${sessionId}-${hi}`} onClick={() => nav.openSession(sessionId)} className="block w-full px-4 py-3 text-left active:bg-fg/5">
                    <span className="flex justify-between gap-2 text-footnote">
                      <span className="text-muted">{dateLabel(ts)}{warmup && ' · aquecimento'}</span>
                      {e && !rec?.bodyweight && <span className="tabular-nums text-soft"><span className="text-caption text-subtle">1RM est. </span>{kg(e.bestE1rm)}</span>}
                    </span>
                    <span className="block text-[15px] tabular-nums">{e ? setsText(e) : logSetsText(log)}{log.rir != null && <span className="text-subtle"> · RIR {rirLabel(log.rir)}</span>}</span>
                    {it.back && <span className="block text-caption text-info-fg">↺ primeiro treino depois {it.back.gapDays >= BREAK_DAYS ? 'da pausa' : 'da lesão'}</span>}
                    {(log.tags?.length || log.substitutedFrom) && (
                      <span className="block text-caption text-subtle">
                        {log.substitutedFrom && `no lugar de ${log.substitutedFrom.name}`}
                        {log.tags?.length ? ` ${log.tags.map((t) => TAG_LABEL[t] ?? t).join(' · ')}` : ''}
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
