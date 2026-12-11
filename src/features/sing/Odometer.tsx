import { cn } from '@/lib/cn';

/**
 * Placar que rola dígito a dígito quando muda (como contador mecânico). Só o dígito que mudou
 * se move; os outros ficam parados — o movimento mostra *quanto* subiu.
 */
export function Odometer({
  value,
  className,
  digits = 0,
}: {
  value: number;
  className?: string;
  /** Casas fixas: as vazias aparecem apagadas (osu!: "wireframe" do placar). */
  digits?: number;
}) {
  const raw = value.toLocaleString('pt-BR');
  const ghost = Math.max(0, digits - String(Math.trunc(value)).length);
  const chars = raw.split('');
  return (
    <span className={cn('inline-flex leading-none', className)} aria-hidden>
      {Array.from({ length: ghost }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: casas vazias posicionais.
        <span key={`g${i}`} className="inline-block w-[0.62em] text-center opacity-25">
          0
        </span>
      ))}
      {chars.map((c, i) => {
        // Chave a partir da direita: casas não trocam de identidade quando o número cresce.
        const key = chars.length - i;
        if (!/\d/.test(c)) {
          return <span key={`s${key}`}>{c}</span>;
        }
        const d = Number(c);
        return (
          <span key={key} className="relative inline-block h-[1em] w-[0.62em] overflow-hidden">
            <span
              className="absolute inset-x-0 top-0 flex flex-col transition-transform duration-[250ms] [transition-timing-function:cubic-bezier(0.5,1,0.89,1)]"
              style={{ transform: `translateY(${-d}em)` }}
            >
              {'0123456789'.split('').map((n) => (
                <span key={n} className="h-[1em] text-center">
                  {n}
                </span>
              ))}
            </span>
          </span>
        );
      })}
    </span>
  );
}
