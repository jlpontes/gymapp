import { useMemo, useState } from 'react'
import { useNow } from '../lib/useNow'
import { useStore } from '../store'
import { useNav } from '../nav'
import { Badge, Button, Card, EmptyState, Field, ListGroup, NumField, SectionTitle, Segmented, Sheet } from './ui'
import { IconChevron, IconRuler, IconWeight } from './icons'
import { Explain } from './Explain'
import { TrendChart } from './TrendChart'
import { trendBand } from '../domain/trend'
import {
  BODY_FAT_METHODS,
  BODY_PERIODS,
  GOAL_KIND_LABEL,
  MEASURES,
  checkBodyValue,
  dailySeries,
  dayStart,
  goalStateLabel,
  goalStatus,
  latestWeight,
  measureChange,
  nudgeWeight,
  parseHealthWeight,
  periodStart,
  rateHint,
  refValues,
  sameDayEntry,
  seriesSummary,
  setDayWeight,
  unitOf,
  weeklyRate,
  weeksToTarget,
  weightTrend,
  type BodyMetric,
  type BodyPeriod,
  type MeasureKey,
} from '../domain/body'
import { PhotosCard } from './Photos'
import { AnalysisButtons } from './ClaudeButton'
import { bodyCoachContext, canAnalyzeBody } from '../domain/coachAnalyses'
import { MeasureFigure } from './MeasureFigure'
import { BodyAlertsCard, CompositionCard } from './CompositionCard'
import { dateLabel, fromInputDate, num, toInputDate } from '../lib/format'
import type { BodyEntry, BodyFatMethod } from '../types'

const DAY = 86_400_000
const fmtDay = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const r1 = (v: number) => Math.round(v * 10) / 10
const signed = (v: number, digits = 1) => {
  const r = Math.round(v * 10 ** digits) / 10 ** digits
  return `${r > 0 ? '+' : r < 0 ? '−' : ''}${Math.abs(r).toFixed(digits).replace('.', ',')}`
}
const METHOD_LABEL = Object.fromEntries(BODY_FAT_METHODS.map((m) => [m.value, m.label])) as Record<BodyFatMethod, string>
const LABEL: Record<BodyMetric, string> = { weight: 'Peso', bodyFat: '% de gordura', ...Object.fromEntries(MEASURES.map((m) => [m.key, m.label])) } as Record<BodyMetric, string>

/** Peso, tendência e ritmo atuais (memorizado: uma passada pelos registros). */
function useWeight(now: number) {
  const { state } = useStore()
  const series = useMemo(() => dailySeries(state.body, 'weight'), [state.body])
  const trend = useMemo(() => weightTrend(series), [series])
  const band = useMemo(() => trendBand(series, trend), [series, trend])
  const rate = useMemo(() => weeklyRate(series, now), [series, now])
  return { series, trend, band, rate, trendNow: trend.at(-1)?.v }
}

