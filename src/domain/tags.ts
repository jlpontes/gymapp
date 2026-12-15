/** Etiquetas rápidas de um exercício no resumo do treino. */
export const TAGS = [
  { id: 'otimo', label: 'Ótimo' },
  { id: 'tecnica', label: 'Técnica ruim' },
  { id: 'dor', label: 'Dor' },
] as const

export const TAG_LABEL: Record<string, string> = Object.fromEntries(TAGS.map((t) => [t.id, t.label]))
