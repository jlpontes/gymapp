import type { Muscle } from '../types'
import type { MeasureKey } from './body'

/*
 * Desenho do mapa do corpo (frente e costas) em placas geométricas: desenho original da identidade visual 0.5
 * (estudo D4, "D4-mapa-corpo.svg"). Cada vista ocupa 200 × 440 unidades com o eixo do corpo em x = 100.
 * Placa com `muscle` = grupo muscular do app (é pintada pelo volume); sem `muscle` = parte neutra
 * (cabeça, pescoço, antebraço, mão, joelho, tendão, pé). Ids: f- = frente, b- = costas; -e/-d = lado esquerdo/direito da tela.
 */

export type BodyView = 'front' | 'back'

export interface BodyPlate {
  id: string
  view: BodyView
  muscle?: Muscle
  /** Caminho SVG (coordenadas da vista) */
  d: string
}

export const BODY_VIEW_SIZE = { width: 200, height: 440 } as const

export const BODY_PLATES: BodyPlate[] = [
  { id: 'f-x-head', view: 'front', d: 'M100,12 L85,19 L80,38 L86,56 L100,63 L114,56 L120,38 L115,19 Z' },
  { id: 'f-x-neck', view: 'front', d: 'M100,64 L90,61 L89,76 L100,80 L111,76 L110,61 Z' },
  { id: 'f-core-abs4', view: 'front', muscle: 'core', d: 'M100,194 L89,194 L90,214 L100,232 L110,214 L111,194 Z' },
  { id: 'f-back-traps-e', view: 'front', muscle: 'back', d: 'M87,66 L87,79 L70,86 L62,84 L75,76 Z' },
  { id: 'f-back-traps-d', view: 'front', muscle: 'back', d: 'M113,66 L113,79 L130,86 L138,84 L125,76 Z' },
  { id: 'f-shoulders-e', view: 'front', muscle: 'shoulders', d: 'M68,89 L58,86 L47,91 L40,104 L40,118 L46,123 L54,110 L62,97 Z' },
  { id: 'f-shoulders-d', view: 'front', muscle: 'shoulders', d: 'M132,89 L142,86 L153,91 L160,104 L160,118 L154,123 L146,110 L138,97 Z' },
  { id: 'f-chest-e', view: 'front', muscle: 'chest', d: 'M98,88 L98,127 L88,134 L73,133 L61,125 L57,114 L65,98 L73,89 Z' },
  { id: 'f-chest-d', view: 'front', muscle: 'chest', d: 'M102,88 L102,127 L112,134 L127,133 L139,125 L143,114 L135,98 L127,89 Z' },
  { id: 'f-biceps-e', view: 'front', muscle: 'biceps', d: 'M57,116 L59,130 L57,152 L52,166 L43,167 L37,153 L37,134 L42,125 L47,126 Z' },
  { id: 'f-biceps-d', view: 'front', muscle: 'biceps', d: 'M143,116 L141,130 L143,152 L148,166 L157,167 L163,153 L163,134 L158,125 L153,126 Z' },
  { id: 'f-x-forearm-e', view: 'front', d: 'M44,171 L53,170 L55,182 L49,212 L45,226 L36,226 L32,208 L34,186 Z' },
  { id: 'f-x-forearm-d', view: 'front', d: 'M156,171 L147,170 L145,182 L151,212 L155,226 L164,226 L168,208 L166,186 Z' },
  { id: 'f-x-hand-e', view: 'front', d: 'M36,230 L45,230 L47,245 L41,254 L33,248 Z' },
  { id: 'f-x-hand-d', view: 'front', d: 'M164,230 L155,230 L153,245 L159,254 L167,248 Z' },
  { id: 'f-core-oblique-e', view: 'front', muscle: 'core', d: 'M73,138 L86,139 L86,197 L80,211 L70,205 L66,180 L63,150 Z' },
  { id: 'f-core-oblique-d', view: 'front', muscle: 'core', d: 'M127,138 L114,139 L114,197 L120,211 L130,205 L134,180 L137,150 Z' },
  { id: 'f-core-abs1-e', view: 'front', muscle: 'core', d: 'M90,137 L98,136 L98,152 L89,153 Z' },
  { id: 'f-core-abs1-d', view: 'front', muscle: 'core', d: 'M110,137 L102,136 L102,152 L111,153 Z' },
  { id: 'f-core-abs2-e', view: 'front', muscle: 'core', d: 'M89,156 L98,156 L98,171 L89,172 Z' },
  { id: 'f-core-abs2-d', view: 'front', muscle: 'core', d: 'M111,156 L102,156 L102,171 L111,172 Z' },
  { id: 'f-core-abs3-e', view: 'front', muscle: 'core', d: 'M89,175 L98,175 L98,190 L89,191 Z' },
  { id: 'f-core-abs3-d', view: 'front', muscle: 'core', d: 'M111,175 L102,175 L102,190 L111,191 Z' },
  { id: 'f-quads-e', view: 'front', muscle: 'quads', d: 'M66,215 L80,214 L93,234 L95,250 L90,290 L86,307 L77,313 L68,305 L62,272 L60,240 Z' },
  { id: 'f-quads-d', view: 'front', muscle: 'quads', d: 'M134,215 L120,214 L107,234 L105,250 L110,290 L114,307 L123,313 L132,305 L138,272 L140,240 Z' },
  { id: 'f-x-knee-e', view: 'front', d: 'M70,316 L85,312 L88,323 L80,330 L70,327 Z' },
  { id: 'f-x-knee-d', view: 'front', d: 'M130,316 L115,312 L112,323 L120,330 L130,327 Z' },
  { id: 'f-calves-e', view: 'front', muscle: 'calves', d: 'M67,331 L79,333 L87,328 L88,350 L83,380 L77,397 L70,397 L64,370 L63,347 Z' },
  { id: 'f-calves-d', view: 'front', muscle: 'calves', d: 'M133,331 L121,333 L113,328 L112,350 L117,380 L123,397 L130,397 L136,370 L137,347 Z' },
  { id: 'f-x-foot-e', view: 'front', d: 'M70,401 L80,401 L85,412 L82,416 L65,416 Z' },
  { id: 'f-x-foot-d', view: 'front', d: 'M130,401 L120,401 L115,412 L118,416 L135,416 Z' },
  { id: 'b-x-head', view: 'back', d: 'M100,12 L85,19 L80,38 L86,56 L100,63 L114,56 L120,38 L115,19 Z' },
  { id: 'b-x-neck', view: 'back', d: 'M100,65 L91,61.5 L89,66 L100,67 L111,66 L109,61.5 Z' },
  { id: 'b-back-traps', view: 'back', muscle: 'back', d: 'M100,69 L90,70 L74,80 L63,85 L78,92 L92,112 L100,140 L108,112 L122,92 L137,85 L126,80 L110,70 Z' },
  { id: 'b-back-lowback', view: 'back', muscle: 'back', d: 'M100,146 L97,150 L96,176 L89,198 L91,206 L100,209 L109,206 L111,198 L104,176 L103,150 Z' },
  { id: 'b-shoulders-e', view: 'back', muscle: 'shoulders', d: 'M61,89 L52,87 L44,93 L40,105 L40,118 L46,123 L54,112 L66,97 Z' },
  { id: 'b-shoulders-d', view: 'back', muscle: 'shoulders', d: 'M139,89 L148,87 L156,93 L160,105 L160,118 L154,123 L146,112 L134,97 Z' },
  { id: 'b-back-lat-e', view: 'back', muscle: 'back', d: 'M78,97 L90,116 L94,132 L94,170 L84,191 L72,193 L66,172 L61,142 L60,127 L64,106 Z' },
  { id: 'b-back-lat-d', view: 'back', muscle: 'back', d: 'M122,97 L110,116 L106,132 L106,170 L116,191 L128,193 L134,172 L139,142 L140,127 L136,106 Z' },
  { id: 'b-triceps-e', view: 'back', muscle: 'triceps', d: 'M57,116 L59,130 L57,152 L52,166 L43,167 L37,153 L37,134 L42,125 L47,126 Z' },
  { id: 'b-triceps-d', view: 'back', muscle: 'triceps', d: 'M143,116 L141,130 L143,152 L148,166 L157,167 L163,153 L163,134 L158,125 L153,126 Z' },
  { id: 'b-x-forearm-e', view: 'back', d: 'M44,171 L53,170 L55,182 L49,212 L45,226 L36,226 L32,208 L34,186 Z' },
  { id: 'b-x-forearm-d', view: 'back', d: 'M156,171 L147,170 L145,182 L151,212 L155,226 L164,226 L168,208 L166,186 Z' },
  { id: 'b-x-hand-e', view: 'back', d: 'M36,230 L45,230 L47,245 L41,254 L33,248 Z' },
  { id: 'b-x-hand-d', view: 'back', d: 'M164,230 L155,230 L153,245 L159,254 L167,248 Z' },
  { id: 'b-core-waist-e', view: 'back', muscle: 'core', d: 'M70,197 L83,195 L86,204 L72,210 Z' },
  { id: 'b-core-waist-d', view: 'back', muscle: 'core', d: 'M130,197 L117,195 L114,204 L128,210 Z' },
  { id: 'b-glutes-e', view: 'back', muscle: 'glutes', d: 'M97,214 L97,250 L89,257 L74,255 L64,241 L62,224 L72,214 L86,210 Z' },
  { id: 'b-glutes-d', view: 'back', muscle: 'glutes', d: 'M103,214 L103,250 L111,257 L126,255 L136,241 L138,224 L128,214 L114,210 Z' },
  { id: 'b-hamstrings-e', view: 'back', muscle: 'hamstrings', d: 'M64,258 L77,260 L94,258 L94,273 L90,300 L86,311 L76,314 L68,306 L62,282 Z' },
  { id: 'b-hamstrings-d', view: 'back', muscle: 'hamstrings', d: 'M136,258 L123,260 L106,258 L106,273 L110,300 L114,311 L124,314 L132,306 L138,282 Z' },
  { id: 'b-x-knee-e', view: 'back', d: 'M70,317 L86,315 L86,324 L72,327 Z' },
  { id: 'b-x-knee-d', view: 'back', d: 'M130,317 L114,315 L114,324 L128,327 Z' },
  { id: 'b-calves-e', view: 'back', muscle: 'calves', d: 'M66,331 L84,329 L88,345 L84,371 L76,380 L68,372 L62,350 Z' },
  { id: 'b-calves-d', view: 'back', muscle: 'calves', d: 'M134,331 L116,329 L112,345 L116,371 L124,380 L132,372 L138,350 Z' },
  { id: 'b-x-achilles-e', view: 'back', d: 'M71,383 L82,377 L81,398 L72,398 Z' },
  { id: 'b-x-achilles-d', view: 'back', d: 'M129,383 L118,377 L119,398 L128,398 Z' },
  { id: 'b-x-foot-e', view: 'back', d: 'M70,401 L80,401 L84,413 L66,413 Z' },
  { id: 'b-x-foot-d', view: 'back', d: 'M130,401 L120,401 L116,413 L134,413 Z' },
]

