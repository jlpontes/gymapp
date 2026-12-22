import { expect, test, type Page } from '@playwright/test'
import { join } from 'node:path'
import { COACH_TOKEN, dumpDb, failOnErrors, mockCoach, presetCoach } from './helpers.ts'

/**
 * Análises novas do Coach (exercício, semana/mês e corpo), com a API simulada (page.route).
 * Nenhum teste chama o Coach de verdade. Confere: o `tipo` certo em cada botão, o mesmo texto do
 * "Analisar com Claude", a resposta no formato de cada tipo, os erros de sempre e que nada muda nos dados.
 */

const AMOSTRA = join(import.meta.dirname, 'amostra/amostra-12-semanas.json')

type Sent = { authorization?: string; body: { contexto: string; tipo?: string } }

/** "Copiar" grava aqui (o navegador de teste não lê a área de transferência em todos os motores). */
async function captureClipboard(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __copied: string[] }
    w.__copied = []
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (t: string) => void w.__copied.push(t), readText: async () => '' },
    })
  })
}
const copied = (page: Page) => page.evaluate(() => (window as unknown as { __copied: string[] }).__copied)

async function openSample(page: Page) {
  await page.clock.install({ time: new Date('2026-12-15T09:00:00-03:00') })
  await page.clock.resume()
  await page.goto('./')
  await page.getByRole('button', { name: 'Ajustes' }).click()
  await page.locator('input[type=file]').setInputFiles(AMOSTRA)
  await page.getByRole('button', { name: 'Substituir tudo pelo arquivo' }).click()
  await expect(page.getByText('Backup restaurado.')).toBeVisible()
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
}

async function openExercise(page: Page, name: RegExp) {
  await page.getByRole('button', { name: 'Exercícios', exact: true }).click()
  const more = page.getByRole('button', { name: /^Ver todos/ })
  if (await more.isVisible()) await more.click()
  await page.getByRole('button', { name }).first().click()
}

const ANSWER = {
  exercicio: {
    resumo: 'O supino voltou bem da pausa e já superou a melhor marca desde a volta.',
    exercicios: [{ nome: 'Supino Inclinado com Halteres', acao: 'subir', motivo: 'Bateu a meta com RIR 2: suba para a carga do app.' }],
    alertas: [],
  },
  periodo: {
    resumo: 'Semana completa (3 de 3), com a volta da pausa seguindo o plano.',
    exercicios: [
      { nome: 'Remada Baixa Triângulo', acao: 'subir', motivo: 'Melhor evolução da semana.' },
      { nome: 'Tríceps Testa', acao: 'manter', motivo: 'Faltou 1 repetição na última série.' },
    ],
    alertas: ['Elevação Lateral na Polia caiu 2 repetições: observe na próxima.'],
  },
  corpo: {
    resumo: 'Peso caindo no ritmo da meta, com a cintura descendo.',
    exercicios: [{ nome: 'Supino Inclinado com Halteres', acao: 'subir', motivo: 'não deveria aparecer' }],
    alertas: ['Pese-se pelo menos 3 vezes por semana para o ritmo ficar mais confiável.'],
  },
}

