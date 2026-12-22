/**
 * Gera os PNGs do ícone a partir dos SVGs mestres em public/ (sem dependência nova: usa o Playwright do projeto).
 *
 *   node scripts/icones.mjs
 *
 * public/icon.svg          → icon-180.png (Tela de Início do iPhone), icon-192.png, icon-512.png
 * public/icon-maskable.svg → icon-512-maskable.png (símbolo menor, para quem recorta o ícone em círculo)
 * Fundo opaco de canto a canto: o iPhone arredonda os cantos sozinho.
 */
import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const OUT = [
  ['icon.svg', 'icon-180.png', 180],
  ['icon.svg', 'icon-192.png', 192],
  ['icon.svg', 'icon-512.png', 512],
  ['icon-maskable.svg', 'icon-512-maskable.png', 512],
]

const browser = await chromium.launch()
for (const [src, out, size] of OUT) {
  const svg = readFileSync(new URL(`../public/${src}`, import.meta.url), 'utf8')
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 })
  await page.setContent(
    `<html><body style="margin:0;background:#090c0a">${svg.replace('<svg ', `<svg style="display:block;width:${size}px;height:${size}px" `)}</body></html>`,
  )
  await page.screenshot({ path: new URL(`../public/${out}`, import.meta.url).pathname, omitBackground: false })
  await page.close()
  console.log(`${out} (${size}×${size})`)
}
await browser.close()
