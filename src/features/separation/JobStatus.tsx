import { cn } from '@/lib/cn';
import { JOB_LABEL, type Job, jobProgress } from './jobs';

/** Barra da trilha sem voz: o que está acontecendo, quanto falta, e erro com o que fazer. */
export function JobStatus({
  job,
  onRetry,
  className,
}: {
  job: Job | undefined;
  onRetry?: () => void;
  className?: string;
}) {
  if (!job) return null;
  const p = jobProgress(job);
  return (
    <div
      className={cn('flex flex-col gap-2', className)}
      role={job.error ? 'alert' : 'status'}
      aria-busy={!job.error}
    >
      <div className="flex items-baseline justify-between gap-4">
        <span className={cn('text-[15px]', job.error ? 'text-miss' : 'text-fg')}>
          {job.error ? `Não deu para tirar a voz: ${job.error}` : `${JOB_LABEL[job.stage]}…`}
        </span>
        {!job.error && (
          <span className="text-[1.5rem] font-extralight leading-none">{Math.round(p * 100)}%</span>
        )}
      </div>
      {/* Sem `p` a etapa não tem medida: trecho indeterminado sobre o que já foi feito. */}
      <span aria-hidden className="relative block h-[3px] bg-line">
        <span
          className={cn(
            'absolute inset-0 origin-left transition-transform duration-200 ease-out',
            job.error ? 'bg-miss' : 'bg-spot',
          )}
          style={{ transform: `scaleX(${job.error ? 1 : p})` }}
        />
        {job.p === undefined && !job.error && job.stage !== 'queued' && (
          <span className="absolute inset-0 overflow-hidden">
            <span className="absolute inset-y-0 left-0 w-[28%] animate-[indeterminate_1.4s_var(--ease-out)_infinite] bg-fg/60" />
          </span>
        )}
      </span>
      {job.error && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="self-start text-[15px] font-semibold text-fg underline underline-offset-4"
        >
          Tentar de novo
        </button>
      )}
    </div>
  );
}