/** Traços de detalhe (linha do peito, separação das coxas e panturrilhas): só desenho, sem toque. */
export const BODY_DETAILS: Record<BodyView, string[]> = {
  front: ['M100,88 L100,127', 'M78,222 L88,280', 'M74,340 L78,385', 'M122,222 L112,280', 'M126,340 L122,385'],
  back: ['M78,264 L80,306', 'M76,334 L76,372', 'M48,96 L56,108', 'M122,264 L120,306', 'M124,334 L124,372', 'M152,96 L144,108'],
}

/**
 * Onde a fita passa no desenho de frente (modo medidas do Corpo): linha horizontal na altura `y`, de `x1` a `x2`,
 * nas coordenadas da vista (200 × 440). Tronco centrado no eixo; membros do lado direito do corpo (esquerda da tela),
 * como no protocolo "Como medir". Só desenho: a forma do corpo nunca muda com as medidas.
 */
export const BODY_MEASURE_LINES: Record<MeasureKey, { y: number; x1: number; x2: number }> = {
  neck: { y: 71, x1: 89, x2: 111 },
  shoulders: { y: 100, x1: 42, x2: 158 },
  chest: { y: 118, x1: 58, x2: 142 },
  arm: { y: 142, x1: 37, x2: 58 },
  waist: { y: 184, x1: 66, x2: 134 },
  forearm: { y: 196, x1: 34, x2: 52 },
  hip: { y: 226, x1: 60, x2: 140 },
  thigh: { y: 262, x1: 61, x2: 94 },
  calf: { y: 356, x1: 63, x2: 87 },
}
