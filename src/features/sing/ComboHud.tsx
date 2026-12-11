import {
  AnimatePresence,
  animate,
  motion,
  useMotionValue,
  useReducedMotionConfig,
  useTransform,
} from 'motion/react';
import { useEffect, useState } from 'react';
import { Shape } from '@/components/ui/Shape';
import type { NoteEvent } from '@/lib/combo';
import { cn } from '@/lib/cn';
import { EASE, SPRING } from '@/lib/motion';
import type { ShapeId } from '@/lib/performance';
import type { SingerTone } from './highway';

export interface HudState {
  combo: number;
  mult: number;
  spotMeter: number;
  spotOn: boolean;
  /** Último evento de nota, com chave crescente para disparar a animação. */
  event: (NoteEvent & { key: number }) | null;
}

export const emptyHud = (): HudState => ({
  combo: 0,
  mult: 1,
  spotMeter: 0,
  spotOn: false,
  event: null,
});

const TONE_TEXT: Record<SingerTone, string> = {
  p1: 'text-p1',
  p2: 'text-p2',
  p3: 'text-p3',
  p4: 'text-p4',
};

/**
 * Combo de quem canta (tempos do osu!lazer, LegacyDefaultComboCounter): a cada nota certa um
 * "fantasma" do número novo encolhe de 1.56× e some em 300 ms, e o número real dá um tranco
 * (1 → 1.1 → 1) 160 ms depois. Quebra: o número rola até 0 (20 ms por unidade, até 1 s) e treme.
 * Multiplicador entra com mola e anel; marco (25, 50, 100…) desliza da esquerda.
 */
export function ComboHud({
  hud,
  size = 'lg',
  name,
  tone,
  shape,
}: {
  hud: HudState;
  size?: 'lg' | 'sm';
  name?: string;
  tone?: SingerTone;
  shape?: ShapeId;
}) {
  const shown = useMotionValue(0);
  const text = useTransform(shown, (v) => `${Math.round(v)}`);
  const bump = useMotionValue(1);
  const shakeX = useMotionValue(0);
  const [milestone, setMilestone] = useState<{ n: number; key: number } | null>(null);
  const [broken, setBroken] = useState(false);
  const e = hud.event;
  const calm = useReducedMotionConfig();

  useEffect(() => {
    if (!e) return;
    if (e.kind === 'hit') {
      shown.set(e.combo);
      setBroken(false);
      if (e.milestone) setMilestone({ n: e.milestone, key: e.key });
      if (calm) return;
      const c = animate(bump, [1, 1.1, 1], { duration: 0.1, delay: 0.16, times: [0, 0.5, 1] });
      return () => c.stop();
    }
    if (e.kind === 'break' && e.lost > 0) {
      setBroken(true);
      if (calm) {
        shown.set(0);
        return;
      }
      const roll = animate(shown, 0, { duration: Math.min(1, e.lost * 0.02), ease: 'linear' });
      const shake = animate(shakeX, [0, -4, 4, -2, 0], { duration: e.lost > 20 ? 0.3 : 0.12 });
      return () => {
        roll.stop();
        shake.stop();
      };
    }
  }, [e, shown, bump, shakeX, calm]);

  useEffect(() => {
    if (!milestone) return;
    const t = setTimeout(() => setMilestone(null), 900);
    return () => clearTimeout(t);
  }, [milestone]);

  const big = size === 'lg';
  return (
    <div className={cn('relative flex flex-col items-start', big ? 'gap-1' : 'gap-0.5')}>
      {name && (
        <span
          className={cn(
            'flex items-center gap-1.5 text-[13px] font-semibold',
            tone ? TONE_TEXT[tone] : 'text-muted',
          )}
        >
          {shape && <Shape id={shape} className="h-3.5 w-3.5" />}
          {name}
        </span>
      )}
      <motion.div className="flex items-end gap-2" style={{ x: shakeX }}>
        <span className="relative">
          {e?.kind === 'hit' && (
            <motion.span
              key={e.key}
              aria-hidden
              className={cn(
                'absolute left-0 top-0 origin-bottom-left font-extrabold leading-none text-fg [font-stretch:80%]',
                big ? 'text-[clamp(2.5rem,7vw,4.5rem)]' : 'text-[1.75rem]',
              )}
              initial={{ scale: 1.56, opacity: 0.6 }}
              animate={{ scale: 1, opacity: 0 }}
              transition={{ duration: 0.3, ease: 'linear' }}
            >
              {e.combo}x
            </motion.span>
          )}
          <motion.span
            className={cn(
              'relative inline-flex origin-bottom-left font-extrabold leading-none [font-stretch:80%] [text-shadow:0_2px_12px_hsl(var(--bg)/0.9)]',
              big ? 'text-[clamp(2.5rem,7vw,4.5rem)]' : 'text-[1.75rem]',
              broken ? 'text-muted' : 'text-fg',
            )}
            style={{ scale: bump }}
          >
            <motion.span>{text}</motion.span>x
          </motion.span>
        </span>
        <span className="relative mb-1">
          <motion.span
            key={hud.mult}
            className={cn(
              'relative inline-block rounded-ctl px-2 py-0.5 text-[15px] font-extrabold',
              hud.mult > 1 ? 'bg-spot text-bg' : 'bg-raise text-muted',
              hud.spotOn && 'bg-gel text-bg',
            )}
            initial={{ scale: 0.6, rotate: -15 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={SPRING.pop}
          >
            ×{hud.spotOn ? hud.mult * 2 : hud.mult}
          </motion.span>
          {e?.kind === 'hit' && e.tierUp && (
            <motion.span
              key={`ring${e.key}`}
              aria-hidden
              className="absolute inset-0 rounded-ctl border-2 border-spot"
              initial={{ scale: 1, opacity: 0.6 }}
              animate={{ scale: 1.6, opacity: 0 }}
              transition={{ duration: 0.35, ease: EASE.outQuint }}
            />
          )}
        </span>
      </motion.div>
      {big && (
        <div
          className="flex items-center gap-2"
          title="Holofote: douradas bem cantadas enchem; cheio dobra o multiplicador"
        >
          <span aria-hidden className="relative block h-1.5 w-24 overflow-hidden bg-line">
            <motion.span
              className="absolute inset-0 origin-left bg-gel"
              animate={{ scaleX: hud.spotOn ? 1 : hud.spotMeter }}
              transition={{ duration: 0.5, ease: EASE.outQuint }}
            />
          </span>
          <span className={cn('text-[13px] font-semibold', hud.spotOn ? 'text-gel' : 'text-muted')}>
            {hud.spotOn ? 'Holofote ×2' : 'Holofote'}
          </span>
        </div>
      )}
      <AnimatePresence>
        {milestone && (
          <motion.p
            key={milestone.key}
            role="status"
            className="absolute left-0 top-full mt-2 whitespace-nowrap bg-spot px-3 py-1 text-xl font-extrabold text-bg [font-stretch:85%]"
            initial={{ x: '-120%', skewX: -8, opacity: 0 }}
            animate={{ x: 0, skewX: 0, opacity: 1 }}
            exit={{ x: -40, opacity: 0, transition: { duration: 0.4, ease: EASE.outQuint } }}
            transition={SPRING.pop}
          >
            {milestone.n} seguidas
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
