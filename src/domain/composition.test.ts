import { describe, expect, it } from 'vitest'
import type { BodyEntry, Settings } from '../types'
import {
  bodyAlerts,
  bodyCompositionFacts,
  bodyFactLines,
  compositionNow,
  ffmi,
  leanMass,
  measuredFatSeries,
  navyBodyFat,
  navySeries,
  waistToHeight,
} from './composition'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 21, 8).getTime()
const day = (daysAgo: number) => {
  const d = new Date(NOW - daysAgo * DAY)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
let n = 0
const e = (daysAgo: number, p: Omit<BodyEntry, 'id' | 'date'>): BodyEntry => ({ id: `e${n++}`, date: day(daysAgo), ...p })
const base: Settings = { sound: false, shortcutEnabled: false, shortcutName: 'GymTimer', shortcutMinRest: 90, autoShortcut: false, weeklyGoal: 3 }
const man: Settings = { ...base, heightCm: 178, sex: 'm' }

/** Pesagens diárias de `from` dias atrás até hoje, com ritmo em kg/semana. */
const weighings = (from: number, start: number, kgPerWeek: number) =>
  Array.from({ length: from + 1 }, (_, i) => e(from - i, { weight: Math.round((start + (kgPerWeek / 7) * i) * 10) / 10 }))

describe('navyBodyFat (Marinha dos EUA, Hodgdon e Beckett 1984, versão em cm)', () => {
  it('homem: cintura 85, pescoço 38, altura 178 → ≈ 16,4%, faixa ± 3,5 pontos', () => {
    const r = navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 85, neckCm: 38 })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.value).toBeCloseTo(16.44, 1)
    expect(r.low).toBeCloseTo(r.value - 3.5, 6)
    expect(r.high).toBeCloseTo(r.value + 3.5, 6)
  })

  it('a versão em cm dá o mesmo que a original em polegadas (± 0,2 ponto)', () => {
    const inches = (w: number, nk: number, h: number) => 86.01 * Math.log10((w - nk) / 2.54) - 70.041 * Math.log10(h / 2.54) + 36.76
    for (const w of [80, 85, 90, 95]) {
      const r = navyBodyFat({ sex: 'm', heightCm: 178, waistCm: w, neckCm: 38 })
      expect(r.ok && Math.abs(r.value - inches(w, 38, 178))).toBeLessThan(0.2)
    }
  })

  it('1 cm a mais na cintura sobe ≈ 0,7 a 0,85 ponto (por isso o número do dia não vale mais que a direção)', () => {
    const a = navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 85, neckCm: 38 })
    const b = navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 86, neckCm: 38 })
    expect(a.ok && b.ok).toBe(true)
    if (!a.ok || !b.ok) return
    expect(b.value - a.value).toBeGreaterThan(0.7)
    expect(b.value - a.value).toBeLessThan(0.85)
  })

  it('mulher usa quadril; sem quadril falta dado', () => {
    const r = navyBodyFat({ sex: 'f', heightCm: 165, waistCm: 75, hipCm: 100, neckCm: 33 })
    expect(r.ok && r.value).toBeCloseTo(29.43, 1)
    expect(r.ok && r.high - r.value).toBeCloseTo(4, 6)
    expect(navyBodyFat({ sex: 'f', heightCm: 165, waistCm: 75, neckCm: 33 })).toEqual({ ok: false, reason: 'missing', missing: ['hip'] })
  })

  it('sem sexo, altura, pescoço ou cintura: diz o que falta', () => {
    expect(navyBodyFat({ waistCm: 85 })).toEqual({ ok: false, reason: 'missing', missing: ['height', 'sex', 'neck'] })
  })

  it('dados impossíveis viram "invalid", nunca um número', () => {
    expect(navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 38, neckCm: 38 })).toMatchObject({ ok: false, reason: 'invalid' })
    expect(navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 30, neckCm: 40 })).toMatchObject({ ok: false, reason: 'invalid' })
    expect(navyBodyFat({ sex: 'm', heightCm: 90, waistCm: 85, neckCm: 38 })).toMatchObject({ ok: false, reason: 'invalid' })
    expect(navyBodyFat({ sex: 'm', heightCm: 178, waistCm: 200, neckCm: 25 })).toMatchObject({ ok: false, reason: 'invalid' })
    expect(navyBodyFat({ sex: 'm', heightCm: 178, waistCm: NaN, neckCm: 38 })).toMatchObject({ ok: false })
  })

  it('a faixa nunca desce de 2%', () => {
    const r = navyBodyFat({ sex: 'm', heightCm: 185, waistCm: 73, neckCm: 40 })
    expect(r.ok && r.value).toBeCloseTo(2.83, 1)
    expect(r.ok && r.low).toBe(2)
    // abaixo de 2% é erro de medida
    expect(navyBodyFat({ sex: 'm', heightCm: 185, waistCm: 72, neckCm: 40 })).toEqual({ ok: false, reason: 'invalid' })
  })
})

