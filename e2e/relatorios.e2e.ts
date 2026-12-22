import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { failOnErrors } from './helpers.ts'

/**
 * Relatórios (Semana, Mês, Ano, Ficha) e Jornada com as 12 semanas de exemplo:
 * treinos de 28/09 a 11/12/2026 com uma pausa de 24 dias em novembro (dedo quebrado), relógio em 15/12/2026.
 */
const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')
const SHOTS = process.env.SHOTS

async function openSample(page: Page) {
  // folha de compartilhar e área de transferência simuladas (iguais no Chromium e no WebKit)
  await page.addInitScript(() => {
    const w = window as unknown as { __shared?: string; __copied?: string }
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: (d: { files?: File[] }) => !!d.files?.length })
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (d: { files: File[] }) => {
        w.__shared = `${d.files[0].name}|${d.files[0].type}|${d.files[0].size}`
      },
    })
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { w.__copied = t } } })
  })
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`), fullPage: true })
}

test('relatórios: mês até hoje, mês anterior com pausa, ano, ficha, imagem e texto', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openSample(page)

  // Hoje: sequência de semanas na meta (30/11 e 07/12 com 3 treinos)
  await expect(page.getByText(/Esta semana: 0 de 3 treinos · 2 semanas seguidas na meta/)).toBeVisible()

  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await expect(page.getByRole('heading', { name: /^Relatórios/ })).toBeVisible()
  await expect(page.getByText('2 semanas seguidas na meta · melhor: 6 semanas')).toBeVisible()
  await expect(page.getByText('3 de 3 treinos · meta cumprida')).toBeVisible()
  await shot(page, '01-painel')

  await page.getByRole('group', { name: 'Abrir relatório' }).getByRole('button', { name: 'Mês' }).click()
  const sheet = page.getByRole('dialog', { name: 'Relatório' })
  await expect(sheet.getByText('Dezembro de 2026', { exact: true })).toBeVisible()
  await expect(sheet.getByText('01/12 até hoje (15/12)')).toBeVisible()
  // mês em andamento: compara com o mesmo trecho de novembro
  await expect(sheet.getByText('Comparado com o mesmo trecho do período anterior: 01/11 a 15/11 (15 dias em cada).')).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Próximo mês' })).toBeDisabled()
  await shot(page, '02-dezembro')

  // novembro: pausa de 24 dias dita com clareza; a queda é cinza (▽), nunca laranja nem vermelha
  await sheet.getByRole('button', { name: 'Mês anterior' }).click()
  await expect(sheet.getByText('Novembro de 2026', { exact: true })).toBeVisible()
  await expect(sheet.getByText(/Pausa: 24 dias sem treinar \(06\/11–30\/11\)\. Menos treinos aqui é esperado, não é piora\./)).toBeVisible()
  const treinos = sheet.getByRole('row', { name: /^Treinos por semana/ })
  await expect(treinos).toContainText('▽')
  await expect(treinos.getByText(/com pausa ou lesão/)).toHaveCount(1)
  // a tabela não pinta a queda de laranja nem de vermelho (a pausa explica); vermelho não aparece em lugar nenhum
  await expect(sheet.locator('table .text-warning-fg')).toHaveCount(0)
  await expect(sheet.locator('.text-danger-fg')).toHaveCount(0)
  await shot(page, '03-novembro')

  // copiar texto e imagem (folha de compartilhar simulada)
  await sheet.getByRole('button', { name: 'Copiar texto' }).click()
  await expect(sheet.getByRole('button', { name: 'Copiado' })).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toMatch(/^# Novembro de 2026 \(01\/11 a 30\/11\)/)
  await sheet.getByRole('button', { name: 'Compartilhar imagem' }).click()
  await expect(sheet.getByRole('img', { name: /^Prévia da imagem: Novembro de 2026/ })).toBeVisible({ timeout: 15_000 })
  await expect(sheet.getByRole('switch', { name: 'Incluir peso e cintura' })).toHaveAttribute('aria-checked', 'false')
  if (SHOTS) {
    const src = await sheet.getByRole('img', { name: /^Prévia da imagem/ }).getAttribute('src')
    const b64 = await page.evaluate(async (u) => {
      const buf = new Uint8Array(await (await fetch(u!)).arrayBuffer())
      let bin = ''
      for (const x of buf) bin += String.fromCharCode(x)
      return btoa(bin)
    }, src)
    const { writeFileSync } = await import('node:fs')
    writeFileSync(join(SHOTS, '04-imagem-gerada.png'), Buffer.from(b64, 'base64'))
  }
  await sheet.getByRole('button', { name: 'Compartilhar', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shared?: string }).__shared)).toMatch(/^gymapp-relatorio-2026-11\.png\|image\/png\|\d{4,}$/)

  // ano e ficha
  await sheet.getByRole('button', { name: 'Ano', exact: true }).click()
  await expect(sheet.getByText('2026', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Treinos por mês')).toBeVisible()
  await expect(sheet.getByText(/^Desde 28\/09, quando você começou/)).toBeVisible()
  await shot(page, '05-ano')
  await sheet.getByRole('button', { name: 'Ficha', exact: true }).click()
  await expect(sheet.getByText('Ficha 1', { exact: true })).toBeVisible()
  await expect(sheet.getByText('Primeira ficha registrada: ainda não há outra para comparar.')).toBeVisible()
  await expect(sheet.getByText('1RM estimado: começo → fim da ficha')).toBeVisible()
  await shot(page, '06-ficha')

  // semana anterior pela seta
  await sheet.getByRole('button', { name: 'Semana', exact: true }).click()
  await expect(sheet.getByText('Semana de 07/12 a 13/12')).toBeVisible()
  await sheet.getByRole('button', { name: 'Semana anterior' }).click()
  await expect(sheet.getByText('Semana de 30/11 a 06/12')).toBeVisible()
  noErrors()
})

test('Hoje: "Ver relatório completo" abre a semana passada', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Ver relatório completo' }).click()
  await expect(page.getByRole('dialog', { name: 'Relatório' }).getByText('Semana de 07/12 a 13/12')).toBeVisible()
})

test('Histórico: semanas na meta no calendário', async ({ page }) => {
  await openSample(page)
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await expect(page.getByText(/Calendário das últimas 12 semanas: \d+ treinos, \d+ semanas na meta/)).toBeAttached()
})

test('Jornada: história, filtros, por ficha e pausa com o que aconteceu', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openSample(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Jornada', exact: true }).click()
  await expect(page.getByText(/^Desde 28\/09\/2026: 24 treinos · 1 ficha · \d+ recordes · peso 83,\d → 8\d,\d kg · cintura 90 → 8\d,\d cm$/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dezembro de 2026' })).toBeVisible()
  // no máximo 4 recordes por mês à vista; o resto em "Ver todos"
  await expect(page.getByRole('button', { name: /^Ver todos os \d+ recordes$/ }).first()).toBeVisible()
  await shot(page, '07-jornada')

  await page.getByRole('group', { name: 'Mostrar na Jornada' }).getByRole('button', { name: 'Pausas e lesões' }).click()
  await expect(page.getByRole('button', { name: 'Pausas e lesões' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Pausa de 24 dias (06/11 a 30/11)')).toBeVisible()
  await expect(page.getByText('durante: Quebrei o dedo')).toBeVisible()
  await expect(page.getByText(/^★/)).toHaveCount(0)
  await shot(page, '08-jornada-pausas')

  await page.getByRole('button', { name: 'Fotos e corpo' }).click()
  await expect(page.getByText(/^Medidas: peito 104 · cintura 90 · quadril 100 · braço 37 · coxa 58 cm$/)).toBeVisible()

  await page.getByRole('button', { name: 'Tudo', exact: true }).click()
  await page.getByRole('button', { name: 'Por ficha' }).click()
  await expect(page.getByRole('heading', { name: 'Ficha 1' })).toBeVisible()
  await expect(page.getByText('desde 28/09 · atual')).toBeVisible()
  await shot(page, '09-jornada-ficha')
  noErrors()
})
