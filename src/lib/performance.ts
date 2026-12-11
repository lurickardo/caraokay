import type { Difficulty, Scorer } from './scoring';
import type { Line, Song } from './ultrastar';

// Quem canta o quê. Regra geral: cantores no mesmo mic se revezam por trecho (um mic só
// ouve uma voz de cada vez); mics diferentes cantam em paralelo.

export type Mode = 'solo' | 'duelo' | 'dueto' | 'passa';

export const MODE_LABEL: Record<Mode, string> = {
  solo: 'Solo',
  duelo: 'Duelo',
  dueto: 'Dueto',
  passa: 'Passa o mic',
};

export interface Singer {
  name: string;
  /** Índice do mic na lista de Ajustes (0 = primeiro). */
  mic: number;
  /** Só no passa o mic: 0 ou 1. */
  team?: 0 | 1;
  /** Dificuldade da pessoa (vovó no Fácil, neto no Difícil); sem ela vale a da rodada. */
  difficulty?: Difficulty;
  /** Forma que identifica a pessoa junto com o nome (nunca só cor). */
  shape?: ShapeId;
}

export const SHAPES = [
  'circle',
  'triangle',
  'square',
  'diamond',
  'star',
  'hexagon',
  'plus',
  'pentagon',
] as const;
export type ShapeId = (typeof SHAPES)[number];

/** Quantas pessoas cada modo aceita. */
export const LIMITS: Record<Mode, [min: number, max: number]> = {
  solo: [1, 1],
  duelo: [2, 4],
  dueto: [2, 2],
  passa: [2, 8],
};

/** Texto dos cards de modo: quem joga e o que acontece, numa linha (pesquisa: Let's Sing, SingStar). */
export const MODE_INFO: Record<Mode, { people: string; line: string }> = {
  solo: { people: '1 pessoa', line: 'Cante sozinho e tente bater o seu recorde.' },
  duelo: {
    people: '2 a 4 pessoas',
    line: 'Todos cantam a mesma música. Ganha quem fizer mais pontos.',
  },
  dueto: { people: '2 pessoas', line: 'Cada um canta a sua parte. A nota é da dupla.' },
  passa: {
    people: '2 a 8 pessoas, 2 times',
    line: 'O microfone troca de mão no meio da música. Vence o time com mais pontos.',
  },
};

