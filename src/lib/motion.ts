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