describe('cintura ÷ altura (faixas NICE)', () => {
  it('abaixo de 0,5 saudável; 0,5 a 0,59 aumentado; 0,6 ou mais alto', () => {
    expect(waistToHeight(87, 178)).toEqual({ value: 87 / 178, band: 'healthy' })
    expect(waistToHeight(89, 178)?.band).toBe('increased')
    expect(waistToHeight(105.8, 178)?.band).toBe('increased') // 0,594 aparece 0,59
    expect(waistToHeight(106, 178)?.band).toBe('high') // 0,596 aparece 0,60
  })
  it('sem altura ou com valor estranho: nada', () => {
    expect(waistToHeight(85, undefined)).toBeNull()
    expect(waistToHeight(85, 50)).toBeNull()
    expect(waistToHeight(5, 178)).toBeNull()
  })
})

describe('massa magra e FFMI', () => {
  it('80 kg com 16% (13–20%): gorda 12,8, magra 67,2 (64,4–70)', () => {
    const r = leanMass(80, { value: 16, low: 12.5, high: 19.5 })
    expect(r.fatKg).toBeCloseTo(12.8, 6)
    expect(r.leanKg).toBeCloseTo(67.2, 6)
    expect(r.leanLow).toBeCloseTo(64.4, 6)
    expect(r.leanHigh).toBeCloseTo(70, 6)
  })
  it('FFMI 67,2 kg em 1,78 m = 21,2; normalizado (+6,1 × (1,8 − altura)) = 21,3', () => {
    const r = ffmi(67.2, 178)
    expect(r.value).toBeCloseTo(21.21, 2)
    expect(r.normalized).toBeCloseTo(21.33, 2)
    expect(r.high).toBe(false)
  })
  it('FFMI normalizado acima de 25 é marcado (provável % subestimado)', () => {
    expect(ffmi(85, 175).high).toBe(true)
  })
})

describe('séries no tempo: estimado e medido nunca se misturam', () => {
  const body = [
    e(90, { weight: 80, waist: 86, neck: 38 }),
    e(60, { weight: 80.5, bodyFat: 20, bodyFatMethod: 'bioimpedance' }),
    e(30, { waist: 85, neck: 38.5, bodyFat: 18, bodyFatMethod: 'bioimpedance' }),
    e(29, { weight: 81 }),
    e(10, { bodyFat: 14, bodyFatMethod: 'caliper' }),
  ]

  it('navySeries só tem registros com pescoço e cintura, com peso próximo (até 7 dias) para a massa magra', () => {
    const s = navySeries(body, man)
    expect(s.map((p) => p.date)).toEqual([day(90), day(30)])
    expect(s.every((p) => p.fat.source === 'navy')).toBe(true)
    expect(s[0].leanKg).toBeDefined()
    expect(s[1].weight).toBeCloseTo(81, 0)
    expect(s[0].waistToHeight?.value).toBeCloseTo(86 / 178, 6)
  })

  it('measuredFatSeries é uma série por método, sem nenhuma estimativa', () => {
    expect(measuredFatSeries(body, 'bioimpedance').map((p) => p.value)).toEqual([20, 18])
    expect(measuredFatSeries(body, 'caliper').map((p) => p.source)).toEqual(['caliper'])
    expect(measuredFatSeries(body, 'dexa')).toEqual([])
  })

  it('sem altura ou sexo: série estimada vazia', () => {
    expect(navySeries(body, base)).toEqual([])
    expect(navySeries(body, { ...man, sex: undefined })).toEqual([])
  })
})

