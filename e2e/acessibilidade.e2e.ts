import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fixture, openApp, skipTimer } from './helpers.ts'

/**
 * Revisão de acessibilidade automática:
 * - axe (WCAG 2.2 A/AA): nomes para o VoiceOver, contraste, estrutura;
 * - alvos de toque com pelo menos 44 × 44 pt (recomendação da Apple).
 */
const REPORT = !!process.env.A11Y_REPORT

async function audit(page: Page, screen: string) {
  await page.waitForTimeout(250) // espera as transições de cor terminarem
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze()
  const violations = axe.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.length}× ${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}`)
  const small = await page.evaluate(() => {
    const out: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, select, [role="button"], summary')) {
      if (el.closest('.sr-only') || el.classList.contains('sr-only') || el.matches(':disabled') || el.hasAttribute('data-small-target-ok')) continue
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0) continue
      const st = getComputedStyle(el)
      if (st.visibility === 'hidden' || st.display === 'none') continue
      if (r.width < 44 || r.height < 44) out.push(`${Math.round(r.width)}×${Math.round(r.height)} ${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`)
    }
    return [...new Set(out)]
  })
  if (REPORT) console.log(`\n### ${screen}\naxe: ${violations.length ? '\n  ' + violations.join('\n  ') : 'ok'}\nalvos < 44pt: ${small.length ? '\n  ' + small.join('\n  ') : 'ok'}`)
  else {
    expect(violations, `${screen}: problemas de acessibilidade`).toEqual([])
    expect(small, `${screen}: alvos de toque menores que 44 pt`).toEqual([])
  }
}

test('todas as telas passam na revisão de acessibilidade', async ({ page }) => {
  test.setTimeout(90_000)
  await openApp(page)
  // com histórico, para os painéis terem conteúdo
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await audit(page, 'Ajustes')
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v4.json'))
  await audit(page, 'Ajustes · prévia do backup')
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  // o backup traz um treino em andamento: descarta para ver o Hoje
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await audit(page, 'Treino em andamento (do backup)')
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
  await audit(page, 'Hoje')
  for (const tab of ['Progresso', 'Histórico', 'Rotina']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await audit(page, tab)
  }
  for (const seg of ['Exercícios', 'Corpo', 'Jornada']) {
    await page.getByRole('button', { name: 'Progresso', exact: true }).click()
    await page.getByRole('button', { name: seg, exact: true }).click()
    await audit(page, `Progresso · ${seg}`)
  }
  await page.getByRole('button', { name: 'Rotina', exact: true }).click()
  for (const seg of ['Biblioteca', 'Versões']) {
    await page.getByRole('button', { name: seg, exact: true }).click()
    await audit(page, `Rotina · ${seg}`)
  }
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await page.getByRole('button', { name: /Treino [ABC] —/ }).first().click()
  await audit(page, 'Histórico · treino aberto')
  await page.keyboard.press('Escape')
  await page.goto('./')
  // treino A (tem Cluster, para aparecer a micropausa)
  await page.getByRole('button', { name: /Treino A — Ombros e Tronco/ }).click()
  // check-in "como estou hoje?" (só aparece com histórico)
  await page.getByRole('button', { name: 'Dor ou lesão' }).click()
  await audit(page, 'Check-in do dia')
  await page.getByRole('button', { name: 'Dor ou lesão' }).click()
  await page.getByRole('button', { name: /^Estou bem/ }).click()
  await page.getByRole('button', { name: /^Bloco 1 da série 1,/ }).click()
  await audit(page, 'Treino · com timer')
  await skipTimer(page)
  await page.getByRole('button', { name: 'Finalizar' }).click()
  await audit(page, 'Treino · confirmar')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await audit(page, 'Resumo do treino')
})
