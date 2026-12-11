import confetti from 'canvas-confetti';
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/loading';
import { Shape } from '@/components/ui/Shape';
import { singerNames, useAddToQueue, useOrderedQueue } from '@/features/queue/useOrderedQueue';
import type { Performer, ResultState } from '@/features/sing/SingPage';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { EASE, SPRING } from '@/lib/motion';
import { PALETTE } from '@/lib/palette';
import { type Grade, GRADES, gradeFor, tierFor } from '@/lib/scoring';
import { sfx } from '@/lib/sfx';
import { earnedAt, PerformanceChart } from './PerformanceChart';
import { TierArt } from './TierArt';

const TEXT_TONE = { p1: 'text-p1', p2: 'text-p2', p3: 'text-p3', p4: 'text-p4' } as const;

/**
 * Sequência do resultado (osu!lazer, AccuracyCircle), em segundos desde a abertura:
 * 0 painel · 0.45 nota e gráfico contam por 3 s (OutExpo) com ticks · selo a cada faixa cruzada ·
 * 1.95 impacto da letra · 2.5 confete (S+) e números da apresentação. Clique ou tecla pula.
 */
const T = { count: 0.45, countFor: 3, letter: 1.95, extras: 2.5, end: 3.6 };
const outExpo = (x: number) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x));
const BADGES = GRADES.filter(([g]) => g !== 'D' && g !== 'SS').reverse();

export function ResultPage() {
  const state = useLocation().state as ResultState | null;
  if (!state?.performers) return <Navigate to="/" replace />;
  return <Result {...state} />;
}

/** Manchete: quem ganhou e com que nota, conforme o modo. */
function headline({ mode, performers }: ResultState): { who: string; verb: string; score: number } {
  const ps = performers;
  if (ps.length === 1) return { who: ps[0]!.name, verb: 'cantou', score: ps[0]!.score };
  if (mode === 'dueto') {
    const avg = Math.round(ps.reduce((s, p) => s + p.score, 0) / ps.length);
    return { who: ps.map((p) => p.name).join(' e '), verb: 'cantaram juntos', score: avg };
  }
  if (mode === 'passa') {
    const team = (t: 0 | 1) => {
      const m = ps.filter((p) => (p.team ?? 0) === t);
      const w = m.reduce((s, p) => s + p.weight, 0);
      return w ? Math.round(m.reduce((s, p) => s + p.score * p.weight, 0) / w) : -1;
    };
    const [a, b] = [team(0), team(1)];
    if (a === b) return { who: 'Empate', verb: 'entre os times', score: a };
    return { who: `Time ${a > b ? 1 : 2}`, verb: 'venceu', score: Math.max(a, b) };
  }
  const best = ps.reduce((a, p) => (p.score > a.score ? p : a));
  const tie = ps.filter((p) => p.score === best.score).length > 1;
  return tie
    ? { who: 'Empate', verb: 'no duelo', score: best.score }
    : { who: best.name, verb: 'venceu o duelo', score: best.score };
}

