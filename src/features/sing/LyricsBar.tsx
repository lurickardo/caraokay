import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { type MutableRefObject, type RefObject, useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/cn';
import type { Line } from '@/lib/ultrastar';
import type { SingerTone } from './highway';

const EASE = [0.23, 1, 0.32, 1] as const;
const LEAD_MS = 2500;

/**
 * Letra de karaokê: cada sílaba acende da esquerda para a direita no tempo exato da nota
 * (cópia colorida recortada por `clip-path`, escrita direto no DOM a cada frame — sem re-render).
 * Quando a linha acaba, a próxima sobe para o lugar dela.
 */
const WIPE: Record<SingerTone | 'spot', string> = {
  spot: 'text-spot',
  p1: 'text-p1',
  p2: 'text-p2',
  p3: 'text-p3',
  p4: 'text-p4',
};

export function LyricsBar({
  lines,
  timeRef,
  toneOf,
  compact = false,
}: {
  lines: Line[];
  timeRef: RefObject<number>;
  /** Cor do wipe por linha (quem canta); padrão âmbar. */
  toneOf?: (line: Line) => SingerTone | undefined;
  /** Dueto com partes simultâneas: duas barras, sem a linha seguinte. */
  compact?: boolean;
}) {
  const [idx, setIdx] = useState(0);
  const wipes = useRef<(HTMLSpanElement | null)[]>([]);
  const leadRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    let raf = 0;
    let shown = -1;
    const loop = () => {
      const now = timeRef.current ?? 0;
      let i = lines.findIndex((l) => l.endMs > now);
      if (i < 0) i = lines.length;
      if (i !== shown) {
        shown = i;
        setIdx(i);
      }
      const line = lines[i];
      line?.notes.forEach((n, k) => {
        const el = wipes.current[k];
        if (!el) return;
        const p = Math.min(1, Math.max(0, (now - n.startMs) / (n.endMs - n.startMs)));
        el.style.clipPath = `inset(-20% ${(1 - p) * 100}% -20% 0)`;
      });
      // Barra de espera antes da linha: encolhe até a primeira sílaba.
      const lead = leadRef.current;
      if (lead && line) {
        const gap = line.startMs - now;
        lead.style.opacity = gap > 600 && gap < 30_000 ? '1' : '0';
        lead.style.transform = `scaleX(${Math.min(1, Math.max(0, gap / LEAD_MS))})`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [lines, timeRef]);

  const current = lines[idx];
  const next = lines[idx + 1];
  const t = reduce ? { duration: 0 } : { duration: 0.28, ease: EASE };

  return (
    <div className="mx-auto flex max-w-5xl flex-col items-center px-6 text-center" aria-live="off">
      <div className="mb-4 h-[3px] w-40 bg-fg/15" aria-hidden>
        <div
          ref={leadRef}
          className="h-full origin-left bg-spot opacity-0 transition-opacity duration-200"
        />
      </div>
      <div
        className={cn(
          'relative flex flex-col items-center justify-start gap-3',
          compact ? 'min-h-[4.5rem]' : 'min-h-[8.5rem]',
        )}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {current && (
            <motion.p
              key={idx}
              layoutId={`line-${idx}`}
              className="text-[2.5rem] font-extrabold leading-[1.05] [font-stretch:82%] [text-shadow:0_2px_14px_hsl(var(--bg)/0.95),0_0_2px_hsl(var(--bg))] md:text-[3.5rem]"
              exit={{ opacity: 0, y: -18 }}
              transition={t}
            >
              <Syllables line={current} wipes={wipes} tone={toneOf?.(current) ?? 'spot'} />
            </motion.p>
          )}
          {next && !compact && (
            <motion.p
              key={idx + 1}
              layoutId={`line-${idx + 1}`}
              className="text-2xl font-semibold text-fg/55 [font-stretch:90%] [text-shadow:0_2px_10px_hsl(var(--bg)/0.95)]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={t}
            >
              {next.notes.map((n) => n.syllable).join('')}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Syllables({
  line,
  wipes,
  tone,
}: {
  line: Line;
  wipes: MutableRefObject<(HTMLSpanElement | null)[]>;
  tone: SingerTone | 'spot';
}) {
  wipes.current = [];
  return line.notes.map((n, k) => {
    const golden = n.type === 'golden' || n.type === 'goldenRap';
    return (
      <span
        // biome-ignore lint/suspicious/noArrayIndexKey: sílabas são posicionais e estáticas na linha.
        key={k}
        className={cn('relative inline-block whitespace-pre', n.type === 'freestyle' && 'italic')}
      >
        <span className="text-fg">{n.syllable}</span>
        <span
          ref={(el) => {
            wipes.current[k] = el;
          }}
          aria-hidden
          className={cn('absolute inset-0', golden ? 'text-gel' : WIPE[tone])}
          style={{ clipPath: 'inset(-20% 100% -20% 0)' }}
        >
          {n.syllable}
        </span>
      </span>
    );
  });
}
