/** Contas de calendário na hora local do iPhone (sem depender de quantos ms tem um dia: o horário de verão não quebra nada). */

/** 00:00 do dia do timestamp. */
export function dayStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** Mesmo horário, `n` dias depois (ou antes, com `n` negativo). */
export function addDays(ts: number, n: number): number {
  const d = new Date(ts)
  d.setDate(d.getDate() + n)
  return d.getTime()
}

/** Segunda-feira 00:00 da semana do timestamp (hora local). */
export function weekStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  const dow = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - dow)
  return d.getTime()
}

/** Dia 1, 00:00, do mês do timestamp. */
export function monthStart(ts: number): number {
  const d = new Date(ts)
  return new Date(d.getFullYear(), d.getMonth(), 1).getTime()
}