describe('compositionNow: o cartão de composição', () => {
  it('diz o que falta para estimar', () => {
    expect(compositionNow([e(1, { waist: 85 })], base, NOW).missing).toEqual(['height', 'sex', 'neck'])
    expect(compositionNow([e(1, { waist: 85 })], man, NOW).missing).toEqual(['neck'])
    expect(compositionNow([], man, NOW).missing).toEqual(['neck', 'waist'])
  })

  it('cintura/altura aparece só com altura e cintura (sem pescoço)', () => {
    const c = compositionNow([e(1, { waist: 85 })], man, NOW)
    expect(c.waistToHeight?.value).toBeCloseTo(85 / 178, 6)
    expect(c.estimate).toBeUndefined()
  })

  it('última estimativa e mudança em 12 semanas; menos de 2 pontos é "≈ igual"', () => {
    const body = [
      e(84, { weight: 80, waist: 88, neck: 38 }),
      e(42, { weight: 80, waist: 87, neck: 38 }),
      e(2, { weight: 80, waist: 86, neck: 38 }),
    ]
    const c = compositionNow(body, man, NOW)
    expect(c.estimate?.date).toBe(day(2))
    expect(c.change?.from.date).toBe(day(84))
    expect(c.change!.fatDiff).toBeLessThan(0)
    expect(c.change!.same).toBe(true)
    const big = compositionNow([...body, e(1, { weight: 80, waist: 84, neck: 38 })], man, NOW)
    expect(big.change!.same).toBe(false)
  })

  it('estimativa de mais de 12 semanas atrás não vira mudança; uma só não tem mudança', () => {
    const c = compositionNow([e(200, { waist: 88, neck: 38 }), e(2, { waist: 86, neck: 38 })], man, NOW)
    expect(c.change).toBeUndefined()
  })

  it('ignora registros depois de agora', () => {
    const c = compositionNow([e(2, { waist: 86, neck: 38 }), e(-3, { waist: 90, neck: 38 })], man, NOW)
    expect(c.estimate?.date).toBe(day(2))
  })
})

describe('bodyAlerts', () => {
  const ids = (body: BodyEntry[], s: Settings = man) => bodyAlerts(body, s, NOW).map((a) => a.id)

  it('cintura subindo mais que braço e peito no ganho', () => {
    const body = [...weighings(56, 78, 0.3), e(56, { waist: 84, arm: 37, chest: 102 }), e(1, { waist: 86, arm: 37.3, chest: 102.5 })]
    const a = bodyAlerts(body, man, NOW)
    expect(a.map((x) => x.id)).toContain('waistUp')
    expect(a.find((x) => x.id === 'waistUp')!.tone).toBe('attention')
    // cintura +1 cm: dentro do ruído
    expect(ids([...weighings(56, 78, 0.3), e(56, { waist: 84, arm: 37 }), e(1, { waist: 85, arm: 37.3 })])).not.toContain('waistUp')
    // braço subindo junto: não é alerta
    expect(ids([...weighings(56, 78, 0.3), e(56, { waist: 84, arm: 37 }), e(1, { waist: 86, arm: 38.5 })])).not.toContain('waistUp')
  })

  it('peso caindo rápido com braço ou coxa caindo: possível perda de massa magra', () => {
    const body = [...weighings(56, 82, -0.9), e(56, { arm: 38.5, thigh: 60, waist: 88 }), e(1, { arm: 37.2, thigh: 59.8, waist: 85 })]
    const a = bodyAlerts(body, man, NOW)
    expect(a[0].id).toBe('leanLoss')
    expect(a[0].text).toMatch(/braço/)
    expect(a.map((x) => x.id)).not.toContain('fastLoss') // o mesmo aviso não aparece duas vezes
  })

  it('peso caindo mais de 1% por semana sem medidas: ritmo rápido', () => {
    expect(ids(weighings(30, 82, -1))).toEqual(['fastLoss'])
  })

  it('ganho acima de 0,5% por semana', () => {
    expect(ids(weighings(30, 78, 0.6))).toEqual(['fastGain'])
  })

  it('recomposição: peso estável, cintura menor, braço mantido (boa notícia)', () => {
    const body = [...weighings(56, 80, 0), e(56, { waist: 86, arm: 38 }), e(1, { waist: 84, arm: 38.2 })]
    const a = bodyAlerts(body, man, NOW)
    expect(a.map((x) => x.id)).toEqual(['recomp'])
    expect(a[0].tone).toBe('good')
  })

  it('medida estranha: mais de 3 cm em até 7 dias', () => {
    expect(ids([e(20, { waist: 85 }), e(16, { waist: 89 })])).toEqual(['oddMeasure'])
    expect(ids([e(40, { waist: 85 }), e(16, { waist: 89 })])).toEqual([])
  })

  it('nunca mais de 3 e nada com poucos dados', () => {
    expect(ids([])).toEqual([])
    expect(ids([e(1, { weight: 80 })])).toEqual([])
    const lots = [
      ...weighings(56, 82, -0.9),
      e(56, { arm: 38.5, thigh: 60, waist: 88 }),
      e(20, { waist: 85, chest: 100 }),
      e(17, { waist: 89, chest: 104 }),
      e(1, { arm: 37.2, thigh: 59.8, waist: 85 }),
    ]
    expect(bodyAlerts(lots, man, NOW).length).toBeLessThanOrEqual(3)
  })
})

