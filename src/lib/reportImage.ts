import type { PeriodReport } from '../domain/reports'
import { bodyLine, highlightText, muscleLines, musclesTitle, periodSubtitle, periodTitle, prLine, streakText, summaryLine } from '../domain/reportText'
import { num } from './format'

/*
 * Imagem de um relatório para compartilhar (Mensagens, Fotos…), desenhada no próprio iPhone num <canvas>.
 * Sem serviço externo e sem dependência nova. O PNG do canvas não leva localização nem EXIF.
 * Privacidade por padrão: só números de treino. Nunca entram fotos, notas, check-in, dor/lesão nem nome.
 * Peso e cintura só com a opção "Incluir peso e cintura" ligada (desligada a cada vez que abre).
 */

export interface ImageModel {
  title: string
  subtitle: string
  tiles: { value: string; label: string }[]
  /** Linhas de baixo, na ordem */
  lines: { text: string; tone: 'accent' | 'fg' | 'muted' }[]
  footer: string
  /** Texto alternativo da prévia (VoiceOver) */
  alt: string
}

export interface ImageOptions {
  includeBody?: boolean
}

/** O que vai na imagem, na ordem. Função pura: o teste de privacidade olha só para isto. */
export function reportImageModel(r: PeriodReport, opts: ImageOptions = {}): ImageModel {
  const s = r.stats
  const tiles: ImageModel['tiles'] = [{ value: String(s.workouts), label: s.workouts === 1 ? 'treino' : 'treinos' }]
  if (r.weeksCounted > 0) tiles.push({ value: `${r.weeksMet}/${r.weeksCounted}`, label: 'semanas na meta' })
  else if (r.period.kind === 'week') tiles.push({ value: `${s.workouts}/${r.streak.thisWeek.goal}`, label: 'da meta' })
  tiles.push({ value: String(r.prs.length), label: r.prs.length === 1 ? 'recorde' : 'recordes' })
  tiles.push({ value: num(Math.round(s.sets)), label: 'séries' })

  const lines: ImageModel['lines'] = [{ text: summaryLine(r), tone: 'fg' }]
  // a sequência é de hoje: só faz sentido no período em andamento
  if (r.inProgress) lines.push({ text: streakText(r.streak), tone: 'accent' })
  if (r.highlight) lines.push({ text: `Destaque: ${highlightText(r.highlight)}`, tone: 'fg' })
  // pausa: só quantos dias (nada de lesão, que é dado de saúde)
  if (r.pausedDays > 0) lines.push({ text: `Inclui ${r.pausedDays} dias de pausa`, tone: 'muted' })
  for (const p of r.prs.slice(0, 5)) lines.push({ text: `★ ${prLine(p)}`, tone: 'fg' })
  if (r.prs.length > 5) lines.push({ text: `e mais ${r.prs.length - 5} recordes`, tone: 'muted' })
  const m = muscleLines(r, 5)
  if (m.length) lines.push({ text: `${musclesTitle(r)}: ${m.join(' · ')}`, tone: 'muted' })
  if (opts.includeBody) {
    const b = bodyLine(r)
    if (b) lines.push({ text: b, tone: 'muted' })
  }
  const title = periodTitle(r.period)
  const subtitle = periodSubtitle(r)
  const alt = [title, subtitle, ...tiles.map((t) => `${t.value} ${t.label}`), ...lines.map((l) => l.text)].join('. ')
  return { title, subtitle, tiles, lines, footer: 'GymApp', alt }
}

// ---------------------------------------------------------------- desenho (não testado: precisa de um navegador)

const W = 1080
const H = 1350

const token = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

