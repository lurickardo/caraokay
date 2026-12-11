import { cn } from '@/lib/cn';

const W = 1000;
const H = 110;

/** Ponto (x, y) do gráfico na fração `p` (0..1) da música. */
function pointAt(lines: number[], p: number): [number, number] {
  if (lines.length < 2) return [p * W, H - (lines[0] ?? 0) * H];
  const f = p * (lines.length - 1);
  const i = Math.min(lines.length - 2, Math.floor(f));
  const v = lines[i]! + (lines[i + 1]! - lines[i]!) * (f - i);
  return [p * W, H - v * H];
}

/**
 * Perfeição de cada linha da música, desenhada até a fração `progress`. Abaixo, um traço por
 * linha na cor do resultado dela — dá para ver onde a música apertou.
 */
export function PerformanceChart({ lines, progress }: { lines: number[]; progress: number }) {
  const n = Math.max(1, lines.length - 1);
  const d = lines.map((v, i) => `${i ? 'L' : 'M'}${(i / n) * W},${H - v * H}`).join(' ');
  const [hx, hy] = pointAt(lines, progress);
  return (
    <svg
      viewBox={`-8 -8 ${W + 16} ${H + 40}`}
      className="h-auto w-full overflow-visible"
      role="img"
      aria-label={`Desempenho em ${lines.length} linhas da música`}
    >
      <line x1={0} x2={W} y1={H * 0.1} y2={H * 0.1} className="stroke-line" strokeDasharray="2 6" />
      <text x={W} y={H * 0.1 - 8} textAnchor="end" className="fill-muted text-[13px]">
        90%: bônus de linha cheio
      </text>
      <line x1={0} x2={W} y1={H} y2={H} className="stroke-line" />
      <path
        d={d}
        pathLength={1}
        strokeDasharray="1 1"
        strokeDashoffset={1 - progress}
        className="fill-none stroke-spot"
        strokeWidth={3}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {progress > 0 && progress < 1 && <circle cx={hx} cy={hy} r={7} className="fill-fg" />}
      {lines.map((v, i) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: uma marca por linha, ordem fixa.
          key={i}
          x={(i / n) * W - 3}
          y={H + 14}
          width={6}
          height={14}
          className={cn(
            'transition-opacity duration-200',
            v >= 0.65 ? 'fill-hit' : v >= 0.35 ? 'fill-spot' : 'fill-miss',
            i / n <= progress ? 'opacity-100' : 'opacity-0',
          )}
        />
      ))}
    </svg>
  );
}

/** Fração da nota final já "ganha" até `progress`, proporcional ao desempenho acumulado. */
export function earnedAt(lines: number[], progress: number): number {
  const total = lines.reduce((s, v) => s + v, 0);
  if (!total) return progress;
  const f = progress * lines.length;
  let acc = 0;
  for (let i = 0; i < lines.length; i++) acc += lines[i]! * Math.min(1, Math.max(0, f - i));
  return acc / total;
}
