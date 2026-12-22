import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Percorre todas as telas e um Treino A completo, como no uso real, e salva capturas 440×956.
 * Conta os toques do treino (cliques + campos preenchidos; "Pular" do timer não conta, porque no
 * uso real o descanso acaba sozinho) e grava em toques.json, para comparar antes e depois.
 * Texto maior: CAPTURAS_TEXTO=1.3 npm run capturas (ou 1.15).
 */
const OUT = process.env.CAPTURAS_DIR ?? join(import.meta.dirname, '../../capturas')
const AMOSTRA = join(import.meta.dirname, '../amostra/amostra-12-semanas.json')
mkdirSync(OUT, { recursive: true })

let n = 0
async function shot(page: Page, name: string, fullPage = false) {
  await page.waitForTimeout(300)
  n++
  await page.screenshot({ path: join(OUT, `${String(n).padStart(2, '0')}-${name}.png`), fullPage })
}

test.use({ timezoneId: 'America/Sao_Paulo' })

test('capturas de todas as telas e toques do Treino A', async ({ page }) => {
  test.setTimeout(180_000)
  // CAPTURAS_TEXTO=1.3: as mesmas capturas com o texto a 130% (Dynamic Type, ver src/lib/device.ts)
  if (process.env.CAPTURAS_TEXTO) await page.addInitScript((s) => localStorage.setItem('gymapp:text-size', s), process.env.CAPTURAS_TEXTO)
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await expect(page.getByRole('button', { name: 'Ajustes' })).toBeVisible()
  await shot(page, 'hoje-vazio')

  // importa 12 semanas de exemplo
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await shot(page, 'ajustes', true)
  await page.getByRole('button', { name: 'Voltar' }).click()

  await shot(page, 'hoje', true)
  for (const tab of ['Progresso', 'Histórico', 'Rotina']) {
    await page.getByRole('button', { name: tab, exact: true }).click()
    await shot(page, tab.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), true)
  }
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  for (const seg of ['Exercícios', 'Corpo', 'Jornada']) {
    await page.getByRole('button', { name: seg, exact: true }).click()
    await shot(page, `progresso-${seg.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')}`, true)
  }
  // página de um exercício
  await page.getByRole('button', { name: 'Exercícios', exact: true }).click()
  await page.getByRole('button', { name: /Leg Press/ }).first().click()
  await shot(page, 'exercicio-leg-press', true)
  await page.getByRole('button', { name: 'Voltar' }).click()

  // um treino do histórico
  await page.getByRole('button', { name: 'Histórico', exact: true }).click()
  await page.getByRole('button', { name: /Treino/ }).first().click()
  await shot(page, 'historico-treino', true)
  await page.getByRole('button', { name: 'Fechar' }).click()

  // Treino A completo, contando toques
  let taps = 0
  const tap = async (name: string | RegExp, opts: { exact?: boolean; nth?: number } = {}) => {
    const b = page.getByRole('button', { name, exact: opts.exact })
    await (opts.nth != null ? b.nth(opts.nth) : b.first()).click()
    taps++
  }
  const waitRest = async () => {
    const skip = page.getByRole('button', { name: 'Pular' })
    if (await skip.isVisible()) await skip.click()
  }
  await page.getByRole('button', { name: 'Hoje', exact: true }).click()
  await tap('Começar treino')
  // check-in do dia (frente Estado do dia), quando existe: "Estou bem" é o mínimo realista
  const ok = page.getByRole('button', { name: /^Estou bem/ })
  if (await ok.waitFor({ timeout: 3000 }).then(() => true, () => false)) await tap(/^Estou bem/)
  await expect(page.getByRole('heading', { name: /Treino A/ })).toBeVisible()
  await shot(page, 'treino-cluster')
  // aceita a sugestão se houver
  const up = page.getByRole('button', { name: /Subir para/ })
  if (await up.first().isVisible()) await tap(/Subir para/)
  // Cluster: 9 miniblocos; o último vai junto com o RIR (um toque conclui e anota)
  for (const s of [1, 2, 3]) for (const b of [1, 2, 3]) {
    if (s === 3 && b === 3) break
    await tap(new RegExp(`^Bloco ${b} da série ${s},`))
    if (s === 1 && b === 1) await shot(page, 'treino-micropausa')
    await waitRest()
  }
  await shot(page, 'treino-cluster-rir')
  await tap('2', { exact: true })
  await waitRest()
  // supersérie
  await expect(page.getByText(/Supersérie/).first()).toBeVisible()
  await shot(page, 'treino-supersserie')
  for (let i = 0; i < 2; i++) if (await page.getByRole('button', { name: /Subir para/ }).first().isVisible()) await tap(/Subir para/)
  for (let r = 0; r < 2; r++) {
    await tap('Concluir série')
    await waitRest()
    await tap('Concluir série')
    // a doca do descanso (depois do A2), com o "A seguir"
    if (r === 0) await shot(page, 'treino-descanso')
    await waitRest()
  }
  // última rodada: o RIR de cada um conclui a série (A1, depois A2)
  await shot(page, 'treino-supersserie-rir')
  await tap('2', { exact: true, nth: 0 })
  await tap('2', { exact: true, nth: 1 })
  await waitRest()
  // Myo-Reps guiado
  await expect(page.getByRole('region', { name: 'Ativação' })).toBeVisible()
  await shot(page, 'treino-myo-antes')
  if (await page.getByRole('button', { name: /Subir para/ }).first().isVisible()) await tap(/Subir para/)
  await tap(/^Concluir ativação/)
  await shot(page, 'treino-myo-micropausa')
  await waitRest()
  for (const m of [1, 2, 3, 4]) {
    if (m === 2) await shot(page, 'treino-myo-mini2')
    await tap('Fiz 4', { exact: true })
    await waitRest()
  }
  await shot(page, 'treino-myo-fim')
  await tap('2', { exact: true })
  await expect(page.getByRole('button', { name: 'Salvar treino' })).toBeVisible()
  await shot(page, 'treino-finalizar')
  await tap('Salvar treino')
  await shot(page, 'treino-resumo', true)
  await tap('Concluir', { exact: true })
  writeFileSync(join(OUT, 'toques.json'), JSON.stringify({ treinoA: taps }, null, 2))
  console.log(`Toques no Treino A: ${taps}`)
})