test('exercício, semana, mês e corpo: cada botão manda o seu tipo, o mesmo texto do Claude, e nada muda nos dados', async ({ page }) => {
  test.setTimeout(90_000)
  const noErrors = failOnErrors(page)
  await presetCoach(page)
  await captureClipboard(page)
  let next: unknown = ANSWER.exercicio
  const requests = (await mockCoach(page, () => ({ body: next }))) as Sent[]
  await openSample(page)
  const before = await dumpDb(page)

  // Tela do exercício
  await openExercise(page, /^Supino Inclinado com Halteres/)
  const exBtn = page.getByRole('button', { name: 'Analisar este exercício com o Coach' })
  await expect(exBtn).toBeVisible()
  await expect(page.getByText('Cada toque usa 1 das 20 análises do dia do Coach.')).toBeVisible()
  expect(requests).toHaveLength(0) // nunca chama sozinho
  await page.getByRole('button', { name: '✳ Analisar com Claude' }).click()
  await exBtn.click()
  let result = page.getByRole('region', { name: 'Análise do Coach' })
  await expect(result).toContainText(ANSWER.exercicio.resumo)
  await expect(result.getByRole('list', { name: 'Próximo treino deste exercício' }).getByRole('listitem')).toHaveCount(1)
  await expect(result).toContainText('Subir')
  expect(requests[0]!.authorization).toBe(`Bearer ${COACH_TOKEN}`)
  expect(requests[0]!.body.tipo).toBe('exercicio')
  expect(requests[0]!.body.contexto).toContain('# Histórico do exercício (mais recente primeiro)')
  expect(requests[0]!.body.contexto).toContain('- Supino Inclinado com Halteres | permitido: ')
  expect((await copied(page)).at(-1)).toBe(requests[0]!.body.contexto)
  await expect(page.getByRole('button', { name: 'Analisar de novo este exercício com o Coach' })).toBeVisible()

  // Relatórios (Painel): semana e mês já fechados, na folha do relatório
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Painel', exact: true }).click()
  next = ANSWER.periodo
  await page.getByRole('group', { name: 'Abrir relatório' }).getByRole('button', { name: 'Semana' }).click()
  const sheet = page.getByRole('dialog', { name: 'Relatório' })
  if (await sheet.getByText('A semana ainda não acabou.', { exact: false }).isVisible()) await sheet.getByRole('button', { name: 'Semana anterior' }).click()
  await expect(sheet.getByText(/^Semana de 07\/12/)).toBeVisible()
  const weekBtn = sheet.getByRole('button', { name: 'Analisar a semana com o Coach' })
  await weekBtn.scrollIntoViewIfNeeded()
  await weekBtn.click()
  await expect.poll(() => requests.length).toBe(2)
  expect(requests[1]!.body.tipo).toBe('periodo')
  expect(requests[1]!.body.contexto).toContain('\n- Período: semana de 07/12 a 13/12/2026; comparada com a semana de 30/11 a 06/12.\n')
  result = sheet.getByRole('region', { name: 'Análise do Coach' })
  await expect(result).toContainText(ANSWER.periodo.resumo)
  await expect(result.getByRole('heading', { name: 'Destaques' })).toBeVisible()
  await expect(result.getByRole('list', { name: 'Destaques do período' }).getByRole('listitem')).toHaveCount(2)
  await expect(result).toContainText(ANSWER.periodo.alertas[0]!)
  // "Analisar com Claude" da mesma folha copia o mesmo texto
  await sheet.getByRole('button', { name: '✳ Analisar com Claude' }).click()
  expect((await copied(page)).at(-1)).toBe(requests[1]!.body.contexto)

  // mês em andamento: explica e não oferece; o mês anterior, sim
  await sheet.getByRole('button', { name: 'Mês', exact: true }).click()
  await expect(sheet.getByText('O mês ainda não acabou.', { exact: false })).toBeVisible()
  await expect(sheet.getByRole('button', { name: /com o Coach/ })).toHaveCount(0)
  await sheet.getByRole('button', { name: 'Mês anterior' }).click()
  await sheet.getByRole('button', { name: 'Analisar o mês com o Coach' }).click()
  await expect.poll(() => requests.length).toBe(3)
  expect(requests[2]!.body.tipo).toBe('periodo')
  expect(requests[2]!.body.contexto).toContain('- Período: mês de novembro de 2026 (01/11 a 30/11); comparado com outubro de 2026 (01/10 a 31/10).')
  await expect(sheet.getByRole('region', { name: 'Análise do Coach' })).toBeVisible()

  // a última análise fica guardada: fechar e abrir de novo mostra a mesma, sem chamar o Coach
  await sheet.getByRole('button', { name: 'Fechar' }).click()
  await page.getByRole('group', { name: 'Abrir relatório' }).getByRole('button', { name: 'Semana' }).click()
  if (await sheet.getByText('A semana ainda não acabou.', { exact: false }).isVisible()) await sheet.getByRole('button', { name: 'Semana anterior' }).click()
  await expect(sheet.getByRole('region', { name: 'Análise do Coach' })).toContainText(ANSWER.periodo.resumo)
  await expect(sheet.getByText('ver de novo não gasta análise', { exact: false })).toBeVisible()
  await expect(sheet.getByRole('button', { name: 'Analisar de novo a semana com o Coach' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Fechar' }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Progresso', exact: true }).click()
  await openExercise(page, /^Supino Inclinado com Halteres/)
  await expect(page.getByRole('region', { name: 'Análise do Coach' })).toContainText(ANSWER.exercicio.resumo)
  await page.getByRole('button', { name: 'Voltar' }).click()
  expect(requests).toHaveLength(3)

  // Corpo
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  next = ANSWER.corpo
  const bodyBtn = page.getByRole('button', { name: 'Analisar meu corpo com o Coach' })
  await bodyBtn.scrollIntoViewIfNeeded()
  await bodyBtn.click()
  await expect.poll(() => requests.length).toBe(4)
  const corpo = requests[3]!.body
  expect(corpo.tipo).toBe('corpo')
  expect(corpo.contexto).toContain('- Peso (média de 7 dias): ')
  expect(corpo.contexto).not.toMatch(/foto/i)
  result = page.getByRole('region', { name: 'Análise do Coach' })
  await expect(result).toContainText(ANSWER.corpo.resumo)
  await expect(result.getByRole('list')).toHaveCount(1) // só a lista de alertas: o corpo nunca mostra exercícios
  await expect(result).not.toContainText('não deveria aparecer')
  await page.getByRole('button', { name: '✳ Analisar com Claude' }).click()
  expect((await copied(page)).at(-1)).toBe(corpo.contexto)

  // a resposta só aconselha: nada mudou nos dados
  expect(await dumpDb(page)).toBe(before)
  noErrors()
})

test('análises novas: os mesmos erros claros de sempre', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await presetCoach(page)
  let next: { status?: number; body?: unknown; abort?: boolean } = {}
  await mockCoach(page, () => next)
  await openSample(page)
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  const btn = page.getByRole('button', { name: /Analisar (de novo )?meu corpo com o Coach/ })
  const cases: [typeof next, RegExp][] = [
    [{ status: 401, body: { erro: 'x', codigo: 'nao_autorizado' } }, /Token errado\. Confira em Ajustes › Coach \(IA\)\./],
    [{ status: 429, body: { erro: 'x', codigo: 'limite_diario' } }, /Limite de análises do dia atingido/],
    [{ status: 503, body: { erro: 'x', codigo: 'cota_da_ia' } }, /A cota grátis de IA acabou\. O Coach volta em até 24 horas/],
    [{ status: 400, body: { erro: 'x', codigo: 'entrada_invalida' } }, /O Coach não aceitou o texto desta análise/],
    [{ abort: true }, /Não foi possível falar com o Coach/],
  ]
  for (const [reply, message] of cases) {
    next = reply
    await btn.click()
    await expect(page.getByRole('alert')).toHaveText(message)
  }
  await page.context().setOffline(true)
  await btn.click()
  await expect(page.getByRole('alert')).toHaveText(/Sem internet/)
  await page.context().setOffline(false)
  noErrors()
})

test('sem Coach configurado: só o "Analisar com Claude" (copiar), em todos os lugares novos', async ({ page }) => {
  const noErrors = failOnErrors(page)
  await captureClipboard(page)
  const requests = await mockCoach(page)
  await openSample(page)
  await openExercise(page, /^Supino Inclinado com Halteres/)
  await expect(page.getByRole('button', { name: '✳ Analisar com Claude' })).toBeVisible()
  await expect(page.getByRole('button', { name: /com o Coach/ })).toHaveCount(0)
  await page.getByRole('button', { name: '✳ Analisar com Claude' }).click()
  expect((await copied(page)).at(-1)).toContain('# Histórico do exercício')
  await page.getByRole('button', { name: 'Voltar' }).click()
  await page.getByRole('button', { name: 'Painel', exact: true }).click()
  await expect(page.getByRole('button', { name: /com o Coach/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Corpo', exact: true }).click()
  await expect(page.getByRole('button', { name: '✳ Analisar com Claude' })).toBeVisible()
  await expect(page.getByRole('button', { name: /com o Coach/ })).toHaveCount(0)
  expect(requests).toHaveLength(0)
  noErrors()
})
