/** Move um item de `from` para `to` (no lugar; serve para rascunhos do immer). */
export function moveItem<T>(arr: T[], from: number, to: number) {
  if (from === to || from < 0 || from >= arr.length || to < 0 || to >= arr.length) return
  const [item] = arr.splice(from, 1)
  arr.splice(to, 0, item)
}

/**
 * Para onde vai o item arrastado: quantos dos outros itens têm o meio acima do
 * meio do item arrastado. `mids` = posição vertical do meio de cada item antes do arraste.
 */
export function dropIndex(mids: number[], from: number, draggedMid: number): number {
  let to = 0
  for (let k = 0; k < mids.length; k++) if (k !== from && mids[k] < draggedMid) to++
  return to
}

/** Deslocamento visual de cada item enquanto outro é arrastado de `from` para `to`. */
export function shiftFor(k: number, from: number, to: number, size: number): number {
  if (k === from) return 0
  if (from < to && k > from && k <= to) return -size
  if (from > to && k >= to && k < from) return size
  return 0
}
