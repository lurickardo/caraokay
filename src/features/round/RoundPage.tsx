import { motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { QueuePanel } from '@/features/queue/QueuePanel';
import { singerNames, useAddToQueue } from '@/features/queue/useOrderedQueue';
import { cn } from '@/lib/cn';
import { EASE } from '@/lib/motion';
import { LIMITS, MODE_LABEL, type Mode, roundProblem } from '@/lib/performance';
import { useSession } from '@/stores/sessionStore';
import { ModeStep } from './ModeStep';
import { PeopleStep } from './PeopleStep';
import { type PickedSong, SongStep } from './SongStep';

const STEPS = [
  { id: 'modo', label: 'Modo' },
  { id: 'quem', label: 'Quem canta' },
  { id: 'musica', label: 'Música' },
] as const;
type Step = (typeof STEPS)[number]['id'];

/**
 * Montar a rodada em 3 passos (modo → quem canta → música). Passo na URL: Voltar do navegador
 * volta um passo. O botão de seguir diz o próximo passo, ou o que falta.
 */
export function RoundPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const step = (params.get('passo') as Step | null) ?? 'modo';
  const { mode, singers, difficulty, set } = useSession();
  const addToQueue = useAddToQueue();
  const [queued, setQueued] = useState<string | null>(null);
  const problem = roundProblem(mode, singers);
  const go = (s: Step) => setParams({ passo: s });

  useEffect(() => {
    if (!queued) return;
    const t = setTimeout(() => setQueued(null), 2500);
    return () => clearTimeout(t);
  }, [queued]);

  // Música sem rodada pronta: volta para quem canta.
  if (step === 'musica' && problem) return <Navigate to="/rodada?passo=quem" replace />;

  const pickMode = (m: Mode) => {
    const [, max] = LIMITS[m];
    let next = singers.filter((s) => s.name.trim()).slice(0, max);
    if (m === 'passa') next = next.map((s, i) => ({ ...s, team: s.team ?? ((i % 2) as 0 | 1) }));
    set({ mode: m, singers: next });
    go('quem');
  };

  const pickSong = (song: PickedSong, now: boolean) => {
    const entry = addToQueue({
      songId: song.id,
      title: song.title,
      artist: song.artist,
      videoId: song.videoId,
      mode,
      difficulty,
      singers,
    });
    if (now) navigate(`/cantar/${song.id}?fila=${entry.id}`);
    else setQueued(`Na fila: ${singerNames(entry)}, ${song.title}.`);
  };

  const at = STEPS.findIndex((s) => s.id === step);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 overflow-x-clip px-4 pb-32 sm:px-6">
      <div className="min-w-0">
        <nav aria-label="Passos da rodada" className="mt-4">
          <ol className="flex gap-1">
            {STEPS.map((s, i) => (
              <li key={s.id} className="flex-1">
                <button
                  type="button"
                  onClick={() =>
                    i < at || (i === at + 1 && !problem) || i === 0 ? go(s.id) : undefined
                  }
                  aria-current={s.id === step ? 'step' : undefined}
                  className={cn(
                    'flex h-11 w-full flex-col justify-end border-b-[3px] text-left text-[13px] font-semibold transition-colors duration-150',
                    i < at
                      ? 'border-fg/60 text-fg'
                      : i === at
                        ? 'border-spot text-fg'
                        : 'border-line text-muted',
                  )}
                >
                  <span className="pb-1">
                    {i + 1}. {s.label}
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <h1 className="mt-6 text-[clamp(2rem,6vw,2.75rem)] font-extrabold leading-none [font-stretch:80%]">
          {step === 'modo' ? 'Como vai ser?' : step === 'quem' ? 'Quem canta?' : 'Que música?'}
        </h1>
        {step !== 'modo' && (
          <p className="mt-2 text-[15px] text-muted">
            {MODE_LABEL[mode]}
            {singers.length > 0 && `: ${singers.map((s) => s.name).join(', ')}`}
          </p>
        )}

        {/* Só a entrada anima: esperar a saída travava a troca com a aba em segundo plano. */}
        <motion.div
          key={step}
          className="mt-6"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0, transition: { duration: 0.3, ease: EASE.outQuint } }}
        >
          {step === 'modo' && <ModeStep value={mode} onPick={pickMode} />}
          {step === 'quem' && <PeopleStep mode={mode} />}
          {step === 'musica' && <SongStep onPick={pickSong} />}
        </motion.div>

        {queued && (
          <p role="status" className="mt-4 text-[15px] font-semibold text-hit">
            {queued}
          </p>
        )}
      </div>

      {/* Fila logo abaixo do passo (largura cheia: o painel tem colunas de ordem e status). */}
      <QueuePanel />

      {step === 'quem' && (
        // CTA fixo embaixo, dentro da área do polegar; diz o próximo passo ou o que falta.
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/95 px-4 py-3 sm:px-6">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            <Button variant="ghost" onClick={() => go('modo')}>
              Voltar
            </Button>
            <Button size="lg" className="ml-auto" disabled={!!problem} onClick={() => go('musica')}>
              {problem ?? 'Escolher a música'}
            </Button>
          </div>
        </div>
      )}
    </main>
  );
}
