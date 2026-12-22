import { useMemo } from 'react'
import { useStore } from '../store'
import { useNav } from '../nav'
import { useNow } from '../lib/useNow'
import { num } from '../lib/format'
import { Button, Card } from './ui'
import { Explain, InfoDot } from './Explain'
import { TrendChart } from './TrendChart'
import { IconCheck, IconInfo } from './icons'
import { dayStart } from '../domain/body'
import { FAT_NOISE_PTS, FFMI_HIGH, NAVY_ERROR, WHT_BAND_LABEL, bodyAlerts, compositionNow, fmtNum, type NavyMissing } from '../domain/composition'

const DAY = 86_400_000
const fmtDay = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
const pct = (v: number) => `${Math.round(v)}%`
const r1 = (v: number) => Math.round(v * 10) / 10
const two = (v: number) => v.toFixed(2).replace('.', ',')
const MISSING_LABEL: Record<NavyMissing, string> = { height: 'altura', sex: 'sexo', neck: 'pescoço', waist: 'cintura', hip: 'quadril' }
const andList = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`)

/**
 * Progresso › Corpo: composição corporal ESTIMADA pela fita (Marinha dos EUA), sempre com a faixa provável,
 * massa magra, FFMI e cintura ÷ altura. Contas em src/domain/composition.ts; aqui só mostra.
 * O % medido por aparelho fica na lista de Medidas, separado por método (nunca no mesmo gráfico).
 */
export function CompositionCard({ onRegister }: { onRegister: () => void }) {
  const { state } = useStore()
  const nav = useNav()
  const now = useNow()
  const c = useMemo(() => compositionNow(state.body, state.settings, now), [state.body, state.settings, now])
  const sex = state.settings.sex
  const needsProfile = c.missing.includes('height') || c.missing.includes('sex')
  const est = c.estimate
  const chart = c.series.filter((p) => p.date >= dayStart(now) - 365 * DAY)

  const header = (
    <Explain
      heading
      title="Composição (estimativa)"
      className="font-bold"
      text={{
        what: 'Quanto do seu peso é gordura e quanto é massa magra (músculo, osso, água, órgãos), estimado pelas medidas da fita. Não existe IMC aqui: ele não separa músculo de gordura e engana quem treina.',
        how: 'Fórmula da Marinha dos EUA (Hodgdon e Beckett, 1984) com cintura na altura do umbigo, pescoço e altura (mulheres: também quadril). Massa magra = peso × (1 − % de gordura). Nada disto é guardado: é recalculado a cada vez a partir das suas medidas.',
        note: 'É uma estimativa: para a maioria das pessoas o valor real fica dentro da faixa mostrada. O % de uma balança de bioimpedância ou de um adipômetro aparece em Medidas, separado por método, porque métodos diferentes dão números diferentes.',
      }}
    >
      Composição (estimativa)
    </Explain>
  )

  if (needsProfile)
    return (
      <Card className="space-y-2">
        {header}
        <p className="text-footnote text-soft">
          Para estimar a sua gordura pela fita, informe uma vez a {andList(c.missing.filter((m) => m === 'height' || m === 'sex').map((m) => MISSING_LABEL[m]))} (a
          fórmula muda entre homens e mulheres). Fica só neste iPhone e no backup.
        </p>
        <Button className="w-full" onClick={() => nav.go('settings')}>Informar em Ajustes</Button>
      </Card>
    )

  const wht = c.waistToHeight && (
    <Explain
      title="Cintura ÷ altura"
      className="flex w-full items-center gap-2 text-footnote"
      text={{
        what: 'Um marcador simples da gordura da barriga, a que mais pesa para a saúde. Não estima a % de gordura.',
        how: 'Cintura (na altura do umbigo) dividida pela altura. Faixas do NICE (Reino Unido, 2022): abaixo de 0,5 saudável; 0,5 a 0,59 aumentado; 0,6 ou mais alto.',
        period: `Última cintura, em ${fmtDay(c.waistToHeight.date)}.`,
      }}
    >
      <span className="text-soft">Cintura ÷ altura</span>{' '}
      <span className="ml-auto tabular-nums">
        <b className="text-fg">{two(c.waistToHeight.value)}</b> <span className="text-muted">· {WHT_BAND_LABEL[c.waistToHeight.band]}</span>
      </span>
    </Explain>
  )

  if (!est) {
    const need = c.missing.filter((m) => m === 'neck' || m === 'waist' || m === 'hip').map((m) => MISSING_LABEL[m])
    return (
      <Card className="space-y-2">
        {header}
        {wht}
        <p className="text-footnote text-soft">
          {need.length
            ? `Para estimar a % de gordura, falta medir: ${andList(need)}. Veja em Como medir onde passar a fita.`
            : 'As medidas de pescoço e cintura do mesmo dia não dão uma estimativa válida (a cintura precisa ser maior que o pescoço). Confira os números em Registros.'}
        </p>
        <Button className="w-full" onClick={onRegister}>Registrar medidas</Button>
      </Card>
    )
  }

  const err = NAVY_ERROR[sex ?? 'm']
  const old = Math.round((dayStart(now) - est.date) / (7 * DAY))
  const ch = c.change
  // posição na barra de 0 a 40% (fora disso, encosta na ponta)
  const at = (v: number) => `${Math.min(100, Math.max(0, (v / 40) * 100))}%`

  return (
    <Card className="space-y-3">
      {header}
      <div>
        <Explain
          title="% de gordura estimada"
          className="block"
          icon={false}
          text={{
            what: `Cerca de ${pct(est.fat.value)} do seu peso é gordura, pela fita. Para a maioria das pessoas o valor real fica entre ${pct(est.fat.low)} e ${pct(est.fat.high)}.`,
            how: `Fórmula da Marinha dos EUA com pescoço, cintura${sex === 'f' ? ', quadril' : ''} e altura. O erro típico da fórmula é de ± ${String(err).replace('.', ',')} pontos; 1 cm a mais na cintura sobe ≈ 0,8 ponto. Por isso aparece sem casa decimal e com a faixa.`,
            period: `Medidas de ${fmtDay(est.date)}.`,
            note: 'O número pode errar alguns pontos para mais ou para menos, mas o erro costuma ser parecido de uma medida para a outra. Por isso, olhe a direção ao longo dos meses, não o número de um dia.',
          }}
        >
          <span className="font-display text-title-2 font-extrabold tabular-nums text-fg">≈ {pct(est.fat.value)}</span>{' '}
          <span className="text-footnote text-soft">de gordura</span>
          <InfoDot />
          <span className="block text-footnote text-muted tabular-nums">
            provável entre {pct(est.fat.low)} e {pct(est.fat.high)}
          </span>
        </Explain>
        <div className="relative mt-1 h-3 rounded-full bg-surface-2" aria-hidden>
          <div className="absolute inset-y-0 rounded-full bg-accent/25 ring-1 ring-accent/50" style={{ left: at(est.fat.low), width: `calc(${at(est.fat.high)} - ${at(est.fat.low)})` }} />
          <div className="absolute -inset-y-0.5 w-1 -translate-x-1/2 rounded-full bg-fg" style={{ left: at(est.fat.value) }} />
        </div>
        <p className="mt-1 text-caption text-subtle">
          Fita (fórmula da Marinha dos EUA) · medidas de {fmtDay(est.date)}
          {old >= 8 ? ` · há ${old} semanas: meça de novo para atualizar` : ''}
        </p>
      </div>

      <div className="divide-y divide-line border-t border-line">
        {est.leanKg != null && est.leanLow != null && est.leanHigh != null && (
          <Explain
            title="Massa magra estimada"
            className="flex w-full items-center gap-2 text-footnote"
            text={{
              what: 'Tudo o que não é gordura: músculo, osso, água e órgãos. Se o peso sobe e a massa magra sobe junto, o ganho está vindo como músculo.',
              how: 'Peso (tendência mais perto da data das medidas) × (1 − % de gordura). A faixa vem da faixa da %.',
              period: `Medidas de ${fmtDay(est.date)}; peso de ${num(r1(est.weight!))} kg.`,
            }}
          >
            <span className="text-soft">Massa magra</span>{' '}
            <span className="ml-auto tabular-nums">
              <b className="text-fg">≈ {num(r1(est.leanKg))} kg</b> <span className="text-muted">({Math.round(est.leanLow)}–{Math.round(est.leanHigh)})</span>
            </span>
          </Explain>
        )}
        {est.ffmi && (
          <Explain
            title="FFMI (índice de massa magra)"
            className="flex w-full items-center gap-2 text-footnote"
            text={{
              what: 'Massa magra para a sua altura: o "IMC do músculo". Ajuda a ver quanto músculo você tem, independente da gordura. Em homens que treinam sem anabolizantes, passar de 25 é muito raro.',
              how: 'Massa magra ÷ altura² (Kouri e outros, 1995), ajustado para 1,80 m: + 6,1 × (1,8 − altura em metros).',
              note: est.ffmi.high ? `Acima de ${FFMI_HIGH}: provavelmente a % de gordura está subestimada. Confira as medidas (cintura no umbigo, pescoço logo abaixo do pomo de adão).` : undefined,
            }}
          >
            <span className="text-soft">FFMI normalizado</span> <b className="ml-auto tabular-nums text-fg">≈ {fmtNum(est.ffmi.normalized)}</b>
          </Explain>
        )}
        {wht}
      </div>
      {est.ffmi?.high && <p className="text-caption text-soft">FFMI acima de {FFMI_HIGH}: a % de gordura provavelmente está subestimada. Confira as medidas.</p>}

      {ch && (
        <Explain
          title="Mudança na composição"
          className="block w-full text-footnote text-soft"
          text={{
            what: 'A diferença entre a estimativa mais antiga das últimas 12 semanas e a mais nova, pelo mesmo método (fita).',
            how: `Menos de ${FAT_NOISE_PTS} pontos de diferença aparece como "≈ igual": é o tamanho do erro de passar a fita (≈ 1,5 cm de cintura).`,
            period: `De ${fmtDay(ch.from.date)} a ${fmtDay(ch.to.date)} (${Math.max(1, Math.round(ch.days / 7))} semanas).`,
          }}
        >
          Desde {fmtDay(ch.from.date)}: gordura{' '}
          <b className="text-fg tabular-nums">{ch.same ? `≈ igual (${fmtNum(ch.fatDiff, 1, true)} ponto)` : `${fmtNum(ch.fatDiff, 1, true)} pontos`}</b>
          {ch.leanDiff != null && (
            <>
              {' '}· massa magra <b className="text-fg tabular-nums">{fmtNum(ch.leanDiff, 1, true)} kg</b>
            </>
          )}
          {ch.whtDiff != null && (
            <>
              {' '}· cintura ÷ altura <b className="text-fg tabular-nums">{two(ch.from.waistToHeight!.value)} → {two(ch.to.waistToHeight!.value)}</b>
            </>
          )}
        </Explain>
      )}

      {chart.length >= 2 && (
        <div>
          <TrendChart
            points={chart.map((p) => ({ ts: p.date, v: p.fat.value }))}
            band={chart.map((p) => ({ ts: p.date, lo: p.fat.low, hi: p.fat.high }))}
            unit="%"
            connect
            label={`Gordura estimada pela fita, último ano: de ≈ ${pct(chart[0].fat.value)} em ${fmtDay(chart[0].date)} a ≈ ${pct(chart.at(-1)!.fat.value)} em ${fmtDay(chart.at(-1)!.date)}; ${chart.length} estimativas. Faixa provável de ± ${String(err).replace('.', ',')} pontos.`}
          />
          <p className="mt-1 text-caption text-subtle">Só estimativas pela fita, último ano. Faixa clara: valor provável. O % de aparelhos fica em Medidas, separado.</p>
        </div>
      )}
    </Card>
  )
}

/** "O que mudou": alertas e boas notícias do corpo (no máximo 3). Só informam: nada muda sozinho. */
export function BodyAlertsCard() {
  const { state } = useStore()
  const now = useNow()
  const alerts = useMemo(() => bodyAlerts(state.body, state.settings, now), [state.body, state.settings, now])
  if (!alerts.length) return null
  return (
    <Card className="space-y-2">
      <Explain
        heading
        title="O que mudou"
        className="font-bold"
        text={{
          what: 'Sinais tirados do peso e das medidas: alguns pedem atenção, outros são boas notícias. São só avisos: nada muda sozinho no treino nem nas cargas.',
          how: 'Ritmo do peso das últimas 4 semanas; medidas comparadas entre a primeira e a última das últimas ~8 semanas (com 2 semanas ou mais entre elas). Perda de massa magra possível: peso caindo 0,5% por semana ou mais com braço ou coxa 1 cm menores. Cintura subindo: +1,5 cm ou mais no ganho, mais que o dobro do braço e mais que o peito. Ritmo: abaixo de −1% ou acima de +0,5% do peso por semana. Medida estranha: mais de 3 cm em até 7 dias. Recomposição: peso estável, cintura 1,5 cm menor e braço mantido.',
        }}
      >
        O que mudou
      </Explain>
      <ul className="space-y-3">
        {alerts.map((a) => (
          <li key={a.id} className="flex gap-2.5">
            <span
              aria-hidden
              className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-caption font-bold ${
                a.tone === 'good' ? 'bg-accent/15 text-accent-fg' : a.tone === 'attention' ? 'bg-warning/15 text-warning-fg' : 'bg-info/15 text-info-fg'
              }`}
            >
              {a.tone === 'good' ? <IconCheck size={14} /> : a.tone === 'attention' ? '!' : <IconInfo size={14} />}
            </span>
            <div className="min-w-0">
              <p className="text-footnote font-semibold">
                <span className="sr-only">{a.tone === 'good' ? 'Boa notícia: ' : a.tone === 'attention' ? 'Atenção: ' : 'Confira: '}</span>
                {a.title}
              </p>
              <p className="text-footnote text-soft">{a.text}</p>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
