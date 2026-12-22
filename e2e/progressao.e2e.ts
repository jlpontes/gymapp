import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { failOnErrors, skipTimer } from './helpers.ts'

/** 12 semanas de exemplo (as mesmas das capturas): pausa de 3 semanas no meio, Cluster, Myo e supersérie. */
const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')
const SHOTS = process.env.E2E_SHOTS

async function audit(page: Page, screen: string) {
  await page.waitForTimeout(250)
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const violations = axe.violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  const problems = await page.evaluate(() => {
    const out: string[] = []
    if (document.documentElement.scrollWidth > window.innerWidth) out.push(`página com ${document.documentElement.scrollWidth}px de largura`)
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"], summary')) {
      if (el.closest('.sr-only') || el.matches(':disabled') || el.hasAttribute('data-small-target-ok')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      if (r.width < 44 || r.height < 44) out.push(`alvo ${Math.round(r.width)}×${Math.round(r.height)} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`)
      if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`fora da tela: "${(el.textContent ?? '').trim().slice(0, 30)}"`)
    }
    return out
  })
  expect(violations, `${screen}: acessibilidade`).toEqual([])
  expect(problems, `${screen}: alvos e largura`).toEqual([])
  if (SHOTS) await page.screenshot({ path: join(SHOTS, `${screen}.png`), fullPage: true })
}

async function openSample(page: Page, scale?: string) {
  if (scale) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), scale)
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
}

for (const scale of [undefined, '1.3']) {
  const tag = scale ? ' (texto 130%)' : ''
  test(`prévia das cargas no Hoje e "Próxima vez" no resumo${tag}`, async ({ page }) => {
    test.setTimeout(60_000)
    const noErrors = failOnErrors(page)
    await openSample(page, scale)
    // Hoje: o próximo treino mostra com quanto cada exercício começa, e por quê
    await expect(page.getByText('Cargas: 3 sobem · 1 repete')).toBeVisible()
    const desenv = page.locator('li').filter({ hasText: 'Desenvolvimento com Halteres' })
    await expect(desenv.getByText(/sobe para 22 kg · volta de pausa/)).toBeVisible()
    await expect(page.getByText(/Nada muda sem o seu toque/)).toBeVisible()
    await audit(page, `Hoje · prévia das cargas${tag}`)

    await page.getByRole('button', { name: 'Começar treino' }).click()
    const ok = page.getByRole('button', { name: /^Estou bem/ })
    if (await ok.waitFor({ timeout: 3000 }).then(() => true, () => false)) await ok.click()
    // a prévia não aplicou nada: o treino traz a mesma carga num botão, que só vale com toque
    await expect(page.getByRole('button', { name: 'Subir para 22 kg?' })).toBeVisible()
    // uma série do Cluster, com a carga de sempre (20 kg), e finalizar
    for (const b of [1, 2, 3]) {
      await page.getByRole('button', { name: new RegExp(`^Bloco ${b} da série 1,`) }).click()
      await skipTimer(page)
    }
    await page.getByRole('button', { name: 'Finalizar' }).click()
    await page.getByRole('button', { name: 'Salvar' }).click()
    await expect(page.getByRole('heading', { name: 'Treino salvo ✓' })).toBeVisible()
    // série incompleta e sem RIR: a próxima vez repete os 20 kg e diz o que faltou
    await expect(page.getByText(/^Próxima vez: =? ?repete 20 kg · Não sobe: a 2ª e a 3ª séries não foram feitas; faltou anotar o RIR/)).toBeVisible()
    await audit(page, `Resumo · próxima vez${tag}`)
    noErrors()
  })
}
