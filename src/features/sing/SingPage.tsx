import { ArrowLeft, Pause, Play } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import YouTube, { type YouTubeEvent, type YouTubePlayer } from 'react-youtube';
import { Button } from '@/components/ui/button';
import { Bar, Busy, Skeleton, Spinner } from '@/components/ui/loading';
import { Shape } from '@/components/ui/Shape';
import { EASE, SPRING } from '@/lib/motion';
import { CLICKS_MS, type FrameSink, measureLatency } from '@/features/audio/calibrate';
import { useMics } from '@/features/audio/useMic';
import { mediaSource, YouTubeClock } from '@/features/player/youtubeClock';
import { singerNames, useOrderedQueue } from '@/features/queue/useOrderedQueue';
import { ensureInstrumental, useJobs } from '@/features/separation/jobs';
import { JobStatus } from '@/features/separation/JobStatus';
import { api } from '@/lib/api';
import { Combo, idealMultipliers } from '@/lib/combo';
import { cn } from '@/lib/cn';
import { assign, MODE_LABEL, type Mode, type Singer, stats } from '@/lib/performance';
import { type Difficulty, Scorer } from '@/lib/scoring';
import { type Line, parseSong, type Song } from '@/lib/ultrastar';
import { useAsync } from '@/lib/useAsync';
import { setSinging, sfx } from '@/lib/sfx';
import { useQueue } from '@/stores/queueStore';
import { DIFFICULTY_LABEL, LATENCY_FALLBACK, latencyKey, useSession } from '@/stores/sessionStore';
import {
  drawHighway,
  pitchRange,
  SINGER_TONES,
  type SingerTone,
  type Flash,
  makeRings,
  type Spark,
  type Stamp,
  type TrailPoint,
} from './highway';
import { ComboHud, emptyHud, type HudState } from './ComboHud';
import { LyricsBar } from './LyricsBar';
import { MeterResizer } from './MeterResizer';
import { Odometer } from './Odometer';

export interface Performer {
  name: string;
  mic: number;
  team?: 0 | 1;
  tone?: SingerTone;
  score: number;
  /** Perfeição 0..1 de cada linha pontuável dele, na ordem da música. */
  lines: number[];
  accuracy: number;
  goldens: number;
  streak: number;
  /** Quantas linhas da música couberam a ele (peso na nota do time). */
  weight: number;
  maxCombo: number;
  difficulty: Difficulty;
  shape?: Singer['shape'];
}

export interface ResultState {
  songId: string;
  title: string;
  artist: string;
  videoId: string;
  mode: Mode;
  difficulty: Difficulty;
  performers: Performer[];
}

interface Setup {
  mode: Mode;
  singers: Singer[];
  difficulty: Difficulty;
}

export function SingPage() {
  const { id = '' } = useParams();
  const entryId = useSearchParams()[0].get('fila');
  const found = useQueue((s) => s.entries.find((e) => e.id === entryId));
  // A entrada sai da fila quando a música começa; a tela segue com quem estava nela.
  const kept = useRef(found);
  if (found) kept.current = found;
  const entry = found ?? kept.current;
  const session = useSession();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useAsync(() => api.song(id), [id]);
  const song = useMemo(() => (data ? parseSong(data.txt) : null), [data]);
  const [stemReady, setStemReady] = useState(false);

  // Fila manda (quem, modo, dificuldade); sem fila, vale o último formulário da tela inicial.
  const setup = useMemo<Setup>(() => {
    const src = entry ?? session;
    const singers = src.singers
      .filter((s) => s.name.trim())
      .map((s) => ({ ...s, mic: s.mic < session.mics.length ? s.mic : 0 }));
    return {
      mode: singers.length > 1 ? src.mode : 'solo',
      singers: singers.length ? singers : [{ name: 'Anônimo', mic: 0 }],
      difficulty: src.difficulty,
    };
  }, [entry, session]);

  if (loading) return <SingSkeleton />;
  if (error || !song || !data) {
    return (
      <main role="alert" className="grid h-full place-items-center p-6">
        <div className="flex max-w-md flex-col gap-4">
          <p className="text-lg">
            Não deu para abrir essa música{error ? `: ${error.message}` : ''}.
          </p>
          <div className="flex flex-wrap gap-3">
            {error && (
              <Button size="lg" onClick={reload}>
                Tentar de novo
              </Button>
            )}
            <Button size="lg" variant="outline" onClick={() => navigate('/')}>
              Escolher outra música
            </Button>
          </div>
        </div>
      </main>
    );
  }
  if (!data.instrumental && !stemReady) {
    return <StemGate songId={id} song={song} onReady={() => setStemReady(true)} />;
  }
  return (
    <SingSession
      songId={id}
      song={song}
      initialOffset={data.offsetMs}
      setup={setup}
      entryId={entry?.id ?? null}
    />
  );
}

/** Espera da música com o desenho da tela de canto: faixa de título, medidor e letra. */
function SingSkeleton() {
  return (
    <Busy label="Carregando música…" className="flex h-full flex-col">
      <div aria-hidden className="flex h-full flex-col">
        <div className="flex items-center gap-3 border-b border-line px-4 py-3">
          <Skeleton className="h-11 w-11 rounded-ctl" />
          <span className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-5 w-1/3 rounded-ctl" />
            <Skeleton className="h-4 w-1/5 rounded-ctl" />
          </span>
          <Skeleton className="h-10 w-28 rounded-ctl" />
        </div>
        <Skeleton className="h-[20vh] min-h-[120px] w-full" />
        <div className="mt-auto flex flex-col items-center gap-3 pb-10">
          <Skeleton className="h-8 w-2/3 rounded-ctl" />
          <Skeleton className="h-8 w-1/2 rounded-ctl" />
        </div>
      </div>
    </Busy>
  );
}

