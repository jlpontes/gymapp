/*
 * Classes de estado comuns, para cada cor ter um significado só (docs/DECISOES.md, identidade 0.5):
 * "escolhido" (aba, filtro, opção marcada) é NEUTRO: chapa clara + texto giz em negrito + contorno fino.
 * Nunca amarelo (warning é só o timer de descanso) nem verde (accent é ação e "feito").
 * O contorno fg/40 dá ≥ 3:1 contra a chapa, para o escolhido não depender só do tom de cinza.
 */
export const CHOSEN = 'bg-surface-3 font-bold text-fg ring-1 ring-inset ring-fg/40'
export const UNCHOSEN = 'bg-surface-2 text-soft active:bg-surface-3'