function Result(props: ResultState) {
  const { songId, title, artist, mode, difficulty, performers } = props;
  const navigate = useNavigate();
  const addToQueue = useAddToQueue();
  const next = useOrderedQueue()[0];
  const reduce = useReducedMotion();
  const head = headline(props);
  const solo = performers.length === 1;
  const lines = solo ? performers[0]!.lines : performers.flatMap((p) => p.lines);
  const grade = gradeFor(head.score);
  const tier = tierFor(head.score);
  const [t, setT] = useState(reduce ? T.end : 0);
  // ids[i] = nota salva do cantor i; failed = quem ainda não conseguiu salvar (tem retry).
  const [save, setSave] = useState<{
    ids: (number | undefined)[];
    failed: number[];
    rank?: number;
    error?: string;
    pending: boolean;
    undone?: boolean;
  }>({ ids: [], failed: [], pending: true });
  const saved = useRef(false);
  const fired = useRef({ tick: 0, badges: 0, letter: false, confetti: false });

  const p = outExpo(Math.max(0, Math.min(1, (t - T.count) / T.countFor)));
  const shown = Math.round(head.score * earnedAt(lines.length ? lines : [0], p));
  const letterIn = t >= T.letter;
  const extrasIn = t >= T.extras;

  // Uma linha por cantor; falha de um não perde o outro, e o retry manda só quem falhou.
  const send = useCallback(
    (who: number[]) => {
      setSave((s) => ({ ...s, pending: true, failed: [], error: undefined }));
      void Promise.allSettled(
        who.map((i) => {
          const pf = performers[i]!;
          return api.saveScore({
            player: pf.name,
            songId,
            score: pf.score,
            difficulty: pf.difficulty ?? difficulty,
            mode,
            team: pf.team === undefined ? null : `Time ${pf.team + 1}`,
            accuracy: pf.accuracy,
            goldens: pf.goldens,
            streak: pf.streak,
            maxCombo: pf.maxCombo,
          });
        }),
      ).then((rs) =>
        setSave((s) => {
          const ids = [...s.ids];
          const failed: number[] = [];
          let { rank, error } = s;
          rs.forEach((r, k) => {
            const i = who[k]!;
            if (r.status === 'fulfilled') {
              ids[i] = r.value.id;
              if (i === 0) rank = r.value.rankToday;
            } else {
              failed.push(i);
              error = (r.reason as Error).message;
            }
          });
          return { ...s, ids, failed, rank, error, pending: false };
        }),
      );
    },
    [performers, songId, difficulty, mode],
  );

  // Salva ao abrir, uma vez (StrictMode monta duas vezes em dev).
  useEffect(() => {
    if (saved.current) return;
    saved.current = true;
    send(performers.map((_, i) => i));
  }, [performers, send]);

  // Relógio da sequência (tela de resultado: sem música, sons liberados).
  useEffect(() => {
    if (reduce) return;
    const c = animate(0, T.end, { duration: T.end, ease: 'linear', onUpdate: setT });
    return () => c.stop();
  }, [reduce]);

  const skip = useCallback(() => setT(T.end), []);
  useEffect(() => {
    if (t >= T.end) return;
    const onKey = () => skip();
    window.addEventListener('keydown', onKey, { once: true });
    return () => window.removeEventListener('keydown', onKey);
  }, [t, skip]);

  // Sons e marcos da sequência, cada um uma vez.
  useEffect(() => {
    const f = fired.current;
    if (p > 0 && p < 1) {
      // Ticks com intervalo crescendo de 18 a 300 ms (OutSine) e tom subindo com a nota.
      const gap = 18 + 282 * Math.sin((p * Math.PI) / 2);
      if (t * 1000 - f.tick >= gap) {
        f.tick = t * 1000;
        sfx.tick(p);
      }
    }
    const crossed = BADGES.filter(([, min]) => shown >= min).length;
    while (f.badges < crossed) sfx.dink(f.badges++);
    if (letterIn && !f.letter) {
      f.letter = true;
      if (t < T.end) sfx.impact(grade !== 'D' && grade !== 'C');
    }
    if (extrasIn && !f.confetti) {
      f.confetti = true;
      if (!reduce && (grade === 'S' || grade === 'SS')) {
        const colors = [PALETTE.spot, PALETTE.gel, PALETTE.fg];
        const n = grade === 'SS' ? 120 : 80;
        confetti({
          particleCount: n,
          spread: 70,
          origin: { x: 0.25, y: 0.6 },
          colors,
          disableForReducedMotion: true,
        });
        confetti({
          particleCount: n,
          spread: 70,
          origin: { x: 0.75, y: 0.6 },
          colors,
          disableForReducedMotion: true,
        });
        if (grade === 'SS') sfx.fanfare();
      }
    }
  }, [t, p, shown, letterIn, extrasIn, grade, reduce]);
  useEffect(
    () => () => {
      confetti.reset();
    },
    [],
  );

  const again = () => {
    const e = addToQueue({
      songId,
      title,
      artist,
      videoId: props.videoId,
      mode,
      difficulty,
      singers: performers.map((pf) => ({
        name: pf.name,
        mic: pf.mic,
        team: pf.team,
        difficulty: pf.difficulty,
        shape: pf.shape,
      })),
    });
    navigate(`/cantar/${songId}?fila=${e.id}`);
  };

  const [undoing, setUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const undo = async () => {
    setUndoing(true);
    setUndoError(null);
    try {
      await Promise.all(save.ids.flatMap((id) => (id === undefined ? [] : [api.deleteScore(id)])));
      setSave((s) => ({ ...s, undone: true }));
    } catch (e) {
      setUndoError((e as Error).message);
    } finally {
      setUndoing(false);
    }
  };

  const best = performers.reduce((a, pf) => (pf.score > a.score ? pf : a));
  const stats = [
    ['Maior sequência', `${best.maxCombo}x`],
    ['Acerto médio', `${Math.round(best.accuracy * 100)}%`],
    ['Douradas', `${best.goldens}`],
    ['Linhas perfeitas seguidas', `${best.streak}`],
  ];

  return (
    <motion.main
      onClick={t < T.end ? skip : undefined}
      className="mx-auto flex min-h-full w-full max-w-5xl flex-col justify-center gap-6 px-4 py-8 sm:px-6"
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.2, ease: EASE.outQuint }}
    >
      <header>
        <p className="text-lg text-muted">
          {head.who} {head.verb}
        </p>
        <h1 className="text-[clamp(1.75rem,6vw,2.75rem)] font-extrabold leading-tight [font-stretch:80%]">
          {title} <span className="font-extralight text-muted">{artist}</span>
        </h1>
      </header>

      {solo ? (
        <PerformanceChart lines={lines.length ? lines : [0]} progress={p} />
      ) : (
        <Board performers={performers} progress={p} showGrades={letterIn} />
      )}

      <section className="grid items-end gap-6 md:grid-cols-[1fr_auto]">
        <div className="flex flex-col gap-3">
          <ol className="flex gap-2" aria-label="Faixas da nota">
            {BADGES.map(([g, min], i) => {
              const on = shown >= min;
              return (
                <li key={g} className="relative">
                  <motion.span
                    className={cn(
                      'grid h-9 w-9 place-items-center rounded-ctl border text-[15px] font-extrabold',
                      on ? 'border-spot bg-spot text-bg' : 'border-line text-muted',
                    )}
                    animate={on ? { scale: [1.25, 1] } : { scale: 1 }}
                    transition={SPRING.pop}
                  >
                    {g}
                  </motion.span>
                  <span className="sr-only">
                    {on ? `${g} alcançada` : `${g} a partir de ${min}`}
                  </span>
                  {on && i >= 0 && (
                    <motion.span
                      aria-hidden
                      className="absolute inset-0 rounded-ctl border-2 border-spot"
                      initial={{ scale: 1, opacity: 0.7 }}
                      animate={{ scale: 1.7, opacity: 0 }}
                      transition={{ duration: 0.5, ease: EASE.outQuint }}
                    />
                  )}
                </li>
              );
            })}
          </ol>
          <div className="flex items-end gap-5">
            <output
              className="block text-[clamp(4.5rem,18vw,9rem)] font-extralight leading-[0.85]"
              aria-label={`Nota final ${head.score}`}
            >
              {shown.toLocaleString('pt-BR')}
            </output>
            <AnimatePresence>
              {letterIn && <GradeLetter grade={grade} key={grade} />}
            </AnimatePresence>
          </div>
          <div className="min-h-[4.5rem]">
            {letterIn && (
              <motion.div
                initial={reduce ? false : { opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.24, ease: EASE.outQuint }}
              >
                <h2 className="text-[clamp(1.75rem,6vw,2.75rem)] font-extrabold leading-none [font-stretch:80%]">
                  {tier.title}
                </h2>
                <p className="text-lg text-muted">{tier.subtitle}</p>
              </motion.div>
            )}
          </div>
        </div>
        <div className="hidden h-60 w-60 md:block">{letterIn && <TierArt tier={tier.key} />}</div>
      </section>

      {extrasIn && (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t border-line pt-4 sm:grid-cols-4">
          {stats.map(([k, v], i) => (
            <motion.div
              key={k}
              initial={reduce ? false : { opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.24, ease: EASE.outQuint, delay: i * 0.05 }}
            >
              <dt className="text-[13px] text-muted">
                {k}
                {!solo && ` (${best.name})`}
              </dt>
              <dd className="text-[2rem] font-extralight leading-none">{v}</dd>
            </motion.div>
          ))}
        </dl>
      )}

      <footer className="flex flex-wrap items-center gap-3 border-t border-line pt-6">
        {next ? (
          <Button size="lg" onClick={() => navigate(`/cantar/${next.songId}?fila=${next.id}`)}>
            Próximo: {singerNames(next)}, {next.title}
          </Button>
        ) : (
          <Button size="lg" onClick={() => navigate('/rodada?passo=musica')}>
            Escolher a próxima
          </Button>
        )}
        <Button size="lg" variant="outline" onClick={again}>
          Cantar de novo
        </Button>
        <Button size="lg" variant="ghost" onClick={() => navigate('/ranking')}>
          Ver ranking
        </Button>
        <span className="ml-auto flex flex-wrap items-center gap-3">
          <span
            className={cn(
              'flex items-center gap-2 text-[15px]',
              save.failed.length ? 'text-miss' : 'text-muted',
            )}
            role={save.failed.length ? 'alert' : 'status'}
            aria-busy={save.pending}
          >
            {save.pending && <Spinner />}
            {save.pending
              ? 'Salvando no ranking…'
              : save.failed.length
                ? `Não salvou no ranking${save.error ? `: ${save.error}` : ''}.`
                : save.undone
                  ? 'Não contou no ranking.'
                  : solo
                    ? `${save.rank}º lugar na noite`
                    : 'Notas de cada um salvas no ranking da noite'}
          </span>
          {save.failed.length > 0 && !save.pending && (
            <Button variant="outline" onClick={() => send(save.failed)}>
              Tentar de novo
            </Button>
          )}
          {save.ids.some((id) => id !== undefined) && !save.undone && !save.pending && (
            <Button variant="ghost" pending={undoing} onClick={undo}>
              Foi teste, não contar
            </Button>
          )}
          {undoError && (
            <span role="alert" className="text-[15px] text-miss">
              Não removeu: {undoError}
            </span>
          )}
        </span>
      </footer>
    </motion.main>
  );
}