/** Trilha sem voz é obrigatória: sem ela a música não abre (decisão da festa). */
function StemGate({ songId, song, onReady }: { songId: string; song: Song; onReady: () => void }) {
  const navigate = useNavigate();
  const job = useJobs((s) => s.jobs[songId]);
  const start = useCallback(() => {
    ensureInstrumental(songId).then(onReady, () => {});
  }, [songId, onReady]);
  useEffect(start, [start]);

  return (
    <main className="flex h-full flex-col justify-end gap-8 p-8 md:p-14">
      <div>
        <p className="text-lg text-muted">{song.artist}</p>
        <h1 className="text-[3.5rem] font-extrabold leading-[0.95] [font-stretch:78%] md:text-display">
          {song.title}
        </h1>
      </div>
      <p className="max-w-2xl text-lg text-muted">
        Antes de cantar, tiramos a voz original da música. Só na primeira vez; depois fica guardada
        no notebook. Com placa de vídeo dedicada leva perto de um minuto; em notebook simples pode
        levar vários. Dá para deixar as próximas músicas na fila: elas são preparadas antes.
      </p>
      <JobStatus job={job ?? { stage: 'queued' }} onRetry={start} className="max-w-2xl" />
      <div>
        <Button size="lg" variant="outline" onClick={() => navigate('/')}>
          Escolher outra música
        </Button>
      </div>
    </main>
  );
}

/**
 * Desliga a legenda do próprio vídeo (CC): a letra é nossa e ela aparecia por baixo, cortada
 * pela borda. `cc_load_policy: 0` não basta quando o vídeo ou a conta têm legenda ligada.
 */
function hideCaptions(player: YouTubePlayer) {
  try {
    player.unloadModule?.('captions');
    player.unloadModule?.('cc');
  } catch {
    // API interna do player; se mudar, a legenda só volta a aparecer, nada quebra.
  }
}

/**
 * Chamada ao player do YouTube que nunca derruba o canto: o vídeo é só imagem e o iframe às vezes
 * carrega pela metade (rede da festa). Sem isso, um erro dentro do loop parava medidor e placar.
 */
function video(player: YouTubePlayer | null, fn: (p: YouTubePlayer) => void) {
  if (!player) return;
  try {
    fn(player);
  } catch {}
}

const JUDGEMENT: [number, string, Stamp['tone'], Stamp['rank']][] = [
  [0.9, 'Perfeito', 'hit', 0],
  [0.65, 'Boa', 'hit', 1],
  [0.35, 'Quase', 'spot', 2],
  [0, 'Fora do tom', 'muted', 3],
];
const TEXT_TONE: Record<SingerTone, string> = {
  p1: 'text-p1',
  p2: 'text-p2',
  p3: 'text-p3',
  p4: 'text-p4',
};
const isGolden = (t: string) => t === 'golden' || t === 'goldenRap';
const byStart = (a: Line, b: Line) => a.startMs - b.startMs;

interface LaneState {
  trail: TrailPoint[];
  sparks: Spark[];
  stamps: Stamp[];
  flashes: Flash[];
  judged: number;
  sparked: Set<number>;
  lastGoldSpark: number;
}

type Phase = 'ready' | 'measuring' | 'countdown' | 'playing' | 'paused';