/** Corta o texto com "…" para caber na largura. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number): string {
  if (ctx.measureText(text).width <= max) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > max) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}

/** Quebra o texto em até `maxLines` linhas. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number, maxLines: number): string[] {
  const words = text.split(' ')
  const out: string[] = []
  let line = ''
  for (const w of words) {
    const next = line ? `${line} ${w}` : w
    if (ctx.measureText(next).width <= max || !line) line = next
    else {
      out.push(line)
      line = w
    }
  }
  if (line) out.push(line)
  if (out.length > maxLines) {
    const rest = out.slice(maxLines - 1).join(' ')
    return [...out.slice(0, maxLines - 1), fit(ctx, rest, max)]
  }
  return out
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Desenha a imagem (1080 × 1350, PNG) com as cores do app. */
export async function renderReportImage(m: ImageModel): Promise<Blob> {
  const display = '"GymApp Display", -apple-system, system-ui, sans-serif'
  const sans = '-apple-system, BlinkMacSystemFont, "SF Pro Text", system-ui, sans-serif'
  try {
    // nunca espera a fonte para sempre: em 1,5 s sem ela, desenha com a do sistema
    await Promise.race([document.fonts?.load(`800 72px "GymApp Display"`), new Promise((res) => setTimeout(res, 1500))])
  } catch {
    // sem a fonte própria, usa a do sistema
  }
  const c = {
    bg: token('--color-bg', '#090c0a'),
    surface: token('--color-surface', '#151815'),
    surface2: token('--color-surface-2', '#222623'),
    fg: token('--color-fg', '#fafaf6'),
    muted: token('--color-muted', '#bfc2bc'),
    accent: token('--color-accent', '#c1f142'),
    accentFg: token('--color-accent-fg', '#c4f252'),
  }
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Este aparelho não conseguiu desenhar a imagem')
  ctx.fillStyle = c.bg
  ctx.fillRect(0, 0, W, H)
  const pad = 72
  let y = pad

  // marca: fio lima + nome
  ctx.fillStyle = c.accent
  roundRect(ctx, pad, y, 96, 10, 5)
  ctx.fill()
  y += 64
  ctx.fillStyle = c.fg
  ctx.textBaseline = 'alphabetic'
  ctx.font = `800 80px ${display}`
  ctx.fillText(fit(ctx, m.title, W - 2 * pad), pad, y + 40)
  y += 88
  ctx.fillStyle = c.muted
  ctx.font = `500 36px ${sans}`
  ctx.fillText(fit(ctx, m.subtitle, W - 2 * pad), pad, y + 20)
  y += 60

  // placas com os números (a fresta entre elas é a cor do fundo)
  const gap = 16
  const tw = (W - 2 * pad - gap * (m.tiles.length - 1)) / m.tiles.length
  const th = 200
  m.tiles.forEach((t, i) => {
    const x = pad + i * (tw + gap)
    ctx.fillStyle = c.surface
    roundRect(ctx, x, y, tw, th, 28)
    ctx.fill()
    ctx.fillStyle = i === 0 ? c.accentFg : c.fg
    ctx.font = `800 88px ${display}`
    ctx.fillText(fit(ctx, t.value, tw - 40), x + 24, y + 108)
    ctx.fillStyle = c.muted
    ctx.font = `500 28px ${sans}`
    wrap(ctx, t.label, tw - 40, 2).forEach((l, k) => ctx.fillText(l, x + 24, y + 150 + k * 32))
  })
  y += th + 48

  // linhas
  const bottom = H - pad - 60
  for (const l of m.lines) {
    ctx.font = l.tone === 'fg' ? `600 38px ${sans}` : `500 34px ${sans}`
    ctx.fillStyle = l.tone === 'accent' ? c.accentFg : l.tone === 'fg' ? c.fg : c.muted
    const rows = wrap(ctx, l.text, W - 2 * pad, 2)
    const lh = l.tone === 'fg' ? 48 : 44
    if (y + rows.length * lh > bottom) break
    for (const r of rows) {
      ctx.fillText(r, pad, y + 36)
      y += lh
    }
    y += 14
  }

  // rodapé
  ctx.fillStyle = c.surface2
  ctx.fillRect(pad, H - pad - 40, W - 2 * pad, 2)
  ctx.fillStyle = c.muted
  ctx.font = `700 30px ${display}`
  ctx.fillText(m.footer, pad, H - pad + 8)

  return new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Falha ao gerar a imagem'))), 'image/png'))
}

/** Abre a folha de compartilhar do iPhone com a imagem; sem ela, baixa o arquivo. */
export async function shareImage(blob: Blob, name: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], name, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
  return 'downloaded'
}

/** Nome do arquivo: gymapp-relatorio-2026-12.png */
export function imageFileName(r: PeriodReport): string {
  const d = new Date(r.period.from)
  const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const tag = r.period.kind === 'year' ? String(d.getFullYear()) : r.period.kind === 'month' ? ymd.slice(0, 7) : ymd
  return `gymapp-relatorio-${tag}.png`
}