/**
 * Impacto da letra (osu! RankText): A ou melhor entra com flash e assenta de 1.05 em 3 s;
 * abaixo de A cai 20 px com quique; D ainda inclina 5° depois de 0,7 s.
 */
function GradeLetter({ grade }: { grade: Grade }) {
  const high = grade === 'SS' || grade === 'S' || grade === 'A';
  return (
    <motion.span
      aria-label={`Letra ${grade}`}
      className={cn(
        'relative mb-2 inline-block text-[clamp(4rem,14vw,7rem)] font-extrabold leading-none [font-stretch:80%]',
        high ? 'text-spot' : 'text-fg',
      )}
      initial={high ? { scale: 1.6, opacity: 0 } : { y: -20, opacity: 0 }}
      animate={
        high
          ? { scale: [1.6, 1.05, 1], opacity: 1 }
          : { y: [-20, 0, -6, 0], opacity: 1, rotate: grade === 'D' ? [0, 0, 5] : 0 }
      }
      transition={
        high
          ? { duration: 3, times: [0, 0.05, 1], ease: EASE.outQuint }
          : {
              duration: grade === 'D' ? 0.9 : 0.35,
              times: grade === 'D' ? [0, 0.2, 0.3, 0.35] : undefined,
            }
      }
    >
      {grade}
      {high && (
        <motion.span
          aria-hidden
          className="absolute inset-0 text-fg"
          initial={{ opacity: 0.9, scale: 1 }}
          animate={{ opacity: 0, scale: 1.8 }}
          transition={{ duration: 1.2, ease: EASE.outQuint }}
        >
          {grade}
        </motion.span>
      )}
    </motion.span>
  );
}

