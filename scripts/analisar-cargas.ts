/**
 * Análise de cargas e afastamentos a partir de um backup do GymApp.
 *
 *   npx jiti scripts/analisar-cargas.ts ~/Downloads/gymapp-backup-AAAA-MM-DD.json
 *
 * Só LÊ o arquivo e imprime um relatório em markdown na tela. Não grava arquivo nenhum,
 * não envia nada pela internet e não muda o app. Explicação de cada número: docs/ANALISE-CARGAS.md.
 * Opções: --min-dias N (pausas listadas, padrão 7) · --min-analise N (pausas analisadas exercício a exercício, padrão 14)
 */
import { readFileSync } from 'node:fs'
import { migrateData } from '../src/db/migrate'
import { entriesFor, type Entry } from '../src/domain/signals'
import { RETURN_RULES, breakDiscount, rampDays } from '../src/domain/retorno'
import { bodyPartInput, usesBodyPart } from '../src/domain/bodyParts'
import { trainingBreaks, type TrainingBreak } from '../src/domain/breaks'
import { MUSCLE_LABEL } from '../src/domain/muscles'
import type { AppState, Exercise, LibraryExercise } from '../src/types'

const DAY = 86_400_000
const WEEK = 7 * DAY

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(name)
  const v = i > 0 ? Number(process.argv[i + 1]) : NaN
  return Number.isFinite(v) ? v : fallback
}

