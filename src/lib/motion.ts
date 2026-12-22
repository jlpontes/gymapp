import { useEffect, useRef } from 'react'

/** "Reduzir movimento" do iPhone (Ajustes › Acessibilidade › Movimento) está ligado? */
export function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
}

/**
 * Como rolar a tela até um ponto. O CSS (`scroll-behavior: auto` em src/index.css) não vale para
 * `scrollIntoView({ behavior: 'smooth' })` chamado pelo código; por isso a escolha é feita aqui.
 */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth'
}

/** Mesma curva do token --ease-pop (src/index.css): passa um pouco do tamanho e volta. */
const EASE_POP = 'cubic-bezier(0.34, 1.45, 0.64, 1)'

/**
 * Animação 1 da identidade (D5): o disco de "feito" enche a partir do centro (0,6 → 1, 160 ms).
 * Anime só o desenho do disco, nunca o botão: o alvo de toque fica do mesmo tamanho o tempo todo.
 * Com Reduzir movimento, nada: a cor e o ✓ já dizem que a série foi feita.
 */
export function popDisc(el: Element | null) {
  if (!el?.animate || prefersReducedMotion()) return
  el.animate([{ transform: 'scale(0.6)' }, { transform: 'scale(1)' }], { duration: 160, easing: EASE_POP })
}

/**
 * Ref para o desenho do disco: anima só quando `done` passa de falso para verdadeiro
 * (abrir um bloco com séries já feitas não anima nada).
 */
export function usePopWhenDone<T extends Element>(done: boolean) {
  const ref = useRef<T>(null)
  const was = useRef(done)
  useEffect(() => {
    if (done && !was.current) popDisc(ref.current)
    was.current = done
  }, [done])
  return ref
}