/** Peso rápido (usado no Hoje e no Corpo): última pesagem como base, −0,1/+0,1 e "Confere?". */
export function QuickWeight({ compact = false }: { compact?: boolean }) {
  const { state, update } = useStore()
  const now = useNow()
  const { trendNow, rate } = useWeight(now)
  const last = latestWeight(state.body, now)
  const today = last && last.ts === dayStart(now) ? last : null
  const [v, setV] = useState<number | null>(null)
  const [confirming, setConfirming] = useState<number | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const [pasteMiss, setPasteMiss] = useState(false)
  if (compact && today && saved == null) return null

  const check = v == null ? null : checkBodyValue('weight', v, trendNow ?? last?.v)
  // 1º toque num valor longe da tendência: o botão vira "Confere? 85 kg"; o 2º toque salva
  const askConfirm = !!check?.ok && check.suspect && confirming === v
  const set = (x: number | null) => { setV(x); setSaved(null); setPasteMiss(false) }
  const save = () => {
    if (v == null || !check?.ok) return
    if (check.suspect && confirming !== v) { setConfirming(v); return }
    update((d) => setDayWeight(d.body, Date.now(), v, () => crypto.randomUUID()))
    setSaved(v)
    setV(null)
    setConfirming(null)
  }

  let info: string
  if (saved != null) info = `${num(saved)} kg salvo${trendNow != null ? ` · tendência ${num(r1(trendNow))} kg` : ''}${rate ? ` · ${signed(rate.kgPerWeek, 2)} kg/sem` : ''}`
  else if (today) info = `Registrado hoje: ${num(r1(today.v))} kg. Salvar troca o valor.`
  else if (last) info = `Última: ${num(r1(last.v))} kg em ${fmtDay(last.ts)}. Em jejum, de preferência.`
  else info = 'Em jejum, de preferência. Opcional.'

  return (
    <Card className="space-y-2 !py-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{saved != null ? 'Peso salvo ✓' : 'Peso de hoje'}</p>
          <p className="text-caption text-subtle" aria-live="polite">{info}</p>
        </div>
        {state.settings.healthPaste && (
          <button
            className="min-h-11 shrink-0 rounded-control px-2 text-caption font-semibold text-info-fg ring-1 ring-info/40"
            onClick={async () => {
              const t = await navigator.clipboard.readText().catch(() => '')
              const w = parseHealthWeight(t)
              if (w != null) set(w)
              else setPasteMiss(true)
            }}
          >
            Colar do Saúde
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button
          aria-label="−0,1 kg"
          disabled={v == null && !last}
          onClick={() => set(nudgeWeight(v, last ? r1(last.v) : undefined, -0.1))}
          className="h-12 w-12 shrink-0 rounded-control bg-surface-2 text-control font-bold tabular-nums active:bg-surface-3 disabled:opacity-40"
        >
          −0,1
        </button>
        <NumField label="Peso de hoje" value={v} onChange={set} placeholder={last ? `última ${num(r1(last.v))}` : 'kg'} className="w-0 flex-1" />
        <button
          aria-label="+0,1 kg"
          disabled={v == null && !last}
          onClick={() => set(nudgeWeight(v, last ? r1(last.v) : undefined, 0.1))}
          className="h-12 w-12 shrink-0 rounded-control bg-surface-2 text-control font-bold tabular-nums active:bg-surface-3 disabled:opacity-40"
        >
          +0,1
        </button>
        <Button variant={askConfirm ? 'ghost' : 'primary'} className="!min-h-12 shrink-0 px-3" disabled={!check?.ok} onClick={save}>
          {askConfirm ? `Confere? ${num(v!)} kg` : 'Salvar'}
        </Button>
      </div>
      {check && !check.ok && <p className="text-caption text-danger-fg">{check.error}</p>}
      {askConfirm && (
        <p className="text-caption text-warning-fg">
          {num(v!)} kg está longe da tendência ({num(r1(trendNow ?? last!.v))} kg). Confira o número; se estiver certo, toque de novo para salvar.
        </p>
      )}
      {pasteMiss && <p className="text-caption text-warning-fg">Não achei um peso no que foi copiado. Rode o atalho “Peso para GymApp” e tente de novo.</p>}
    </Card>
  )
}

/** Cartão do peso: tendência, ritmo, meta e gráfico com faixa de variação normal. */
function WeightCard() {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const [period, setPeriod] = useState<BodyPeriod>('3m')
  const { series, trend, band, rate, trendNow } = useWeight(now)
  const goal = state.settings.bodyGoal
  const status = goal ? goalStatus(goal, rate) : null
  const from = periodStart(now, period)
  const inPeriod = <T extends { ts: number }>(xs: T[]) => xs.filter((p) => p.ts >= from)
  const pts = inPeriod(series)
  const weeks = goal && trendNow != null && rate ? weeksToTarget(goal, trendNow, rate.kgPerWeek) : null
  const hint = rateHint(series, now)

  return (
    <Card>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <h2 className="font-bold">Peso</h2>
        {status && goal && <Badge tone={status.state === 'on' ? 'green' : status.state === 'noData' ? 'gray' : 'amber'}>{goalStateLabel(goal.kind, status)}</Badge>}
      </div>
      {trendNow != null ? (
        <>
          <Explain
            title="Tendência e ritmo do peso"
            className="text-footnote text-muted"
            text={{
              what: 'A tendência é o seu peso sem o sobe e desce do dia a dia (água, sal, intestino). O ritmo é quanto a tendência muda por semana.',
              how: 'Tendência: a cada pesagem, ela anda 10% por dia da diferença até o peso novo (1 semana sem pesar: ~52%). Ritmo: reta que melhor passa pelas pesagens dos últimos 28 dias (precisa de 4 pesagens cobrindo 10 dias). A faixa clara no gráfico é a variação normal dos últimos 14 dias.',
              period: `Tendência com todas as pesagens; ritmo dos últimos 28 dias${rate ? ` (${rate.n} pesagens em ${rate.spanDays} dias)` : ''}.`,
            }}
          >
            Tendência <b className="text-title-3 text-fg tabular-nums">{num(r1(trendNow))} kg</b>{' '}
            <span className="tabular-nums">{rate ? `· ${signed(rate.kgPerWeek, 2)} kg/sem (${signed(rate.pctPerWeek)}%)` : `· ritmo: ${hint}`}</span>
          </Explain>
          <div className="my-2">
            <Segmented options={BODY_PERIODS} value={period} onChange={setPeriod} />
          </div>
          {pts.length ? (
            <TrendChart points={pts} line={inPeriod(trend)} band={inPeriod(band)} label={`${seriesSummary('Peso', pts, 'kg')} Tendência atual ${num(r1(trendNow))} kg.`} />
          ) : (
            <p className="py-4 text-center text-footnote text-muted">Sem pesagens neste período.</p>
          )}
          <p className="mt-1 text-caption text-subtle">
            Pontos: pesagens. Linha: tendência. Faixa: variação normal. A balança varia 1 a 2 kg de um dia para o outro; a tendência mostra o que de fato mudou.
          </p>
        </>
      ) : (
        <EmptyState icon={IconWeight} title="Nenhuma pesagem ainda" className="!border-0 !px-2 !py-3">
          Digite o peso em Peso de hoje, acima, de preferência todo dia (no mínimo 3 vezes por semana), ao acordar. Depois de alguns dias aparecem
          aqui a tendência e o ritmo por semana.
        </EmptyState>
      )}
      <div className="mt-2 flex items-center justify-between gap-2 border-t border-line pt-2">
        <p className="min-w-0 text-footnote text-soft">
          {goal
            ? `Meta: ${GOAL_KIND_LABEL[goal.kind].toLowerCase()}${goal.kind === 'maintain' ? '' : ` ${String(goal.ratePct).replace('.', ',')}%/sem`} desde ${fmtDay(goal.since)}${
                goal.targetWeight != null && trendNow != null
                  ? ` · alvo ${num(goal.targetWeight)} kg${weeks === 0 ? ' (chegou)' : ` (faltam ${num(r1(Math.abs(goal.targetWeight - trendNow)))} kg${weeks != null ? `, ~${Math.ceil(weeks)} sem no ritmo atual` : ''})`}`
                  : ''
              }`
            : 'Sem meta de peso.'}
        </p>
        <button className="min-h-11 shrink-0 px-1 text-footnote font-semibold text-accent-fg" onClick={() => nav.go('settings')}>
          {goal ? 'Mudar meta' : 'Definir meta'}
        </button>
      </div>
    </Card>
  )
}

/** Gráfico de uma medida (ou do % de gordura de um método), com período. */
function MeasureSheet({ metric, method, onClose }: { metric: MeasureKey | 'bodyFat'; method?: BodyFatMethod; onClose: () => void }) {
  const { state } = useStore()
  const now = useNow()
  const [period, setPeriod] = useState<BodyPeriod>('all')
  const series = useMemo(() => dailySeries(state.body, metric, { method }), [state.body, metric, method])
  const pts = series.filter((p) => p.ts >= periodStart(now, period))
  const title = metric === 'bodyFat' ? `% de gordura (${METHOD_LABEL[method ?? 'other'].toLowerCase()})` : LABEL[metric]
  const unit = unitOf(metric)
  const how = MEASURES.find((m) => m.key === metric)?.how
  return (
    <Sheet title={title} onClose={onClose}>
      <div className="space-y-3">
        <Segmented options={BODY_PERIODS} value={period} onChange={setPeriod} />
        {pts.length ? (
          <TrendChart points={pts} unit={unit} connect label={seriesSummary(title, pts, unit)} />
        ) : (
          <p className="py-4 text-center text-footnote text-muted">Sem registros neste período.</p>
        )}
        <ListGroup>
          {[...pts].reverse().slice(0, 12).map((p) => (
            <div key={p.ts} className="flex min-h-11 items-center justify-between px-4 text-footnote">
              <span className="text-muted">{dateLabel(p.ts)}</span>
              <b className="tabular-nums">{num(r1(p.v))} {unit}</b>
            </div>
          ))}
        </ListGroup>
        {how && <p className="text-footnote text-soft"><b>Como medir:</b> {how}</p>}
        {metric === 'bodyFat' && <p className="text-footnote text-soft">Só valores do mesmo método aparecem juntos: aparelhos diferentes dão números diferentes.</p>}
      </div>
    </Sheet>
  )
}

/** Protocolo de medição, com fontes. */
function HowToSheet({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Como medir" onClose={onClose}>
      <div className="space-y-4 text-footnote text-soft">
        <section className="space-y-1">
          <h3 className="font-bold text-fg">Peso</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>Ao acordar, depois de ir ao banheiro, antes de comer ou beber.</li>
            <li>Mesma balança, em piso firme, sem roupa ou sempre com a mesma roupa.</li>
            <li>De preferência todo dia (no mínimo 3 vezes por semana). Olhe a tendência, não o número do dia.</li>
            <li>Depois de fim de semana, festa, comida salgada ou treino de perna, o peso sobe por água: é normal.</li>
          </ul>
        </section>
        <section className="space-y-1">
          <h3 className="font-bold text-fg">Medidas (a cada 2 a 4 semanas)</h3>
          <ul className="list-disc space-y-1 pl-5">
            <li>De manhã, em jejum, <b>antes de treinar</b> (o pump incha braço, peito e coxa por horas).</li>
            <li>Sempre o <b>lado direito</b>, de pé e relaxado. Fita que não estica, justa sem afundar a pele, paralela ao chão.</li>
            <li>Meça 2 vezes e anote a média. Se as duas diferirem mais de 0,5 cm, meça a 3ª.</li>
            <li>Diferenças menores que 0,5 cm aparecem como “=”: são do jeito de passar a fita, não do corpo.</li>
          </ul>
          <ul className="space-y-1 pt-1">
            {MEASURES.map((m) => (
              <li key={m.key}><b className="text-fg">{m.label}:</b> {m.how}</li>
            ))}
          </ul>
          <p className="pt-1">
            A <b>cintura</b> é medida <b>na altura do umbigo</b>, e não na parte mais fina: é o ponto que a fórmula da Marinha dos EUA usa para
            estimar a gordura (junto com pescoço e altura), e é fácil de achar sozinho. Se você media em outro lugar, os números antigos ficam alguns
            centímetros diferentes: compare só com medidas novas.
          </p>
        </section>
        <section className="space-y-1">
          <h3 className="font-bold text-fg">% de gordura</h3>
          <p>Mesmo aparelho, mesma hora e mesmas condições (a bioimpedância muda muito com a água no corpo). Não misture métodos: o app mostra cada método separado.</p>
        </section>
        <section className="space-y-1">
          <h3 className="font-bold text-fg">Fontes</h3>
          <ul className="list-disc space-y-1 pl-5 text-caption text-muted">
            <li>Tendência do peso: J. Walker, <i>The Hacker’s Diet</i>, “Signal and Noise”.</li>
            <li>Peso sobe no fim de semana: Orsama e outros, <i>Obesity Facts</i>, 2014.</li>
            <li>Ritmos de ganho e perda: Iraki e outros, <i>Sports</i>, 2019; Helms, Aragon e Fitschen, <i>JISSN</i>, 2014; Garthe e outros, <i>IJSNEM</i>, 2011.</li>
            <li>Cintura no umbigo e pescoço (fórmula da Marinha): Hodgdon e Beckett, Naval Health Research Center, relatórios 84-11 e 84-29, 1984.</li>
            <li>Pontos dos membros e medir 2 vezes: ISAK, <i>International Standards for Anthropometric Assessment</i>.</li>
            <li>Bioimpedância e hidratação: Kyle e outros, <i>Clinical Nutrition</i>, 2004.</li>
          </ul>
        </section>
      </div>
    </Sheet>
  )
}

const entrySummary = (e: BodyEntry) =>
  [
    e.weight != null && `${num(e.weight)} kg`,
    ...MEASURES.filter((m) => e[m.key] != null).map((m) => `${m.label.toLowerCase()} ${num(e[m.key]!)}`),
    e.bodyFat != null && `gordura ${num(e.bodyFat)}%`,
  ]
    .filter(Boolean)
    .join(' · ')

function EntrySheet({ entry, onClose }: { entry: BodyEntry; onClose: () => void }) {
  const { state, update, checkpoint } = useStore()
  const [e, setE] = useState(entry)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [confirmSuspect, setConfirmSuspect] = useState(false)
  const exists = state.body.some((x) => x.id === entry.id)
  const refs = useMemo(() => refValues(state.body, entry.id), [state.body, entry.id])
  const sameDay = sameDayEntry(state.body, e.date, e.id)
  const set = (p: Partial<BodyEntry>) => { setE((x) => ({ ...x, ...p })); setConfirmSuspect(false) }

  const metrics: BodyMetric[] = ['weight', ...MEASURES.map((m) => m.key), 'bodyFat']
  const checks = Object.fromEntries(metrics.map((k) => [k, e[k] == null ? null : checkBodyValue(k, e[k]!, refs[k])])) as Record<BodyMetric, ReturnType<typeof checkBodyValue> | null>
  const hasError = metrics.some((k) => checks[k] && !checks[k]!.ok)
  const hasSuspect = metrics.some((k) => checks[k]?.ok && checks[k].suspect)
  const hint = (k: BodyMetric) => {
    const c = checks[k]
    if (!c) return undefined
    if (!c.ok) return c.error
    if (c.suspect) return `Confere? A ${k === 'weight' ? 'tendência' : 'última'} é ${num(r1(refs[k]!))} ${unitOf(k)}.`
    return undefined
  }
  const field = (k: BodyMetric) => (
    <Field key={k} label={`${LABEL[k]} (${unitOf(k)})`} hint={hint(k)}>
      <NumField label={`${LABEL[k]} (${unitOf(k)})`} className="w-full" value={e[k] ?? null} onChange={(v) => set({ [k]: v ?? undefined } as Partial<BodyEntry>)} />
    </Field>
  )
  const clean = (x: BodyEntry): BodyEntry => {
    const out = { ...x }
    for (const k of Object.keys(out) as (keyof BodyEntry)[]) if (out[k] === undefined) delete out[k]
    if (out.bodyFat == null) delete out.bodyFatMethod
    return out
  }

  const save = async () => {
    if (hasError) return
    if (hasSuspect && !confirmSuspect) { setConfirmSuspect(true); return }
    if (exists) await checkpoint(`Antes de editar o registro do corpo de ${fmtDay(entry.date)}`)
    update((d) => {
      const i = d.body.findIndex((x) => x.id === e.id)
      if (i === -1) d.body.push(clean(e))
      else d.body[i] = clean(e)
    })
    onClose()
  }

  return (
    <Sheet title={exists ? 'Editar registro' : 'Novo registro'} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Data" hint={sameDay ? `Já existe outro registro em ${fmtDay(e.date)}. Os dois ficam guardados; os gráficos usam a média do dia.` : undefined}>
          <input
            type="date"
            value={toInputDate(e.date)}
            onChange={(ev) => ev.target.value && set({ date: fromInputDate(ev.target.value) })}
            className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none"
          />
        </Field>
        {field('weight')}
        <section>
          <SectionTitle>Tronco</SectionTitle>
          <div className="grid grid-cols-2 gap-3">{MEASURES.filter((m) => m.group === 'trunk').map((m) => field(m.key))}</div>
        </section>
        <section>
          <SectionTitle>Membros (lado direito)</SectionTitle>
          <div className="grid grid-cols-2 gap-3">{MEASURES.filter((m) => m.group === 'limbs').map((m) => field(m.key))}</div>
        </section>
        <section>
          <SectionTitle>% de gordura (de um aparelho ou adipômetro)</SectionTitle>
          <div className="grid grid-cols-2 gap-3">
            {field('bodyFat')}
            <Field label="Método">
              <select
                value={e.bodyFatMethod ?? 'other'}
                onChange={(ev) => set({ bodyFatMethod: ev.target.value as BodyFatMethod })}
                className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none"
              >
                {BODY_FAT_METHODS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select>
            </Field>
          </div>
        </section>
        <Field label="Nota">
          <input value={e.note ?? ''} onChange={(ev) => set({ note: ev.target.value || undefined })} className="h-12 w-full rounded-control bg-surface-2 px-3 text-base outline-none" />
        </Field>
        {confirmSuspect && <p className="text-footnote text-warning-fg">Há valores longe dos anteriores (marcados acima). Se estiverem certos, toque em Salvar mesmo assim.</p>}
        <Button variant={confirmSuspect ? 'ghost' : 'primary'} className="w-full text-lg" disabled={hasError} onClick={() => void save()}>
          {confirmSuspect ? 'Salvar mesmo assim' : 'Salvar'}
        </Button>
        {exists &&
          (!confirmDelete ? (
            <button className="w-full min-h-11 text-footnote text-danger-fg" onClick={() => setConfirmDelete(true)}>
              Excluir registro
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-footnote text-soft">
                Excluir o registro de {fmtDay(entry.date)}{entrySummary(entry) ? ` (${entrySummary(entry)})` : ''}? Uma cópia interna é guardada antes.
              </p>
              <Button
                variant="danger"
                className="w-full"
                onClick={async () => {
                  await checkpoint(`Antes de excluir o registro do corpo de ${fmtDay(entry.date)}`)
                  update((d) => { d.body = d.body.filter((x) => x.id !== entry.id) })
                  onClose()
                }}
              >
                Confirmar exclusão
              </Button>
            </div>
          ))}
      </div>
    </Sheet>
  )
}

/** Análise do corpo com IA (copiar para o Claude ou Coach): peso, medidas e gordura estimada; nunca as fotos. */
function BodyCoachCard() {
  const { state } = useStore()
  const now = useNow()
  const { body, settings } = state
  const ready = useMemo(() => canAnalyzeBody({ body, settings }, now), [body, settings, now])
  return (
    <Card className="space-y-2">
      <h2 className="font-bold">Análise do corpo</h2>
      <p className="text-footnote text-soft">
        Peso, medidas e gordura estimada comparados com o seu treino. As fotos nunca são enviadas.
      </p>
      {ready ? (
        <AnalysisButtons kind="corpo" label="Analisar meu corpo com o Coach" reading="seu peso e suas medidas" build={(t) => bodyCoachContext(state, t)} saveKey="corpo" />
      ) : (
        <p className="text-footnote text-muted">Registre o peso pelo menos 3 vezes em 4 semanas para analisar.</p>
      )}
    </Card>
  )
}

const changeText = (c: NonNullable<ReturnType<typeof measureChange>>, unit: string) => {
  if (c.diff == null || c.prevDate == null) return '1º registro'
  const weeks = Math.max(1, Math.round((c.lastDate - c.prevDate) / (7 * DAY)))
  return `${c.same ? '=' : `${signed(c.diff)}${unit === '%' ? ' pts' : ''}`} em ${weeks} sem`
}

/** Progresso › Corpo: peso, medidas e fotos. */
export function BodyPanel() {
  const { state } = useStore()
  const now = useNow()
  const [editing, setEditing] = useState<BodyEntry | null>(null)
  const [chart, setChart] = useState<{ metric: MeasureKey | 'bodyFat'; method?: BodyFatMethod } | null>(null)
  const [howTo, setHowTo] = useState(false)
  const entries = useMemo(() => [...state.body].sort((a, b) => b.date - a.date), [state.body])

  // variação de cada medida na comparação mais próxima de 8 semanas
  const rows = useMemo(() => {
    const out: { key: string; label: string; metric: MeasureKey | 'bodyFat'; method?: BodyFatMethod; unit: string; c: NonNullable<ReturnType<typeof measureChange>> }[] = []
    for (const f of BODY_FAT_METHODS) {
      const c = measureChange(state.body, 'bodyFat', now, 56, f.value)
      if (c) out.push({ key: `bf-${f.value}`, label: `Gordura (${f.label.toLowerCase()})`, metric: 'bodyFat', method: f.value, unit: '%', c })
    }
    return out
  }, [state.body, now])
  // medidas da fita na ordem do formulário; as que faltam aparecem apagadas ("— medir")
  const measures = useMemo(() => MEASURES.map((m) => ({ ...m, c: measureChange(state.body, m.key, now, 56) })), [state.body, now])
  const measured = useMemo(() => new Set(measures.filter((m) => m.c).map((m) => m.key)), [measures])
  const figureLabel = `Medidas no corpo: ${measures
    .filter((m) => m.c)
    .map((m) => `${m.label} ${num(r1(m.c!.last))} cm`)
    .join('; ')}.`

  const openNew = () => {
    const ts = Date.now()
    setEditing(sameDayEntry(state.body, ts) ?? { id: crypto.randomUUID(), date: dayStart(ts) })
  }

  return (
    <div className="space-y-4">
      <QuickWeight />
      <WeightCard />

      <Card className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-bold">Medidas</h2>
          <div className="-my-2 flex gap-3">
            <button className="min-h-11 px-1 text-footnote font-semibold text-info-fg" onClick={() => setHowTo(true)}>
              Como medir
            </button>
            <button className="min-h-11 px-1 text-footnote font-semibold text-accent-fg" onClick={openNew}>
              + Registrar
            </button>
          </div>
        </div>
        {measured.size === 0 && rows.length === 0 ? (
          <EmptyState icon={IconRuler} title="Nenhuma medida ainda" className="!border-0 !px-2 !py-3">
            Com uma fita métrica, a cada 2 a 4 semanas, de manhã e antes de treinar. Veja em Como medir onde passar a fita e toque em + Registrar para anotar.
          </EmptyState>
        ) : (
          <>
            {measured.size > 0 && (
              <div className="grid grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start gap-2">
                <MeasureFigure measured={measured} label={figureLabel} />
                <div className="-mr-1">
                  {measures.map((m) =>
                    m.c ? (
                      <button
                        key={m.key}
                        onClick={() => setChart({ metric: m.key })}
                        className="flex min-h-11 w-full items-center justify-between gap-1 rounded-control px-1 py-1 text-left text-footnote active:bg-fg/5"
                      >
                        <span className="min-w-0">
                          <span className="block text-soft">{m.label}</span>{' '}
                          <span className="block tabular-nums">
                            <b>{num(r1(m.c.last))} cm</b> <span className="whitespace-nowrap text-subtle">{changeText(m.c, 'cm')}</span>
                          </span>
                        </span>
                        <IconChevron size={16} className="shrink-0 text-subtle" aria-hidden />
                      </button>
                    ) : (
                      <button
                        key={m.key}
                        onClick={openNew}
                        className="flex min-h-11 w-full items-center justify-between gap-1 rounded-control px-1 text-left text-footnote text-subtle active:bg-fg/5"
                      >
                        <span className="min-w-0">{m.label} — medir</span>
                      </button>
                    ),
                  )}
                </div>
              </div>
            )}
            {rows.length > 0 && (
              <div className="-mx-1 border-t border-line pt-1">
                {rows.map((r) => (
                  <button
                    key={r.key}
                    onClick={() => setChart({ metric: r.metric, method: r.method })}
                    className="flex min-h-11 w-full items-center justify-between gap-2 rounded-control px-1 text-left text-footnote active:bg-fg/5"
                  >
                    <span className="min-w-0 truncate text-soft">{r.label}</span>{' '}
                    <span className="flex shrink-0 items-center gap-2 tabular-nums">
                      <b>{num(r1(r.c.last))} {r.unit}</b>{' '}
                      <span className="text-subtle">{changeText(r.c, r.unit)}</span>
                      <IconChevron size={16} className="text-subtle" aria-hidden />
                    </span>
                  </button>
                ))}
              </div>
            )}
            <p className="px-1 pt-1 text-caption text-subtle">
              Comparação com a medida mais próxima de 8 semanas antes. Toque para ver o gráfico. A figura mostra onde passar a fita; a forma do corpo não muda com os números.
            </p>
          </>
        )}
      </Card>

      <CompositionCard onRegister={openNew} />
      <BodyAlertsCard />
      <BodyCoachCard />

      <PhotosCard />

      {entries.length > 0 && (
        <section>
          <SectionTitle>Registros</SectionTitle>
          <ListGroup>
            {entries.slice(0, 60).map((e) => (
              <button key={e.id} onClick={() => setEditing(e)} className="flex min-h-12 w-full items-center justify-between gap-2 px-4 py-2 text-left active:bg-fg/5">
                <span className="shrink-0 text-footnote text-muted">{dateLabel(e.date)}</span>{' '}
                <span className="min-w-0 truncate text-footnote">{entrySummary(e) || e.note || '—'}</span>
              </button>
            ))}
          </ListGroup>
        </section>
      )}

      {editing && <EntrySheet entry={editing} onClose={() => setEditing(null)} />}
      {chart && <MeasureSheet metric={chart.metric} method={chart.method} onClose={() => setChart(null)} />}
      {howTo && <HowToSheet onClose={() => setHowTo(false)} />}
    </div>
  )
}