function SingSession({
  songId,
  song,
  initialOffset,
  setup,
  entryId,
}: {
  songId: string;
  song: Song;
  initialOffset: number;
  setup: Setup;
  entryId: string | null;
}) {
  const navigate = useNavigate();
  const { mics, latencyByDevice, meterVh, set } = useSession();
  const markSung = useQueue((s) => s.sung);
  const next = useOrderedQueue(entryId)[0];
  const { mode, singers, difficulty } = setup;
  const multi = singers.length > 1;
  const sungNow = useCallback(
    () =>
      markSung(
        entryId,
        songId,
        singers.map((s) => s.name),
      ),
    [markSung, entryId, songId, singers],
  );

  // Quem canta o quê, um Scorer por cantor, uma faixa de medidor por mic em uso.
  const plan = useMemo(() => assign(song, mode, singers), [song, mode, singers]);
  const toneOf = useCallback(
    (i: number): SingerTone => SINGER_TONES[(mode === 'passa' ? (singers[i]?.team ?? 0) : i) % 4]!,
    [mode, singers],
  );
  const scorers = useMemo(
    () =>
      plan.lines.map(
        (lines, i) => new Scorer({ ...song, lines }, singers[i]?.difficulty ?? difficulty),
      ),
    [plan, song, difficulty, singers],
  );
  // Combo por cantor; `ideal` = multiplicadores de uma execução perfeita (teto do bônus).
  const combos = useMemo(() => scorers.map(() => new Combo()), [scorers]);
  const ideal = useMemo(() => scorers.map((s) => idealMultipliers(s.lineShape())), [scorers]);
  const scoreOf = useCallback(
    (i: number) => scorers[i]!.score(combos[i]!.lineMult, ideal[i]),
    [scorers, combos, ideal],
  );
  const noteQueue = useMemo(
    () =>
      plan.lines.map((lines, i) =>
        lines.flatMap((l, line) => {
          const scored = l.notes.filter((n) => scorers[i]!.tunedRatio(n) !== null);
          return scored.map((note, k) => ({
            note,
            line,
            first: k === 0,
            last: k === scored.length - 1,
          }));
        }),
      ),
    [plan, scorers],
  );
  const cursor = useRef<number[]>([]);
  if (cursor.current.length !== noteQueue.length) cursor.current = noteQueue.map(() => 0);
  const hudKey = useRef(0);
  const usedMics = useMemo(
    () => [...new Set(singers.map((s) => s.mic))].sort((a, b) => a - b),
    [singers],
  );
  const lanes = useMemo(
    () =>
      usedMics.map((mic) => {
        const who = singers.flatMap((s, i) => (s.mic === mic ? [i] : []));
        const where = new Map<Line, { s: number; idx: number }>();
        const owner = new Map<Line, SingerTone>();
        for (const s of who) {
          plan.lines[s]!.forEach((l, idx) => {
            if (!where.has(l)) where.set(l, { s, idx });
            if (multi && !owner.has(l)) owner.set(l, toneOf(s));
          });
        }
        const lines = [...where.keys()].sort(byStart);
        const laneSong = { ...song, lines };
        const goldens = lines.flatMap((l) =>
          l.notes.filter((n) => isGolden(n.type)).map((n) => ({ n, s: where.get(l)!.s })),
        );
        return {
          mic,
          who,
          where,
          owner: multi ? owner : undefined,
          song: laneSong,
          range: pitchRange(lines.length ? laneSong : song),
          goldens,
          label:
            usedMics.length > 1
              ? {
                  text: `${mics[mic]?.name ?? `Mic ${mic + 1}`}: ${who.map((s) => singers[s]!.name).join(', ')}`,
                  tone: who.length === 1 ? toneOf(who[0]!) : ('muted' as const),
                }
              : undefined,
        };
      }),
    [usedMics, singers, plan, song, multi, toneOf, mics],
  );
  const deviceIds = useMemo(() => usedMics.map((m) => mics[m]?.deviceId ?? null), [usedMics, mics]);
  const latRef = useRef<number[]>([]);
  latRef.current = deviceIds.map((d) => latencyByDevice[latencyKey(d)] ?? LATENCY_FALLBACK);

  const audioRef = useRef<HTMLAudioElement>(null);
  const playerRef = useRef<YouTubePlayer | null>(null);
  const clock = useRef(new YouTubeClock()).current;
  const laneState = useRef<LaneState[]>([]);
  if (laneState.current.length !== lanes.length) {
    laneState.current = lanes.map(() => ({
      trail: [],
      sparks: [],
      stamps: [],
      flashes: [],
      judged: -1,
      sparked: new Set(),
      lastGoldSpark: 0,
    }));
  }
  const canvases = useRef<(HTMLCanvasElement | null)[]>([]);
  const timeRef = useRef(0);
  const offsetRef = useRef(initialOffset);
  const playingRef = useRef(false);
  const finished = useRef(false);
  const sink = useRef<FrameSink>(null);
  const bannerRef = useRef('');

  const [phase, setPhase] = useState<Phase>('ready');
  const [audioReady, setAudioReady] = useState(false);
  // Trilha sem voz falhou ao carregar / travou no meio da música (rede ou disco).
  const [audioError, setAudioError] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [clicksPlayed, setClicksPlayed] = useState(0);
  const [scores, setScores] = useState<number[]>(() => singers.map(() => 0));
  const [huds, setHuds] = useState<HudState[]>(() => singers.map(emptyHud));
  const [count, setCount] = useState<number | null>(null);
  const [leaving, setLeaving] = useState(false);
  const spotRef = useRef<HTMLDivElement>(null);
  // Menos movimento (sistema ou Ajustes): canvas sem anéis nem faíscas, Holofote sem piscar.
  const calm = useReducedMotionConfig() ?? false;
  const [toast, setToast] = useState<string | null>(null);
  const [banner, setBanner] = useState('');
  const [calError, setCalError] = useState<string | null>(null);

  const mic = useMics((k, f) => {
    if (sink.current) return sink.current(k, f);
    if (!playingRef.current) return;
    // Frame chegou agora, mas o som foi emitido ~latência antes (medida por mic).
    const t = clock.current() - offsetRef.current - (latRef.current[k] ?? LATENCY_FALLBACK);
    const lane = lanes[k];
    const st = laneState.current[k];
    if (!lane || !st) return;
    let point: TrailPoint = { t, midi: f.midi, credit: null, target: null, golden: false };
    for (const s of lane.who) {
      const note = scorers[s]!.noteAt(t);
      if (!note) continue;
      point = {
        ...point,
        credit: scorers[s]!.add(t, f.midi, f.voiced),
        target: note.midi,
        golden: isGolden(note.type),
      };
      break;
    }
    st.trail.push(point);
    if (st.trail.length > 600) st.trail.splice(0, 200);
  });

  const teamScore = useCallback(
    (team: 0 | 1, from: number[]) => {
      let sum = 0;
      let w = 0;
      singers.forEach((s, i) => {
        if ((s.team ?? 0) !== team) return;
        const weight = plan.lines[i]!.length;
        sum += from[i]! * weight;
        w += weight;
      });
      return w ? Math.round(sum / w) : 0;
    },
    [singers, plan],
  );

  const finish = useCallback(() => {
    if (finished.current) return;
    finished.current = true;
    playingRef.current = false;
    mic.stop();
    audioRef.current?.pause();
    // Só a sincronia deixa de ser guardada se falhar; a nota não depende disso.
    if (offsetRef.current !== initialOffset)
      api.saveOffset(songId, offsetRef.current).catch(() => {});
    sungNow();
    const state: ResultState = {
      songId,
      title: song.title,
      artist: song.artist,
      videoId: song.videoId ?? '',
      mode,
      difficulty,
      performers: singers.map((s, i) => ({
        name: s.name,
        mic: s.mic,
        team: mode === 'passa' ? (s.team ?? 0) : undefined,
        tone: multi ? toneOf(i) : undefined,
        shape: s.shape,
        weight: plan.lines[i]!.length,
        difficulty: s.difficulty ?? difficulty,
        ...stats(scorers[i]!, plan.lines[i]!),
        // Nota final com o combo (bônus de linha multiplicado, teto = execução perfeita).
        score: scoreOf(i),
        maxCombo: combos[i]!.maxCombo,
      })),
    };
    navigate('/resultado', { state, replace: true });
  }, [
    mic,
    initialOffset,
    songId,
    song,
    scorers,
    navigate,
    sungNow,
    mode,
    difficulty,
    singers,
    multi,
    toneOf,
    plan,
    scoreOf,
    combos,
  ]);

  // Revezamento no mesmo mic: aviso de quem canta agora e contagem antes de passar o mic.
  const rotating = useMemo(() => new Set(plan.turns.map((t) => t.singers.join())).size > 1, [plan]);
  const names = useCallback(
    (who: number[]) => who.map((s) => singers[s]!.name).join(' e '),
    [singers],
  );

  // Loop principal: relógio da trilha sem voz → medidores, julgamentos, estilhaços, aviso.
  useEffect(() => {
    let raf = 0;
    let lastSync = 0;
    const loop = () => {
      // Agenda antes de tudo: um erro num frame não pode congelar medidor e placar.
      raf = requestAnimationFrame(loop);
      const audio = audioRef.current;
      if (audio) {
        const now = clock.tick(mediaSource(audio), playingRef.current) - offsetRef.current;
        timeRef.current = now;
        const heard = now - (latRef.current[0] ?? LATENCY_FALLBACK);

        // Vídeo (mudo) segue a trilha; corrige se escorregar mais de 250 ms.
        const player = playerRef.current;
        const perf = performance.now();
        if (player && playingRef.current && perf - lastSync > 1000) {
          lastSync = perf;
          video(player, (p) => {
            const v = Number(p.getCurrentTime());
            if (Math.abs(v - audio.currentTime) > 0.25) p.seekTo(audio.currentTime, true);
          });
        }

        let judgedSomething = false;
        lanes.forEach((lane, k) => {
          const st = laneState.current[k]!;
          const lines = lane.song.lines;
          const laneHeard = now - (latRef.current[k] ?? LATENCY_FALLBACK);
          const doneUpTo = lines.findLastIndex((l) => l.endMs + 150 < laneHeard);
          for (let l = st.judged + 1; l <= doneUpTo; l++) {
            const line = lines[l]!;
            const scored = line.notes.filter((n) => n.type !== 'freestyle');
            const at = lane.where.get(line);
            if (!scored.length || !at) continue;
            const perfection = scorers[at.s]!.linePerfection(at.idx);
            const [, text, tone, rank] = JUDGEMENT.find(([min]) => perfection >= min)!;
            const midi = scored.reduce((sum, n) => sum + n.midi, 0) / scored.length;
            st.stamps.push({
              t: line.endMs,
              midi,
              text,
              tone,
              rank,
              rings: calm ? [] : makeRings(rank),
              born: now,
            });
            judgedSomething = true;
          }
          if (doneUpTo > st.judged) st.judged = doneUpTo;
          if (st.stamps.length > 8) st.stamps.shift();

          lane.goldens.forEach(({ n, s }, i) => {
            if (st.sparked.has(i) || n.endMs > laneHeard) return;
            st.sparked.add(i);
            if (calm || scorers[s]!.creditOf(n) < 0.6) return;
            for (let j = 0; j < 22; j++) {
              st.sparks.push({
                t: n.endMs,
                midi: n.midi,
                angle: -Math.PI / 2 + (Math.random() - 0.5) * 2.4,
                speed: 90 + Math.random() * 160,
                born: now,
              });
            }
          });
          // Dourada sendo cantada afinada: faíscas contínuas na agulha (2 a cada 50 ms).
          const tip = st.trail.at(-1);
          if (
            !calm &&
            tip?.golden &&
            tip.credit !== null &&
            tip.credit >= 0.75 &&
            tip.target !== null &&
            now - st.lastGoldSpark > 50
          ) {
            st.lastGoldSpark = now;
            for (let j = 0; j < 2; j++) {
              st.sparks.push({
                t: laneHeard,
                midi: tip.target,
                angle: -Math.PI / 2 + (Math.random() - 0.5) * 1.6,
                speed: 60 + Math.random() * 120,
                born: now,
              });
            }
          }
          // Pool fixo: nunca mais de 256 partículas nem 32 flashes vivos.
          if (st.sparks.length > 256) st.sparks.splice(0, st.sparks.length - 256);
          if (st.flashes.length > 32) st.flashes.splice(0, st.flashes.length - 32);

          const canvas = canvases.current[k];
          if (!canvas) return;
          const dpr = window.devicePixelRatio || 1;
          const w = canvas.clientWidth;
          const h = canvas.clientHeight;
          if (canvas.width !== Math.round(w * dpr)) canvas.width = Math.round(w * dpr);
          if (canvas.height !== Math.round(h * dpr)) canvas.height = Math.round(h * dpr);
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          drawHighway(ctx, w, h, {
            now,
            latencyMs: latRef.current[k] ?? LATENCY_FALLBACK,
            song: lane.song,
            range: lane.range,
            trail: st.trail,
            difficulty: singers[lane.who[0]!]?.difficulty ?? difficulty,
            sparks: st.sparks,
            stamps: st.stamps,
            flashes: st.flashes,
            owner: lane.owner,
            label: lane.label,
          });
        });
        // Combo: cada nota avaliada quando termina (ouvida pelo mic de quem canta).
        let hudChanged = false;
        const nextHuds = huds.slice();
        noteQueue.forEach((queue, i) => {
          const k = usedMics.indexOf(singers[i]!.mic);
          const heardI = now - (latRef.current[k] ?? LATENCY_FALLBACK);
          const combo = combos[i]!;
          while (cursor.current[i]! < queue.length) {
            const q = queue[cursor.current[i]!]!;
            if (q.note.endMs + 60 > heardI) break;
            cursor.current[i]!++;
            if (q.first) combo.lineStart();
            const ratio = scorers[i]!.tunedRatio(q.note) ?? 0;
            const ev = combo.note(ratio);
            if (ev.kind === 'hit') {
              laneState.current[k]?.flashes.push({
                start: q.note.startMs,
                end: q.note.endMs,
                midi: q.note.midi,
                born: now,
                golden: isGolden(q.note.type),
              });
            }
            if (q.last) {
              const golds = plan.lines[i]![q.line]!.notes.filter((n) => isGolden(n.type));
              const gold = golds.length
                ? golds.reduce((sum, n) => sum + scorers[i]!.creditOf(n), 0) / golds.length
                : null;
              combo.lineEnd(q.line, gold);
            }
            if (ev.kind !== 'hold' || q.last) {
              nextHuds[i] = {
                combo: combo.combo,
                mult: combo.mult,
                spotMeter: combo.spotMeter,
                spotOn: combo.spotLeft > 0,
                event: { ...ev, key: ++hudKey.current },
              };
              hudChanged = true;
            }
          }
        });
        if (hudChanged) setHuds(nextHuds);
        if (judgedSomething || hudChanged) setScores(scorers.map((_, i) => scoreOf(i)));

        // Holofote: faixas laterais piscam a cada 2 batidas (no máx. 3/s, alpha ≤ 0.2).
        const spot = spotRef.current;
        if (spot) {
          const on = playingRef.current && combos.some((c) => c.spotLeft > 0);
          const every = Math.max(334, 2 * (song.pulse?.beatMs ?? 1000));
          const phase = (((now - (song.pulse?.gapMs ?? 0)) % every) + every) % every;
          spot.style.opacity = on ? String(calm ? 0.1 : 0.2 * (1 - phase / every)) : '0';
        }

        if (rotating && playingRef.current) {
          const i = plan.turns.findIndex((t) => t.endMs > heard);
          const cur = plan.turns[i];
          const prev = plan.turns[i - 1];
          let text = '';
          if (cur) {
            const comingIn = cur.startMs - heard;
            if (comingIn > 0 && prev && prev.singers.join() !== cur.singers.join()) {
              text =
                comingIn < 3000
                  ? `Passa pra ${names(cur.singers)} em ${Math.ceil(comingIn / 1000)}`
                  : '';
            } else if (comingIn <= 0) {
              text = `Vez de ${names(cur.singers)}`;
            }
          }
          if (text !== bannerRef.current) {
            bannerRef.current = text;
            setBanner(text);
          }
        }

        if (playingRef.current && now > song.durationMs + 2500) finish();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [
    clock,
    song,
    lanes,
    scorers,
    difficulty,
    finish,
    rotating,
    plan,
    names,
    huds,
    noteQueue,
    combos,
    scoreOf,
    usedMics,
    singers,
    calm,
  ]);

  // Placar também no meio da linha.
  useEffect(() => {
    if (phase !== 'playing') return;
    const iv = setInterval(() => setScores(scorers.map((_, i) => scoreOf(i))), 400);
    return () => clearInterval(iv);
  }, [phase, scorers, scoreOf]);

  // Sons de jogo calados durante a música (a caixa vaza no mic e viraria "voz").
  useEffect(() => {
    setSinging(phase === 'playing' || phase === 'paused');
  }, [phase]);
  useEffect(() => () => setSinging(false), []);

  // Contagem 3-2-1 com som (antes da música: o mic ainda não pontua) e então toca.
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const cancelCountdown = useCallback(() => {
    for (const t of timers.current) clearTimeout(t);
    timers.current = [];
    setCount(null);
  }, []);
  const countdown = useCallback(() => {
    cancelCountdown();
    setPhase('countdown');
    [3, 2, 1, 0].forEach((n, k) => {
      timers.current.push(
        setTimeout(() => {
          setCount(n);
          sfx.count(n === 0);
          if (n === 0) {
            void audioRef.current?.play().then(
              () => setCount(null),
              () => {
                // Autoplay barrado: o botão "Tocar" do painel resolve com um clique.
                setCount(null);
                setPhase('ready');
                started.current = false;
              },
            );
          }
        }, k * 700),
      );
    });
  }, [cancelCountdown]);
  useEffect(() => cancelCountdown, [cancelCountdown]);

  // Mic pronto (ruído medido) → mede o atraso dos mics nunca medidos → contagem → toca.
  const started = useRef(false);
  useEffect(() => {
    if (mic.status !== 'on' || phase !== 'ready' || started.current) return;
    started.current = true;
    void (async () => {
      const unmeasured = deviceIds.some((d) => latencyByDevice[latencyKey(d)] === undefined);
      if (unmeasured) {
        setPhase('measuring');
        try {
          const got = await measureLatency(
            (s) => {
              sink.current = s;
            },
            deviceIds.length,
            setClicksPlayed,
          );
          const patch = { ...useSession.getState().latencyByDevice };
          const deaf: string[] = [];
          got.forEach((ms, k) => {
            if (ms === null) deaf.push(mics[usedMics[k]!]?.name ?? `Mic ${k + 1}`);
            else patch[latencyKey(deviceIds[k]!)] = ms;
          });
          set({ latencyByDevice: patch });
          if (deaf.length) {
            setCalError(
              `${deaf.join(', ')} não ouviu os bipes: usando ${LATENCY_FALLBACK} ms. Aumente o volume e meça de novo em Ajustes.`,
            );
          }
        } catch {
          setCalError(`Não deu para medir o atraso: usando ${LATENCY_FALLBACK} ms.`);
        }
        setPhase('ready');
      }
      countdown();
    })();
  }, [mic.status, phase, deviceIds, latencyByDevice, set, mics, usedMics, countdown]);

  const togglePause = useCallback(() => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }, []);

  // ←/→ ajustam sincronia da letra, espaço pausa, Esc sai.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        offsetRef.current += e.key === 'ArrowRight' ? 20 : -20;
        const o = offsetRef.current;
        setToast(
          o === 0
            ? 'Letra no tempo original'
            : `Letra ${o > 0 ? 'atrasada' : 'adiantada'} ${Math.abs(o)} ms`,
        );
      } else if (e.key === ' ' && (phase === 'playing' || phase === 'paused')) {
        e.preventDefault();
        togglePause();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (phase === 'countdown') {
          // Esc na contagem: volta ao painel, nada começou.
          cancelCountdown();
          setPhase('ready');
          started.current = false;
        } else if (leaving) {
          setLeaving(false);
        } else if (phase === 'playing' || phase === 'paused') {
          audioRef.current?.pause();
          setLeaving(true);
        } else {
          navigate('/');
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, togglePause, navigate, leaving, cancelCountdown]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 1600);
    return () => clearTimeout(t);
  }, [toast]);

  const opts = useMemo(
    () => ({
      width: '100%',
      height: '100%',
      playerVars: {
        start: Math.floor(song.startSec),
        controls: 0,
        disablekb: 1,
        rel: 0,
        playsinline: 1,
        iv_load_policy: 3,
        cc_load_policy: 0,
        // O som vem da trilha sem voz; o vídeo é só imagem.
        mute: 1,
      } as const,
    }),
    [song.startSec],
  );

  const laneVh = meterVh / lanes.length;
  const live = phase === 'playing' || phase === 'paused';
  const duet = mode === 'dueto' && !!song.duet && singers.length > 1;
  const lineOwner = useMemo(() => {
    const m = new Map<Line, number>();
    plan.lines.forEach((ls, s) => {
      for (const l of ls) if (!m.has(l)) m.set(l, s);
    });
    return m;
  }, [plan]);
  const lyricTone = useCallback(
    (l: Line) => {
      const s = lineOwner.get(l);
      return rotating && s !== undefined ? toneOf(s) : undefined;
    },
    [lineOwner, rotating, toneOf],
  );
  const board =
    mode === 'passa'
      ? ([0, 1] as const)
          .filter((t) => singers.some((s) => (s.team ?? 0) === t))
          .map((t) => ({
            key: `t${t}`,
            name: `Time ${t + 1}`,
            tone: SINGER_TONES[t]!,
            score: teamScore(t, scores),
          }))
      : singers.map((s, i) => ({
          key: `s${i}`,
          name: s.name,
          tone: toneOf(i),
          score: scores[i] ?? 0,
        }));

  return (
    <div className="relative h-full overflow-hidden bg-bg">
      {/* biome-ignore lint/a11y/useMediaCaption: trilha instrumental, sem fala; a letra está na tela. */}
      <audio
        ref={audioRef}
        src={`/api/songs/${songId}/instrumental`}
        preload="auto"
        onLoadedMetadata={(e) => {
          e.currentTarget.currentTime = song.startSec;
        }}
        onCanPlay={() => {
          setAudioReady(true);
          setAudioError(false);
        }}
        onError={() => setAudioError(true)}
        onWaiting={() => setBuffering(true)}
        onStalled={() => setBuffering(true)}
        onPlaying={() => {
          setBuffering(false);
          playingRef.current = true;
          setPhase('playing');
          // Começou a tocar: a vez foi usada (mesmo se sair no meio com Esc).
          sungNow();
          video(playerRef.current, (p) => {
            p.seekTo(audioRef.current?.currentTime ?? song.startSec, true);
            p.playVideo();
          });
        }}
        onPause={() => {
          playingRef.current = false;
          if (!finished.current) setPhase('paused');
          video(playerRef.current, (p) => p.pauseVideo());
        }}
        onEnded={finish}
      />

      {/* Vídeo em "cover" ampliado: some com tarjas e corta legendas/logo na borda. */}
      {/* Palco "acende" quando a música começa; antes disso fica apagado (sem UI do YouTube). */}
      <div
        className={`pointer-events-none absolute inset-0 transition-opacity duration-700 ease-out ${live ? 'opacity-60' : 'opacity-0'}`}
        aria-hidden
      >
        <YouTube
          videoId={song.videoId ?? ''}
          opts={opts}
          className="absolute left-1/2 top-1/2 h-[max(125vh,70.3vw)] w-[max(125vw,222.2vh)] -translate-x-1/2 -translate-y-1/2 [&>iframe]:h-full [&>iframe]:w-full"
          onReady={(e: YouTubeEvent) => {
            playerRef.current = e.target;
            video(e.target, (p) => p.mute());
            hideCaptions(e.target);
            // Vídeo é só imagem: se carregou depois da música começar, entra já sincronizado.
            const a = audioRef.current;
            if (a && playingRef.current) {
              video(e.target, (p) => {
                p.seekTo(a.currentTime, true);
                p.playVideo();
              });
            }
          }}
          // Vídeo bloqueado ou removido: a música segue só com a letra, e diz isso.
          onError={() => setToast('Vídeo indisponível: segue só com a letra.')}
          onStateChange={(e: YouTubeEvent<number>) => {
            // O módulo de legenda só carrega quando o vídeo toca: desligar de novo aqui.
            if (e.data === 1) hideCaptions(e.target);
          }}
        />
      </div>

      {/* Monitor de retorno: faixa sólida no topo. */}
      <section className="relative z-10 bg-bg/90">
        <header className="flex items-center gap-2 border-b border-line px-4 py-2">
          <Button
            variant="ghost"
            size="icon"
            title="Voltar (Esc)"
            aria-label="Voltar para músicas"
            onClick={() => {
              if (phase === 'playing' || phase === 'paused') {
                audioRef.current?.pause();
                setLeaving(true);
              } else navigate('/');
            }}
          >
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-xl font-extrabold leading-tight [font-stretch:85%]">
              {song.title}
            </h1>
            <p className="truncate text-[13px] text-muted">
              {song.artist}
              {!multi &&
                `, ${DIFFICULTY_LABEL[singers[0]?.difficulty ?? difficulty].toLowerCase()}`}
              {multi && `, ${MODE_LABEL[mode].toLowerCase()}`}
              {next && ` · depois: ${singerNames(next)}, ${next.title}`}
            </p>
          </div>
          {live && (
            <Button
              variant="ghost"
              size="icon"
              title={phase === 'playing' ? 'Pausar (espaço)' : 'Continuar (espaço)'}
              aria-label={phase === 'playing' ? 'Pausar' : 'Continuar'}
              onClick={togglePause}
            >
              {phase === 'playing' ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            </Button>
          )}
          {multi ? (
            <dl className="flex gap-5 pl-3">
              {board.map((b) => (
                <div key={b.key} className="flex flex-col items-end">
                  <dt
                    className={cn(
                      'max-w-[8rem] truncate text-[13px] font-semibold',
                      TEXT_TONE[b.tone],
                    )}
                  >
                    {b.name}
                  </dt>
                  <dd className="text-[1.75rem] font-extralight leading-none">
                    <span className="sr-only">{b.score}</span>
                    <span aria-hidden>
                      <Odometer value={b.score} />
                    </span>
                  </dd>
                </div>
              ))}
            </dl>
          ) : (
            <output
              className="pl-3 text-[2.75rem] font-extralight text-fg"
              aria-label={`Pontuação ${scores[0] ?? 0}`}
            >
              <Odometer value={scores[0] ?? 0} digits={5} />
            </output>
          )}
        </header>
        {lanes.map((lane, k) => (
          <canvas
            key={lane.mic}
            ref={(el) => {
              canvases.current[k] = el;
            }}
            className={cn('block w-full', k > 0 && 'border-t border-line')}
            style={{ height: `${laneVh}vh`, minHeight: lanes.length > 1 ? 80 : 120 }}
            aria-label={
              lane.label ? `Medidor de afinação, ${lane.label.text}` : 'Medidor de afinação'
            }
          />
        ))}
        <MeterResizer />
      </section>

      {banner && live && (
        <p
          role="status"
          className="absolute left-1/2 z-20 -translate-x-1/2 bg-raise px-5 py-2 text-[1.75rem] font-extrabold [font-stretch:85%]"
          style={{ top: `calc(${meterVh}vh + 5.5rem)` }}
        >
          {banner}
        </p>
      )}

      {live && buffering && (
        <p
          role="status"
          className="absolute left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-ctl bg-raise px-4 py-2 text-[15px]"
          style={{ top: `calc(${meterVh}vh + 5rem)` }}
        >
          <Spinner />
          Carregando a trilha…
        </p>
      )}

      {live && (
        <div className="absolute inset-x-0 bottom-8 z-10 flex flex-col gap-2">
          {duet ? (
            <>
              <LyricsBar lines={song.lines} timeRef={timeRef} toneOf={() => toneOf(0)} compact />
              <LyricsBar lines={song.duet!} timeRef={timeRef} toneOf={() => toneOf(1)} compact />
            </>
          ) : (
            <LyricsBar lines={song.lines} timeRef={timeRef} toneOf={lyricTone} />
          )}
        </div>
      )}

      {/* Holofote: faixas laterais piscando no ritmo (opacidade escrita pelo loop, ≤ 0.2). */}
      <div ref={spotRef} aria-hidden className="pointer-events-none absolute inset-0 z-0 opacity-0">
        <span className="absolute inset-y-0 left-0 w-[4vw] bg-gel" />
        <span className="absolute inset-y-0 right-0 w-[4vw] bg-gel" />
      </div>

      {live && (
        <div
          className="absolute left-[5vw] z-10 flex flex-col gap-3"
          style={{ top: `calc(${meterVh}vh + 6rem)` }}
        >
          {singers.map((s, i) => (
            <ComboHud
              // biome-ignore lint/suspicious/noArrayIndexKey: ordem fixa dos cantores.
              key={i}
              hud={huds[i] ?? emptyHud()}
              size={multi ? 'sm' : 'lg'}
              name={multi ? s.name : undefined}
              tone={multi ? toneOf(i) : undefined}
              shape={multi ? s.shape : undefined}
            />
          ))}
        </div>
      )}

      {phase === 'countdown' && <div aria-hidden className="absolute inset-0 z-30 bg-bg/80" />}
      <AnimatePresence>
        {count !== null && (
          <motion.p
            key={count}
            role="status"
            aria-live="assertive"
            className="pointer-events-none absolute inset-0 z-40 grid place-items-center text-[clamp(6rem,30vw,16rem)] font-extrabold leading-none text-spot [font-stretch:78%]"
            initial={{ scale: 1.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1, transition: { duration: 0.3, ease: EASE.outQuint } }}
            exit={{ scale: 0.9, opacity: 0, transition: { duration: 0.2 } }}
          >
            {count === 0 ? 'Já' : count}
          </motion.p>
        )}
      </AnimatePresence>

      {leaving && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sair-titulo"
          className="absolute inset-0 z-50 grid place-items-center bg-bg/85 p-6"
        >
          <div className="flex max-w-md flex-col gap-4 bg-surface p-6">
            <h2 id="sair-titulo" className="text-hero font-extrabold [font-stretch:80%]">
              Sair da música?
            </h2>
            <p className="text-[15px] text-muted">A música para aqui e a nota não conta.</p>
            <div className="flex flex-wrap gap-3">
              <Button
                size="lg"
                autoFocus
                onClick={() => {
                  setLeaving(false);
                  void audioRef.current?.play();
                }}
              >
                Continuar cantando
              </Button>
              <Button size="lg" variant="outline" onClick={() => navigate('/')}>
                Sair sem nota
              </Button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <p
          role="status"
          className="absolute right-4 z-20 rounded-ctl bg-raise px-3 py-2 text-[13px]"
          style={{ top: `calc(${meterVh}vh + 5rem)` }}
        >
          {toast}
        </p>
      )}

      {(phase === 'ready' || phase === 'measuring') && (
        <div className="absolute inset-0 z-30 flex items-end bg-bg/80 p-8 md:p-14">
          <div className="flex max-w-2xl flex-col gap-6">
            <div>
              <p className="text-lg text-muted">{song.artist}</p>
              <h2 className="text-[3.5rem] font-extrabold leading-[0.95] [font-stretch:78%] md:text-display">
                {song.title}
              </h2>
            </div>
            {multi && (
              <ul className="flex flex-wrap gap-x-6 gap-y-1 text-lg">
                {singers.map((s, i) => (
                  <motion.li
                    // biome-ignore lint/suspicious/noArrayIndexKey: ordem fixa dos cantores.
                    key={i}
                    className="flex items-center gap-2"
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ ...SPRING.pop, delay: i * 0.06 }}
                  >
                    {s.shape && (
                      <Shape id={s.shape} className={cn('h-5 w-5', TEXT_TONE[toneOf(i)])} />
                    )}
                    <span className={cn('font-extrabold', TEXT_TONE[toneOf(i)])}>{s.name}</span>
                    <span className="text-muted">
                      {DIFFICULTY_LABEL[s.difficulty ?? difficulty].toLowerCase()},{' '}
                      {mics[s.mic]?.name ?? `Mic ${s.mic + 1}`}
                      {mode === 'passa' && `, time ${(s.team ?? 0) + 1}`}
                    </span>
                  </motion.li>
                ))}
              </ul>
            )}
            <ol className="flex flex-col gap-1 text-[15px] text-muted">
              <li>1. Mic perto da boca, caixa de som virada para longe dele.</li>
              <li>2. Ao clicar, um segundo de silêncio: medimos o barulho da sala.</li>
              <li>
                3. Na primeira vez de cada mic tocam 8 bipes pela caixa: é a medição do atraso.
              </li>
              <li>4. Setas ajustam a letra, espaço pausa, Esc volta.</li>
            </ol>
            {audioError ? (
              <p role="alert" className="border-l-2 border-miss pl-3 text-[15px] text-fg">
                Não deu para carregar a trilha sem voz.{' '}
                <button
                  type="button"
                  className="font-semibold underline underline-offset-4"
                  onClick={() => {
                    setAudioError(false);
                    audioRef.current?.load();
                  }}
                >
                  Tentar de novo
                </button>
              </p>
            ) : (
              <div
                role="status"
                aria-busy={!audioReady || phase === 'measuring' || mic.status !== 'on'}
                className="flex min-h-5 flex-col gap-2 text-[15px] text-muted"
              >
                {phase === 'measuring' ? (
                  <>
                    <span>
                      Medindo o atraso: bipe {Math.min(clicksPlayed, CLICKS_MS.length)} de{' '}
                      {CLICKS_MS.length}…
                    </span>
                    <Bar p={Math.min(clicksPlayed, CLICKS_MS.length) / CLICKS_MS.length} />
                  </>
                ) : mic.status === 'starting' ? (
                  'Aguardando a permissão do microfone…'
                ) : mic.status === 'calibrating' ? (
                  'Silêncio por um segundo: medindo o barulho da sala…'
                ) : !audioReady ? (
                  'Carregando a trilha sem voz…'
                ) : null}
              </div>
            )}
            {mic.error && (
              <p role="alert" className="border-l-2 border-miss pl-3 text-[15px] text-fg">
                {mic.error}
              </p>
            )}
            {calError && (
              <p role="alert" className="border-l-2 border-spot pl-3 text-[15px] text-fg">
                {calError}
              </p>
            )}
            <div>
              <Button
                size="lg"
                pending={
                  !audioReady ||
                  phase === 'measuring' ||
                  mic.status === 'starting' ||
                  mic.status === 'calibrating'
                }
                onClick={() =>
                  // Se o navegador barrar o autoplay após a calibração, o clique toca.
                  mic.status === 'on' ? countdown() : mic.start(deviceIds)
                }
              >
                {phase === 'measuring'
                  ? 'Medindo atraso…'
                  : mic.status === 'calibrating'
                    ? 'Silêncio…'
                    : mic.status === 'on'
                      ? 'Tocar'
                      : audioReady
                        ? 'Começar'
                        : 'Carregando'}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
