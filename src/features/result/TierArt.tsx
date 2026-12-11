import { motion, useReducedMotion } from 'motion/react';
import type { Tier } from '@/lib/scoring';

// Uma ilustração por faixa de nota. SVG inline para herdar os tokens de cor e animar partes.

const STAR = 'M100 22 L121 76 L178 78 L133 113 L149 168 L100 136 L51 168 L67 113 L22 78 L79 76 Z';

export function TierArt({ tier }: { tier: Tier['key'] }) {
  const reduce = useReducedMotion();
  // Toca uma vez na entrada: a arte reage ao resultado, não fica se mexendo sozinha.
  const loop = (d: number, delay = 0) =>
    reduce ? { duration: 0 } : { duration: d, delay, ease: [0.23, 1, 0.32, 1] as const };

  return (
    <svg viewBox="0 0 200 200" className="h-48 w-48 md:h-60 md:w-60" role="img" aria-hidden>
      {tier === 'legend' && (
        <>
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (
            <motion.line
              key={i}
              x1="100"
              y1="60"
              x2="100"
              y2="14"
              className="stroke-spot"
              strokeWidth="4"
              strokeLinecap="round"
              style={{ transformOrigin: '100px 100px', rotate: i * 30 }}
              animate={{ scale: [0.7, 1.08, 0.7], opacity: [0.3, 1, 0.3] }}
              transition={loop(1.6, i * 0.08)}
            />
          ))}
          {/* Taça */}
          <path
            d="M72 70 h56 v20 a28 28 0 0 1 -56 0 Z M92 118 h16 v18 h14 v10 h-44 v-10 h14 Z"
            className="fill-spot"
          />
          <path
            d="M72 76 h-12 a12 12 0 0 0 12 18 M128 76 h12 a12 12 0 0 1 -12 18"
            className="fill-none stroke-spot"
            strokeWidth="5"
          />
          <text x="100" y="98" textAnchor="middle" className="fill-bg text-[20px] font-extrabold">
            1º
          </text>
        </>
      )}

      {tier === 'star' && (
        <>
          <motion.path
            d={STAR}
            className="fill-spot"
            style={{ transformOrigin: '100px 100px' }}
            animate={{ rotate: [0, 8, -8, 0], scale: [1, 1.06, 1] }}
            transition={loop(2.4)}
          />
          {[
            [30, 40],
            [170, 50],
            [160, 160],
            [36, 150],
          ].map(([x, y], i) => (
            <motion.circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r="5"
              className="fill-fg"
              animate={{ scale: [0.95, 1.4, 0.95], opacity: [0, 1, 0] }}
              transition={loop(1.4, i * 0.35)}
            />
          ))}
        </>
      )}

      {tier === 'promise' && (
        <>
          <motion.g animate={{ y: [6, -6, 6] }} transition={loop(2.2)}>
            <path
              d={STAR}
              className="fill-spot/30 stroke-spot"
              strokeWidth="5"
              transform="translate(40 34) scale(0.6)"
            />
          </motion.g>
          <path
            d="M44 176 Q100 150 156 176"
            className="fill-none stroke-line"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <motion.path
            d="M100 166 V132"
            className="stroke-hit"
            strokeWidth="6"
            strokeLinecap="round"
            style={{ transformOrigin: '100px 166px' }}
            initial={{ scaleY: 0 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: reduce ? 0 : 1 }}
          />
          <path
            d="M100 146 q-22 -4 -24 -22 q20 0 24 22 M100 140 q20 -4 22 -20 q-18 0 -22 20"
            className="fill-hit"
          />
        </>
      )}

      {tier === 'shower' && (
        <>
          <path
            d="M60 30 h40 a10 10 0 0 1 10 10 v18"
            className="fill-none stroke-muted"
            strokeWidth="8"
            strokeLinecap="round"
          />
          <path
            d="M80 58 h60 a6 6 0 0 1 6 6 v4 h-72 v-4 a6 6 0 0 1 6 -6 Z"
            className="fill-muted"
          />
          {[86, 100, 114, 128, 142].flatMap((x, i) =>
            [0, 1].map((k) => (
              <motion.circle
                key={`${x}-${k}`}
                cx={x - 2}
                cy={80}
                r="4"
                className="fill-spot"
                animate={{ y: [0, 100], opacity: [1, 0] }}
                transition={loop(1.2, i * 0.12 + k * 0.6)}
              />
            )),
          )}
          <path d="M40 178 h120" className="stroke-line" strokeWidth="6" strokeLinecap="round" />
        </>
      )}

      {tier === 'flop' && (
        <motion.g
          style={{ transformOrigin: '100px 170px' }}
          animate={{ rotate: [-4, 4, -4] }}
          transition={loop(1.8)}
        >
          <rect
            x="70"
            y="28"
            width="60"
            height="84"
            rx="30"
            className="fill-surface stroke-muted"
            strokeWidth="5"
          />
          <path
            d="M84 40 l14 22 l-8 10 l16 26"
            className="fill-none stroke-spot"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            d="M58 92 a42 42 0 0 0 84 0 M100 134 v26 M78 166 h44"
            className="fill-none stroke-muted"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="88" cy="70" r="4" className="fill-fg" />
          <circle cx="112" cy="70" r="4" className="fill-fg" />
          <path
            d="M88 92 q12 -10 24 0"
            className="fill-none stroke-fg"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </motion.g>
      )}
    </svg>
  );
}