/** O que falta para a rodada começar (null = pronta). Frase pronta para o botão. */
export function roundProblem(mode: Mode, singers: Singer[]): string | null {
  const [min, max] = LIMITS[mode];
  if (singers.length < min) {
    const n = min - singers.length;
    return `Escolha mais ${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
  }
  if (singers.length > max) return `${MODE_LABEL[mode]} é para até ${max}`;
  if (mode === 'passa') {
    const a = singers.filter((s) => (s.team ?? 0) === 0).length;
    if (!a || a === singers.length) return 'Cada time precisa de pelo menos uma pessoa';
  }
  return null;
}

/** Sorteio de times equilibrado: embaralha e alterna (diferença máxima de 1 pessoa). */
export function shuffleTeams<T extends Singer>(singers: T[], random = Math.random): T[] {
  const order = singers.map((_, i) => ({ i, r: random() })).sort((a, b) => a.r - b.r);
  const team = new Map(order.map((o, k) => [o.i, (k % 2) as 0 | 1]));
  return singers.map((singer, i) => ({ ...singer, team: team.get(i)! }));
}

/** Trecho da música e quem canta nele (para o aviso "passa pra Bia"). */
export interface Turn {
  startMs: number;
  endMs: number;
  singers: number[];
}

export interface Plan {
  /** Linhas de cada cantor, na ordem de `singers`. */
  lines: Line[][];
  turns: Turn[];
}

/** Junta linhas em trechos de pelo menos `minMs`, sempre cortando entre linhas. */
export function chunk(lines: Line[], minMs = 15_000): Line[][] {
  const out: Line[][] = [];
  let cur: Line[] = [];
  for (const l of lines) {
    cur.push(l);
    if (l.endMs - cur[0]!.startMs >= minMs) {
      out.push(cur);
      cur = [];
    }
  }
  // Sobra curta no fim fica com o último trecho.
  if (cur.length) out.length ? out.at(-1)!.push(...cur) : out.push(cur);
  return out;
}

const span = (ls: Line[]) => ({ startMs: ls[0]!.startMs, endMs: ls.at(-1)!.endMs });

export function assign(song: Song, mode: Mode, singers: Singer[]): Plan {
  const n = singers.length;
  const lines: Line[][] = singers.map(() => []);
  const turns: Turn[] = [];
  const give = (part: Line[], who: number[]) => {
    for (const w of who) lines[w]!.push(...part);
    turns.push({ ...span(part), singers: who });
  };

  if (mode === 'solo' || n === 1) {
    lines[0] = [...song.lines];
    if (song.lines.length) turns.push({ ...span(song.lines), singers: [0] });
    return { lines, turns };
  }

  if (mode === 'dueto' && song.duet) {
    // Dueto de verdade: P1 e P2 (linhas podem se sobrepor nas partes cantadas juntas).
    lines[0] = [...song.lines];
    lines[1] = [...song.duet];
    const tagged = [
      ...song.lines.map((l) => ({ l, w: 0 })),
      ...song.duet.map((l) => ({ l, w: 1 })),
    ].sort((a, b) => a.l.startMs - b.l.startMs);
    for (const { l, w } of tagged) {
      const last = turns.at(-1);
      if (last && last.singers[0] === w) last.endMs = Math.max(last.endMs, l.endMs);
      else turns.push({ startMs: l.startMs, endMs: l.endMs, singers: [w] });
    }
    return { lines, turns };
  }

  // Trechos de ~15 s; música curta encolhe o trecho para cada um ter pelo menos 2 vezes.
  const total = song.lines.length ? song.lines.at(-1)!.endMs - song.lines[0]!.startMs : 0;
  const parts = chunk(song.lines, Math.min(15_000, total / (2 * n)));
  if (mode === 'duelo') {
    // Cada mic canta a música toda; quem divide mic reveza por trecho.
    const byMic = new Map<number, number[]>();
    singers.forEach((s, i) => {
      byMic.set(s.mic, [...(byMic.get(s.mic) ?? []), i]);
    });
    parts.forEach((part, k) => {
      give(
        part,
        [...byMic.values()].map((g) => g[k % g.length]!),
      );
    });
  } else if (mode === 'passa') {
    const teams = [0, 1].map((t) => singers.flatMap((s, i) => ((s.team ?? 0) === t ? [i] : [])));
    const playing = teams.filter((t) => t.length);
    parts.forEach((part, k) => {
      const team = playing[k % playing.length]!;
      give(part, [team[Math.floor(k / playing.length) % team.length]!]);
    });
  } else {
    // Dueto sem P2 no arquivo: trechos alternados.
    parts.forEach((part, k) => {
      give(part, [k % n]);
    });
  }
  return { lines, turns };
}

/** Números da apresentação de um cantor (resultado + prêmios). */
export function stats(scorer: Scorer, lines: Line[]) {
  const perf = scorer.linePerfections();
  let streak = 0;
  let run = 0;
  for (const p of perf) {
    run = p >= 0.9 ? run + 1 : 0;
    streak = Math.max(streak, run);
  }
  const goldens = lines
    .flatMap((l) => l.notes)
    .filter(
      (n) => (n.type === 'golden' || n.type === 'goldenRap') && scorer.creditOf(n) >= 0.6,
    ).length;
  return {
    score: scorer.score(),
    lines: perf,
    accuracy: perf.length ? perf.reduce((a, b) => a + b, 0) / perf.length : 0,
    goldens,
    streak,
  };
}
