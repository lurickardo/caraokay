import { cva, type VariantProps } from 'class-variance-authority';
import { type HTMLMotionProps, motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { Spinner } from './loading';
import { SPRING } from '@/lib/motion';
import { sfx } from '@/lib/sfx';

// Retângulo de raio pequeno (DESIGN.md). Camada de jogo: o botão responde como peça de jogo —
// cresce um pouco sob o ponteiro (só mouse; toque não tem hover), afunda ao apertar e volta com
// sobra ao soltar, com som curto. É o único componente que cresce no hover.
const button = cva(
  'inline-flex select-none items-center justify-center gap-2 rounded-ctl font-semibold transition-[background-color,color,border-color] duration-150 ease-out disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        primary: 'bg-spot text-bg [@media(hover:hover)]:hover:bg-spot/85',
        outline: 'border border-line text-fg [@media(hover:hover)]:hover:border-fg/60',
        ghost:
          'text-muted [@media(hover:hover)]:hover:bg-raise [@media(hover:hover)]:hover:text-fg',
      },
      size: {
        md: 'h-11 px-4 text-[15px]',
        lg: 'h-14 px-6 text-lg',
        icon: 'h-11 w-11',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

type Props = Omit<HTMLMotionProps<'button'>, 'children'> &
  VariantProps<typeof button> & {
    pending?: boolean;
    children?: ReactNode;
    /** Sem som (ações repetidas em sequência, como setas). */
    silent?: boolean;
  };

const HOVER = { scale: 1.05, transition: { duration: 0.2, ease: [0.22, 1, 0.36, 1] } } as const;
const TAP = { scale: 0.95, transition: { duration: 0.1 } } as const;

export function Button({
  className,
  variant,
  size,
  pending,
  silent,
  children,
  disabled,
  onClick,
  onPointerEnter,
  ...rest
}: Props) {
  const off = disabled || pending;
  return (
    <motion.button
      type="button"
      className={cn(button({ variant, size }), className)}
      disabled={off}
      aria-busy={pending || undefined}
      // anti-ai-allow: camada de jogo (DESIGN.md): só o botão cresce no hover, e só com mouse.
      whileHover={off ? undefined : HOVER}
      whileTap={off ? undefined : TAP}
      transition={SPRING.release}
      onPointerEnter={(e) => {
        if (!off && !silent && e.pointerType === 'mouse') sfx.hover();
        onPointerEnter?.(e);
      }}
      onClick={(e) => {
        if (!silent) sfx.click();
        onClick?.(e);
      }}
      {...rest}
    >
      {pending && <Spinner />}
      {children}
    </motion.button>
  );
}