describe('bodyCompositionFacts e bodyFactLines (contrato do Coach, tipo "corpo")', () => {
  const body = [
    ...weighings(84, 77.8, 0.2),
    e(84, { waist: 84, chest: 102, arm: 37, neck: 38 }),
    e(42, { arm: 37.6 }),
    e(1, { waist: 84.5, chest: 104, arm: 38.2, neck: 38 }),
  ]
  const s: Settings = { ...man, bodyGoal: { kind: 'gain', ratePct: 0.25, since: day(100) } }

  it('monta os fatos com os números do app', () => {
    const f = bodyCompositionFacts(body, s, NOW)
    expect(f.goal).toBe('gain')
    expect(f.weighings4).toBe(29)
    expect(f.canAnalyze).toBe(true)
    expect(f.weightAvg.now).toBeDefined()
    expect(f.weightAvg.w12).toBeDefined()
    expect(f.rate4!.kgPerWeek).toBeCloseTo(0.2, 1)
    expect(f.measures.map((m) => m.key)).toEqual(['waist', 'chest', 'arm', 'neck'])
    expect(f.waistToHeight!.value).toBeCloseTo(84.5 / 178, 6)
    expect(f.bodyFat!.source).toBe('navy')
    expect(f.bodyFat!.previous?.date).toBe(day(84))
    expect(f.lean).toBeDefined()
  })

  it('as linhas seguem o contrato (CONTRATO-TIPOS.md) e nunca mandam a altura em cm', () => {
    const lines = bodyFactLines(bodyCompositionFacts(body, s, NOW))
    expect(lines[0]).toBe('- Objetivo: ganhar massa (faixa do app: +0,25 a +0,5% do peso por semana).')
    expect(lines[1]).toMatch(/^- Peso \(média de 7 dias\): \d+(,\d)? kg hoje; \d+(,\d)? kg há 4 semanas; \d+(,\d)? kg há 8 semanas; \d+(,\d)? kg há 12 semanas\.$/)
    expect(lines[2]).toMatch(/^- Ritmo do peso: \+0,\d+ kg\/semana \(\+0,\d+%\/semana\) nas últimas 4 semanas; \+0,\d+ kg\/semana \(\+0,\d+%\/semana\) nas últimas 12 semanas\.$/)
    expect(lines[3]).toBe('- Pesagens: 29 nas últimas 4 semanas.')
    expect(lines[4]).toBe('- Medidas (primeira → última nas últimas 12 semanas, em cm): cintura 84 → 84,5 (+0,5) · peito 102 → 104 (+2) · braço 37 → 38,2 (+1,2) · pescoço 38 → 38 (0).')
    expect(lines[5]).toBe('- Cintura/altura: 0,47 (NICE: abaixo de 0,5 saudável; 0,5 a 0,59 aumentado; 0,6 ou mais alto).')
    expect(lines[6]).toMatch(/^- Gordura estimada: ≈ \d+% \(fita, fórmula da Marinha dos EUA; faixa provável \d+–\d+%; medida em 20\/12\)\. Anterior pelo mesmo método: ≈ \d+% em 28\/09\.$/)
    expect(lines[7]).toMatch(/^- Massa magra estimada: ≈ \d+(,\d)? kg; FFMI normalizado ≈ \d+(,\d)?\.$/)
    expect(lines.join('\n')).not.toMatch(/178/)
  })

  it('sem meta, sem altura e com pouco dado: só as linhas obrigatórias', () => {
    const f = bodyCompositionFacts([e(3, { weight: 80 }), e(1, { weight: 80.4 })], base, NOW)
    expect(f.canAnalyze).toBe(false)
    expect(bodyFactLines(f)).toEqual([
      '- Objetivo: não informado.',
      '- Peso (média de 7 dias): 80,2 kg hoje.',
      '- Pesagens: 2 nas últimas 4 semanas.',
    ])
  })

  it('sem fita, usa o % medido com o nome do método (nunca mistura com a estimativa)', () => {
    const f = bodyCompositionFacts([...weighings(10, 80, 0), e(5, { bodyFat: 18, bodyFatMethod: 'bioimpedance' })], base, NOW)
    expect(f.bodyFat?.source).toBe('bioimpedance')
    expect(bodyFactLines(f).find((l) => l.startsWith('- Gordura'))).toBe(
      '- Gordura estimada: ≈ 18% (bioimpedância, medida por aparelho; faixa provável 13–23%; medida em 16/12).',
    )
  })

  it('alertas vão numa linha só', () => {
    const lines = bodyFactLines(bodyCompositionFacts(weighings(30, 82, -1), base, NOW))
    expect(lines.find((l) => l.startsWith('- Alertas do app:'))).toMatch(/^- Alertas do app: perda de peso acima de 1% do peso por semana nas últimas 4 semanas \(−1,\d+%\/semana\)\.$/)
  })
})
