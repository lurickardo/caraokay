import type { Transition } from 'motion/react';

// Fonte única de movimento (DESIGN.md § Movimento e § Camada de jogo). Tempos e curvas tirados do
// osu!lazer (MainCirclePiece, DefaultJudgementPiece, LegacyDefaultComboCounter, AccuracyCircle).

export const EASE = {
  /** Padrão de UI: entrada e saída de interface. */
  out: [0.23, 1, 0.32, 1],
  /** Pop de julgamento, entradas com assentamento longo. */
  outQuint: [0.22, 1, 0.36, 1],
  /** Contagem do resultado, entrada do Holofote. */
  outExpo: [0.16, 1, 0.3, 1],
  /** Odômetro do placar (rola 250 ms). */
  outQuad: [0.5, 1, 0.89, 1],
  /** Queda do "Fora do tom" (cai acelerando). */
  inQuint: [0.64, 0, 0.78, 0],
} as const;

export const SPRING = {
  /** Resposta imediata, sem sobra (troca de passo, abas). */
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  /** Selo/banner entrando com leve sobra (multiplicador, marco de combo). */
  pop: { type: 'spring', bounce: 0.35, visualDuration: 0.3 },
  /** Soltar botão: volta ao tamanho com sobra visível (osu! OutElastic). */
  release: { type: 'spring', bounce: 0.6, visualDuration: 0.35 },
} satisfies Record<string, Transition>;

/** Ease-out aplicado à mão em canvas (0..1 → 0..1). */
export const easeOutQuint = (x: number) => 1 - (1 - x) ** 5;
export const easeInQuint = (x: number) => x ** 5;
export const easeOutQuad = (x: number) => 1 - (1 - x) ** 2;
