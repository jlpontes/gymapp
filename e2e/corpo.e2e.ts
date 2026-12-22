import { expect, test, type Page } from '@playwright/test'
import { failOnErrors, fixture, openApp } from './helpers.ts'

/**
 * Peso e medidas (0.5): peso de hoje em poucos toques, "Confere?", Colar do Saúde que ignora a data,
 * meta em Ajustes, gráfico por medida, "Como medir" e excluir com confirmação e cópia interna.
 * Backup de exemplo da 0.4.2 com 3 meses de pesagens (fictícias); relógio fixo em 21/12/2026.
 */
async function restore(page: Page) {
  // área de transferência simulada (o atalho do Saúde copia "data hora — peso")
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { readText: async () => (window as unknown as { __clip: string }).__clip ?? '' } })
  })
  await page.clock.install({ time: new Date('2026-12-21T08:00:00-03:00') })
  await page.clock.resume()
  await openApp(page)
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(fixture('backup-formato3-app-v0.4.2.json'))
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  if (await page.getByRole('button', { name: 'Descartar treino' }).isVisible()) {
    await page.getByRole('button', { name: 'Descartar treino' }).click()
    await page.getByRole('button', { name: 'Descartar', exact: true }).click()
  }
}

test('peso de hoje: +0,1 a partir da última pesagem, "Confere?" e Colar do Saúde', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await restore(page)

  // Hoje: o campo mostra a última pesagem e +0,1 parte dela
  const field = page.getByRole('textbox', { name: 'Peso de hoje' })
  await expect(field).toHaveAttribute('placeholder', 'última 81,7')
  await expect(page.getByText('Última: 81,7 kg em 20/12. Em jejum, de preferência.')).toBeVisible()
  await page.getByRole('button', { name: '+0,1 kg' }).click()
  await expect(field).toHaveValue('81,8')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText('Peso salvo ✓')).toBeVisible()
  await expect(page.getByText(/^81,8 kg salvo · tendência 81,\d kg/)).toBeVisible()

  // Progresso › Corpo: o peso de hoje já está registrado
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  await expect(page.getByText('Registrado hoje: 81,8 kg. Salvar troca o valor.')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Tendência 81,\d kg/ })).toBeVisible()

  // erro de digitação: fora da faixa não salva; longe da tendência pede confirmação
  await field.fill('8,2')
  await expect(page.getByText('Use de 20 a 400 kg')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeDisabled()
  await field.fill('85')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByRole('button', { name: 'Confere? 85 kg' })).toBeVisible()
  await field.fill('81,9')
  await expect(page.getByRole('button', { name: 'Salvar' })).toBeVisible()

  // Colar do Saúde: "20/12" não vira 20 kg
  await page.evaluate(() => ((window as unknown as { __clip: string }).__clip = '20/12/2026 07:30 — 82,1 kg'))
  await page.getByRole('button', { name: 'Colar do Saúde' }).click()
  await expect(field).toHaveValue('82,1')
  await page.getByRole('button', { name: 'Salvar' }).click()
  await expect(page.getByText(/^82,1 kg salvo/)).toBeVisible()
  noErrors()
})

