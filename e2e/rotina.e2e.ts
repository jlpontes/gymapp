import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, openApp } from './helpers.ts'

const names = (page: Page) => page.locator('[data-drag-handle]').locator('xpath=../..').locator('span.truncate').allTextContents()

/** Ordem das fichas já gravada no banco do app. */
const savedOrder = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string[]>((resolve, reject) => {
        const req = indexedDB.open('gymapp')
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          const get = req.result.transaction('kv', 'readonly').objectStore('kv').get('workouts')
          get.onsuccess = () => { req.result.close(); resolve(((get.result?.value ?? []) as { name: string }[]).map((w) => w.name)) }
          get.onerror = () => reject(get.error)
        }
      }),
  )

async function openFichas(page: Page) {
  await openApp(page)
  await page.getByRole('button', { name: 'Rotina' }).click()
  await expect(page.getByText('Treino C — Costas, Ombros e Braços', { exact: true })).toBeVisible()
}

test('arrastar a ficha C para o topo muda a ordem e o próximo treino', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  const handles = page.locator('[data-drag-handle]')
  await expect(handles).toHaveCount(3)
  const from = (await handles.nth(2).boundingBox())!
  const to = (await handles.nth(0).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, to.y - 10, { steps: 12 })
  await page.mouse.up()
  await expect.poll(() => names(page)).toEqual(['Treino C — Costas, Ombros e Braços', 'Treino A — Ombros e Tronco', 'Treino B — Pernas e Braços'])

  // a ordem nova vale depois de recarregar e define o próximo treino
  // (espera a gravação automática chegar ao banco: recarregar antes disso testaria o relógio, não o app)
  await expect.poll(() => savedOrder(page)).toEqual(['Treino C — Costas, Ombros e Braços', 'Treino A — Ombros e Tronco', 'Treino B — Pernas e Braços'])
  await page.reload()
  await expect(page.getByText('Próximo treino')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Treino C — Costas, Ombros e Braços' })).toBeVisible()
  noErrors()
})

test('VoiceOver: botões Mover para cima/baixo reordenam sem arrastar', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  // o VoiceOver foca o botão (invisível na tela) e o ativa com dois toques
  const btn = page.getByRole('button', { name: 'Mover Treino A — Ombros e Tronco para baixo' })
  await btn.focus()
  await page.keyboard.press('Enter')
  await expect.poll(() => names(page)).toEqual(['Treino B — Pernas e Braços', 'Treino A — Ombros e Tronco', 'Treino C — Costas, Ombros e Braços'])
  noErrors()
})

test('arrastar exercícios dentro da ficha', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await openFichas(page)
  await page.getByText('Treino A — Ombros e Tronco', { exact: true }).click()
  const handles = page.locator('[data-drag-handle]')
  await expect(handles).toHaveCount(3)
  const from = (await handles.nth(0).boundingBox())!
  const last = (await handles.nth(2).boundingBox())!
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, last.y + last.height + 40, { steps: 15 })
  await page.mouse.up()
  const order = page.locator('button.block.w-full.rounded-xl p.font-semibold')
  await expect(order.first()).toContainText('Supino Inclinado com Halteres')
  await expect(order.last()).toContainText('Desenvolvimento com Halteres')
  noErrors()
})
