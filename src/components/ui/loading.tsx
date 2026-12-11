import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

// Peças de loading (DESIGN.md § Loading). Cada tipo de espera usa a sua:
// progresso conhecido → Bar com `p`; lista/página → Skeleton; botão → Button pending (Spinner);
// duração desconhecida sem layout → Bar sem `p` ou Busy.

/** Spinner de 16 px. Sob "reduzir movimento" fica parado (o texto ao lado diz o que acontece). */
export function Spinner({ className }: { className?: string }) {
  return (
    <Loader2
      className={cn('h-4 w-4 animate-spin motion-reduce:animate-none', className)}
      aria-hidden
    />
  );
}

/**
 * Barra de 3 px. Com `p` (0..1) enche como a nota cantada; sem `p` é indeterminada: um trecho
 * corre pela barra, sem fingir porcentagem. O pai põe `role="status"` e o texto.
 */
export function Bar({ p, error, className }: { p?: number; error?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn('relative block h-[3px] overflow-hidden bg-line', className)}>
      {p === undefined && !error ? (
        <span className="absolute inset-y-0 left-0 w-[28%] animate-[indeterminate_1.4s_var(--ease-out)_infinite] bg-spot" />
      ) : (
        <span
          className={cn(
            'absolute inset-0 origin-left transition-transform duration-200 ease-out',
            error ? 'bg-miss' : 'bg-spot',
          )}
          style={{ transform: `scaleX(${error ? 1 : (p ?? 0)})` }}
        />
      )}
    </span>
  );
}

/** Bloco de skeleton: use com o tamanho e o raio do elemento real (`rounded-ctl`/`rounded-media`). */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('block animate-[skeleton_1.6s_ease-in-out_infinite] bg-surface', className)}
    />
  );
}

/** Região viva para o leitor de tela: `label` é anunciado, `children` é o visual (aria-hidden). */
export function Busy({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