test('medidas: gráfico, "Como medir", meta em Ajustes, editar e excluir com confirmação', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await restore(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()

  // linha da cintura (dois registros em 18/12 viram a média do dia) e gráfico
  await page.getByRole('button', { name: /^Cintura 86 cm/ }).click()
  const sheet = page.getByRole('dialog', { name: 'Cintura' })
  await expect(sheet.getByText(/^Cintura: de 86,5 cm em 14\/09 a 86 cm em 18\/12; 5 registros\.$/)).toBeAttached()
  await expect(sheet.getByText(/Na altura do umbigo/)).toBeVisible()
  await sheet.getByRole('button', { name: 'Fechar' }).click()

  await page.getByRole('button', { name: 'Como medir' }).click()
  const how = page.getByRole('dialog', { name: 'Como medir' })
  await expect(how.getByText(/fórmula da Marinha dos EUA/)).toBeVisible()
  await how.getByRole('button', { name: 'Fechar' }).click()

  // meta em Ajustes
  await page.getByRole('button', { name: 'Definir meta' }).click()
  await page.getByRole('button', { name: 'Ganhar' }).click()
  await page.getByRole('textbox', { name: 'Peso-alvo (kg, opcional)' }).fill('84')
  await page.getByRole('textbox', { name: 'Altura (cm)' }).fill('178')
  await page.getByRole('button', { name: 'Homem' }).click()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  await expect(page.getByText(/^Meta: ganhar 0,25%\/sem desde 21\/12 · alvo 84 kg \(faltam/)).toBeVisible()

  // + Registrar: medidas novas (pescoço) e % de gordura com método
  await page.getByRole('button', { name: '+ Registrar' }).click()
  const entry = page.getByRole('dialog', { name: 'Novo registro' })
  await entry.getByRole('textbox', { name: 'Pescoço (cm)' }).fill('38,5')
  await entry.getByRole('textbox', { name: 'Cintura (cm)' }).fill('95')
  await expect(entry.getByText('Confere? A última é 86 cm.')).toBeVisible()
  await entry.getByRole('textbox', { name: 'Cintura (cm)' }).fill('85,5')
  await entry.getByRole('textbox', { name: '% de gordura (%)' }).fill('17,5')
  await entry.getByLabel('Método').selectOption('bioimpedance')
  await entry.getByRole('button', { name: 'Salvar' }).click()
  await expect(entry).toBeHidden()
  await expect(page.getByRole('button', { name: /^Pescoço 38,5 cm 1º registro/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Gordura \(bioimpedância\) 17,5 %/ })).toBeVisible()

  // excluir pede confirmação e guarda uma cópia interna antes
  await page.getByRole('button', { name: /pescoço 38,5/ }).click()
  const edit = page.getByRole('dialog', { name: 'Editar registro' })
  await edit.getByRole('button', { name: 'Excluir registro' }).click()
  await expect(edit.getByText(/^Excluir o registro de 21\/12 \(pescoço 38,5 · cintura 85,5 · gordura 17,5%\)\?/)).toBeVisible()
  await edit.getByRole('button', { name: 'Confirmar exclusão' }).click()
  await expect(edit).toBeHidden()
  await expect(page.getByRole('button', { name: /^Pescoço 38,5/ })).toBeHidden()
  await expect(page.getByRole('button', { name: 'Pescoço — medir' })).toBeVisible()
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await expect(page.getByText('Antes de excluir o registro do corpo de 21/12')).toBeVisible()
  noErrors()
})

// PNG de 2 × 2 pixels (foto de teste)
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64')

test('composição: estimativa com faixa, figura das medidas e "O que mudou"', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await restore(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()

  // figura de frente ao lado da lista; medidas que faltam aparecem para medir
  await expect(page.getByRole('img', { name: /^Medidas no corpo: Peito 103,5 cm; Cintura 86 cm; Quadril 97,5 cm; Braço 38,5 cm; Coxa 60 cm\.$/ })).toBeAttached()
  await expect(page.getByRole('button', { name: 'Pescoço — medir' })).toBeVisible()

  // sem altura e sexo: convite para Ajustes; sem IMC em lugar nenhum
  const comp = page.locator('section', { has: page.getByRole('heading', { name: /^Composição \(estimativa\)/ }) })
  await expect(comp.getByText(/informe uma vez a altura e sexo/)).toBeVisible()
  await expect(page.getByText(/IMC \d/)).toHaveCount(0)
  await comp.getByRole('button', { name: 'Informar em Ajustes' }).click()
  await page.getByRole('textbox', { name: 'Altura (cm)' }).fill('178')
  await page.getByRole('button', { name: 'Homem' }).click()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()

  // com altura: cintura ÷ altura já aparece; falta o pescoço para estimar
  await expect(comp.getByRole('button', { name: /^Cintura ÷ altura 0,48 · saudável/ })).toBeVisible()
  await expect(comp.getByText('Para estimar a % de gordura, falta medir: pescoço. Veja em Como medir onde passar a fita.')).toBeVisible()
  await comp.getByRole('button', { name: 'Registrar medidas' }).click()
  const entry = page.getByRole('dialog', { name: 'Novo registro' })
  await entry.getByRole('textbox', { name: 'Pescoço (cm)' }).fill('38')
  await entry.getByRole('textbox', { name: 'Cintura (cm)' }).fill('89,5')
  await entry.getByRole('button', { name: 'Salvar' }).click()
  await expect(entry).toBeHidden()

  // estimativa: número inteiro com "≈", faixa provável e método; massa magra e FFMI
  await expect(comp.getByRole('button', { name: /^≈ 20% de gordura provável entre 16% e 23%/ })).toBeVisible()
  await expect(comp.getByText('Fita (fórmula da Marinha dos EUA) · medidas de 21/12')).toBeVisible()
  await expect(comp.getByRole('button', { name: /^Massa magra ≈ 6\d(,\d)? kg/ })).toBeVisible()
  await expect(comp.getByRole('button', { name: /^FFMI normalizado ≈ 2\d(,\d)?/ })).toBeVisible()
  await comp.getByRole('button', { name: /^≈ 20% de gordura/ }).click()
  const why = page.getByRole('dialog', { name: '% de gordura estimada' })
  await expect(why.getByText(/olhe a direção ao longo dos meses/)).toBeVisible()
  await why.getByRole('button', { name: 'Fechar' }).click()

  // cintura +3,5 cm em 3 dias: o app pede para conferir a medida
  const changes = page.locator('section', { has: page.getByRole('heading', { name: /^O que mudou/ }) })
  await expect(changes.getByText('Confira uma medida')).toBeVisible()
  await expect(changes.getByText(/^Cintura mudou 3,5 cm em 3 dias\./)).toBeVisible()
  noErrors()
})

test('fotos: escolher a data de uma foto antiga e corrigir depois', async ({ page, browserName }) => {
  // O WebKit do Playwright abre em sessão privada, que não grava imagens (Blob) no IndexedDB; no iPhone funciona.
  test.skip(browserName === 'webkit', 'WebKit do Playwright não grava Blob no IndexedDB em sessão privada')
  const noErrors = failOnErrors(page)
  await restore(page)
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  await page.locator('input[type=file][accept="image/*"]').setInputFiles({ name: 'foto.png', mimeType: 'image/png', buffer: PNG })
  const nova = page.getByRole('dialog', { name: 'Nova foto' })
  await expect(nova.getByLabel('Data da foto')).toHaveValue('2026-12-21')
  await nova.getByLabel('Data da foto').fill('2026-09-14')
  await nova.getByRole('button', { name: 'Salvar' }).click()
  await expect(nova).toBeHidden()
  await expect(page.getByRole('paragraph').filter({ hasText: 'seg., 14 de set.' })).toBeVisible()
  await page.getByRole('button', { name: 'Frente' }).first().click()
  const foto = page.getByRole('dialog', { name: /^Frente · / })
  await foto.getByLabel('Data da foto').fill('2026-09-20')
  await expect(page.getByRole('dialog', { name: /^Frente · dom\., 20 de set\./ })).toBeVisible()
  noErrors()
})