const file = process.argv.slice(2).find((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'))
if (!file) {
  console.error('Uso: npx jiti scripts/analisar-cargas.ts <arquivo-de-backup.json> [--min-dias 7] [--min-analise 14]')
  process.exit(1)
}
const MIN_DAYS = arg('--min-dias', 7)
const MIN_ANALYSIS = arg('--min-analise', 14)

let state: AppState
try {
  state = migrateData(JSON.parse(readFileSync(file, 'utf8')))
} catch (e) {
  console.error(`Não consegui ler o backup: ${(e as Error).message}`)
  process.exit(1)
}

// ---------- utilidades ----------
const fmtDate = (ts: number) => new Date(ts).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
const n1 = (x: number) => (Math.round(x * 10) / 10).toString().replace('.', ',')
const pct = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(Math.round(x * 100))}%`
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : NaN)
const median = (xs: number[]) => {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2
}
const table = (head: string[], rows: (string | number)[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n')

/** Definição mais recente de cada exercício (nome, equipamento, incremento). */
const defs = new Map<string, Exercise>()
for (const s of [...state.sessions].sort((a, b) => a.startedAt - b.startedAt))
  for (const b of s.blocks) for (const e of b.exercises) defs.set(e.exerciseId, e.def)
for (const w of state.workouts) for (const b of w.blocks) for (const e of b.exercises) defs.set(e.id, e)
const lib = new Map<string, LibraryExercise>(state.library.map((l) => [l.id, l]))
const nameOf = (id: string) => lib.get(id)?.name ?? defs.get(id)?.name ?? id
const isGrip = (id: string) => {
  const d = defs.get(id)
  return d ? usesBodyPart(bodyPartInput(d, state.library), 'hand') : false
}
const ids = [...defs.keys()].filter((id) => entriesFor(state.sessions, id).length > 0)

const finished = state.sessions.filter((s) => s.finishedAt).sort((a, b) => a.startedAt - b.startedAt)
const out: string[] = []
const p = (s = '') => out.push(s)

// ---------- 1. resumo ----------
p('# Análise de cargas e afastamentos')
p()
if (!finished.length) {
  p('Nenhum treino finalizado no backup.')
  console.log(out.join('\n'))
  process.exit(0)
}
const first = finished[0].startedAt
const last = finished[finished.length - 1].startedAt
const weeks = Math.max(1, (last - first) / WEEK)
p(`Backup de ${fmtDate(first)} a ${fmtDate(last)}: **${finished.length} treinos** em ${n1(weeks)} semanas (${n1(finished.length / weeks)} por semana), ${ids.length} exercícios com carga.`)
p()

// ---------- 2. pausas ----------
const gaps = trainingBreaks(state.sessions, last, MIN_DAYS).filter((g) => g.to <= last)
p(`## 1. Pausas (≥ ${MIN_DAYS} dias sem treinar nada)`)
p()
const events = state.events ?? []
const eventNear = (g: TrainingBreak) =>
  events.filter((e) => e.date >= g.from - 7 * DAY && e.date <= g.to).map((e) => (e.kind === 'injury' ? `lesão: ${e.title}` : e.title)).join('; ')
if (!gaps.length) p('Nenhuma pausa desse tamanho.')
else
  p(
    table(
      ['Último treino', 'Volta', 'Dias', 'Semanas', 'Desconto do app hoje', 'Marcos na Jornada'],
      gaps.map((g) => [fmtDate(g.from), fmtDate(g.to), g.days, n1(g.days / 7), `−${Math.round(breakDiscount(g.days) * 100)}%`, eventNear(g) || '—']),
    ),
  )
p()

// ---------- 3. exercício a exercício ----------
interface Drop {
  id: string
  gapDays: number
  ref: number
  first: number
  drop: number
  dropE1rm: number
  sessionsBack: number | null
  weeksBack: number | null
  grip: boolean
}
const drops: Drop[] = []
const analysed = gaps.filter((g) => g.days >= MIN_ANALYSIS)
p(`## 2. Queda e volta da carga, exercício a exercício (pausas ≥ ${MIN_ANALYSIS} dias)`)
p()
p('Carga de antes = maior carga de trabalho nas 4 semanas antes da pausa (é a base do desconto do app, não o recorde).')
p()
for (const g of analysed) {
  const rows: (string | number)[][] = []
  for (const id of ids) {
    const es = entriesFor(state.sessions, id)
    const before = es.filter((e) => e.ts <= g.from && e.ts >= g.from - RETURN_RULES.referenceWindowDays * DAY)
    const after = es.filter((e) => e.ts >= g.to)
    if (!before.length || !after.length || after[0].ts - g.to > 28 * DAY) continue
    const ref = Math.max(...before.map((e) => e.maxLoad))
    const refE1rm = Math.max(...before.map((e) => e.bestE1rm))
    const firstAfter = after[0]
    const backIdx = after.findIndex((e) => e.maxLoad >= ref)
    const d: Drop = {
      id,
      gapDays: g.days,
      ref,
      first: firstAfter.maxLoad,
      drop: firstAfter.maxLoad / ref - 1,
      dropE1rm: firstAfter.bestE1rm / refE1rm - 1,
      sessionsBack: backIdx === -1 ? null : backIdx,
      weeksBack: backIdx === -1 ? null : (after[backIdx].ts - g.to) / WEEK,
      grip: isGrip(id),
    }
    drops.push(d)
    rows.push([
      nameOf(id) + (d.grip ? ' ✋' : ''),
      `${n1(ref)} kg`,
      `${n1(d.first)} kg`,
      pct(d.drop),
      pct(d.dropE1rm),
      d.sessionsBack == null ? `ainda não (${after.length} treinos)` : d.sessionsBack === 0 ? 'já no 1º treino' : `${d.sessionsBack} treinos / ${n1(d.weeksBack!)} sem`,
    ])
  }
  p(`### Pausa de ${g.days} dias (${fmtDate(g.from)} → ${fmtDate(g.to)})`)
  p()
  p(`App hoje: desconto de −${Math.round(breakDiscount(g.days) * 100)}% e volta prevista em ~${n1(rampDays(g.days) / 7)} semanas (metade do tempo parado).`)
  p()
  p(rows.length ? table(['Exercício (✋ = pegada)', 'Carga de antes', '1º treino na volta', 'Queda (carga)', 'Queda (1RM est.)', 'Voltou à carga de antes'], rows) : 'Nenhum exercício treinado antes e logo depois desta pausa.')
  p()
}

// ---------- 4. pegada ----------
p('## 3. Exercícios de pegada caíram mais?')
p()
const grip = drops.filter((d) => d.grip)
const other = drops.filter((d) => !d.grip)
const back = (ds: Drop[]) => ds.filter((d) => d.weeksBack != null).map((d) => d.weeksBack!)
if (!grip.length || !other.length) p('Dados insuficientes (precisa de pausas com exercícios de pegada e sem pegada antes e depois).')
else {
  p(
    table(
      ['Grupo', 'Registros', 'Queda média (carga)', 'Queda mediana', 'Queda média (1RM est.)', 'Semanas para voltar (mediana)'],
      [
        ['Pegada (halter, barra, puxada, remada, rosca)', grip.length, pct(mean(grip.map((d) => d.drop))), pct(median(grip.map((d) => d.drop))), pct(mean(grip.map((d) => d.dropE1rm))), back(grip).length ? n1(median(back(grip))) : '—'],
        ['Sem pegada (máquinas, polia de empurrar, leg press)', other.length, pct(mean(other.map((d) => d.drop))), pct(median(other.map((d) => d.drop))), pct(mean(other.map((d) => d.dropE1rm))), back(other).length ? n1(median(back(other))) : '—'],
      ],
    ),
  )
  const diff = mean(grip.map((d) => d.drop)) - mean(other.map((d) => d.drop))
  p()
  p(diff < -0.03 ? `Sim: os de pegada caíram ${Math.round(-diff * 100)} pontos a mais em média.` : 'Diferença pequena (menos de 3 pontos).')
}
p()

// ---------- 5. proporções ----------
p('## 4. Proporções reais entre exercícios parecidos')
p()
p('1RM estimado (Epley) de cada exercício nas últimas 8 semanas em que foi feito, dividido pelo do exercício de referência do mesmo grupo (o de maior 1RM). Mesma convenção de carga do app: halter = 1 halter; barra, polia, máquina e leg press = total.')
p()
const recentE1rm = (es: Entry[]) => {
  const lastTs = es[es.length - 1].ts
  return Math.max(...es.filter((e) => e.ts >= lastTs - 56 * DAY).map((e) => e.bestE1rm))
}
const groups = new Map<string, { id: string; e1rm: number }[]>()
for (const id of ids) {
  const l = lib.get(id)
  const key = l?.pattern ? `padrão ${l.pattern}` : l ? MUSCLE_LABEL[l.muscle] : '?'
  const list = groups.get(key) ?? []
  list.push({ id, e1rm: recentE1rm(entriesFor(state.sessions, id)) })
  groups.set(key, list)
}
const ratioRows: (string | number)[][] = []
for (const [key, list] of [...groups].sort()) {
  if (list.length < 2) continue
  const anchor = list.reduce((a, b) => (b.e1rm > a.e1rm ? b : a))
  for (const x of list.sort((a, b) => b.e1rm - a.e1rm))
    ratioRows.push([key, nameOf(x.id), defs.get(x.id)?.equipment ?? '?', `${n1(x.e1rm)} kg`, x === anchor ? 'referência' : (Math.round((x.e1rm / anchor.e1rm) * 100) / 100).toString().replace('.', ',')])
}
p(ratioRows.length ? table(['Grupo', 'Exercício', 'Equipamento', '1RM est. recente', 'Proporção'], ratioRows) : 'Nenhum grupo com 2 ou mais exercícios.')
p()

// ---------- 6. calibração ----------
p('## 5. Calibração: o app × os seus dados')
p()
if (!drops.length) p('Sem pausas analisáveis ainda: o app segue com os valores da literatura (docs/CARGA-RETORNO.md).')
else {
  const rows = analysed.map((g) => {
    const ds = drops.filter((d) => d.gapDays === g.days)
    const wb = back(ds)
    return [
      `${g.days} dias`,
      `−${Math.round(breakDiscount(g.days) * 100)}%`,
      ds.length ? pct(mean(ds.map((d) => d.drop))) : '—',
      ds.length ? pct(mean(ds.map((d) => d.dropE1rm))) : '—',
      `${n1(rampDays(g.days) / 7)} sem`,
      wb.length ? `${n1(median(wb))} sem (${wb.length} de ${ds.length} voltaram)` : `nenhum voltou ainda (${ds.length})`,
    ]
  })
  p(table(['Pausa', 'Desconto do app', 'Sua queda (carga)', 'Sua queda (1RM est.)', 'Volta prevista', 'Sua volta (mediana)'], rows))
  p()
  p('Como ler: se a sua queda real for bem menor que o desconto do app, o app está conservador demais (e vice-versa).')
  p('A queda de carga mostra o que você escolheu levantar; a de 1RM estimado inclui as repetições e mede melhor a força.')
  p('Para recalibrar, mude a tabela RETURN_RULES em src/domain/retorno.ts (um lugar só) e rode `npm test`.')
}
p()
p('_Relatório gerado só na tela, a partir do arquivo indicado. Nada foi gravado nem enviado._')

console.log(out.join('\n'))