/** Uma linha por cantor: forma e nome na cor dele, gráfico da parte dele, nota e letra. */
function Board({
  performers,
  progress,
  showGrades,
}: {
  performers: Performer[];
  progress: number;
  showGrades: boolean;
}) {
  return (
    <ul className="flex flex-col divide-y divide-line border-y border-line">
      {performers.map((pf, i) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: ordem fixa dos cantores da apresentação.
          key={i}
          className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-3 sm:grid-cols-[9rem_1fr_6rem_3rem]"
        >
          <span
            className={cn(
              'flex min-w-0 items-center gap-2 text-lg font-extrabold',
              pf.tone && TEXT_TONE[pf.tone],
            )}
          >
            {pf.shape && <Shape id={pf.shape} />}
            <span className="truncate">{pf.name}</span>
            {pf.team !== undefined && (
              <span className="text-[13px] font-semibold text-muted">time {pf.team + 1}</span>
            )}
          </span>
          <span className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto">
            <PerformanceChart lines={pf.lines.length ? pf.lines : [0]} progress={progress} />
          </span>
          <span className="text-right text-[2rem] font-extralight leading-none">
            {Math.round(
              pf.score * earnedAt(pf.lines.length ? pf.lines : [0], progress),
            ).toLocaleString('pt-BR')}
          </span>
          <span className="hidden text-right text-[1.75rem] font-extrabold text-spot sm:block">
            {showGrades && (
              <motion.span
                className="inline-block"
                initial={{ scale: 1.6, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ ...SPRING.pop, delay: i * 0.12 }}
              >
                {gradeFor(pf.score)}
              </motion.span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}
