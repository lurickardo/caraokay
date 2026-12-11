import type { Note, NoteType, Song } from './ultrastar';

// Pontuação no molde USDX (10000 = 9000 notas + 1000 bônus de linha) com crédito contínuo
// estilo Performous: erro ≤ full → 1, erro ≥ zero → 0, linear no meio. Pitch comparado
// dentro da oitava (homem cantando uma oitava abaixo de música feminina pontua igual).

export type Difficulty = 'easy' | 'medium' | 'hard';

/** Tolerância em semitons: [crédito total até, crédito zero a partir de]. */
export const TOLERANCE: Record<Difficulty, [number, number]> = {
  easy: [1, 2],
  medium: [0.5, 1.5],
  hard: [0.25, 1],
};

const WEIGHT: Record<NoteType, number> = {
  normal: 1,
  golden: 2,
  rap: 1,
  goldenRap: 2,
  freestyle: 0,
};

const NOTES_MAX = 9000;
const LINE_BONUS_MAX = 1000;

/** Distância em semitons ignorando oitava, em [-6, 6). */
export function octaveFold(sung: number, target: number): number {
  return ((((sung - target + 6) % 12) + 12) % 12) - 6;
}

export function frameCredit(note: Note, midi: number | null, voiced: boolean, diff: Difficulty) {
  if (note.type === 'rap' || note.type === 'goldenRap') return voiced ? 1 : 0;
  if (midi === null) return 0;
  const [full, zero] = TOLERANCE[diff];
  const err = Math.abs(octaveFold(midi, note.midi));
  return Math.min(1, Math.max(0, (zero - err) / (zero - full)));
}

export interface Tier {
  min: number;
  title: string;
  subtitle: string;
  key: 'flop' | 'shower' | 'promise' | 'star' | 'legend';
}

export const TIERS: Tier[] = [
  { min: 9000, key: 'legend', title: 'Lenda do Réveillon', subtitle: 'Fogos estouraram por você.' },
  { min: 7500, key: 'star', title: 'Estrela da festa', subtitle: 'A sala inteira cantou junto.' },
  { min: 6000, key: 'promise', title: 'Promessa', subtitle: 'Mais uma rodada e vira estrela.' },
  { min: 4000, key: 'shower', title: 'Cantor de chuveiro', subtitle: 'O box aprovaria.' },
  { min: 0, key: 'flop', title: 'Desafinou geral', subtitle: 'Mas a coragem vale ponto extra.' },
];

export const tierFor = (score: number): Tier => TIERS.find((t) => score >= t.min) ?? TIERS.at(-1)!;

interface NoteAcc {
  note: Note;
  line: number;
  sum: number;
  count: number;
  /** Frames avaliados para combo (depois do ataque) e quantos estavam afinados. */
  judged: number;
  tuned: number;
}

/** Ataque da voz + latência do detector: os primeiros ms da nota não contam para combo. */
const ATTACK_MS = 90;
/** Frame "afinado" para combo: mesmo corte da barra verde do medidor. */
const TUNED = 0.75;

/**
 * Pontua frames de pitch em tempo real. Frames chegam em ordem de tempo (~90/s),
 * inclusive os sem voz (midi null) — eles contam como erro dentro de uma nota.
 * ponytail: sem busca de melhor lag por frase (±150 ms) nem bônus de vibrato; a latência
 * calibrada + mediana de 5 frames cobrem a festa. Adicionar se notas ficarem injustas.
 */
export class Scorer {
  private readonly accs: NoteAcc[];
  private readonly byNote = new Map<Note, NoteAcc>();
  private readonly lineMax: number[];
  private readonly totalMax: number;

  constructor(
    song: Song,
    private readonly difficulty: Difficulty,
  ) {
    this.accs = song.lines.flatMap((l, line) =>
      l.notes
        .filter((n) => WEIGHT[n.type] > 0)
        .map((note) => ({ note, line, sum: 0, count: 0, judged: 0, tuned: 0 })),
    );
    for (const a of this.accs) this.byNote.set(a.note, a);
    this.lineMax = song.lines.map(() => 0);
    for (const a of this.accs) this.lineMax[a.line]! += weight(a.note);
    this.totalMax = this.lineMax.reduce((s, v) => s + v, 0);
  }

  /** Nota ativa no instante `t` (ms de música), ou null. */
  noteAt(t: number): Note | null {
    return this.accAt(t)?.note ?? null;
  }

  /** Registra um frame; devolve crédito 0..1 (null se fora de nota pontuável). */
  add(t: number, midi: number | null, voiced: boolean): number | null {
    const acc = this.accAt(t);
    if (!acc) return null;
    const c = frameCredit(acc.note, midi, voiced, this.difficulty);
    acc.sum += c;
    acc.count++;
    const n = acc.note;
    if (t - n.startMs >= Math.min(ATTACK_MS, (n.endMs - n.startMs) / 2)) {
      acc.judged++;
      if (c >= TUNED) acc.tuned++;
    }
    return c;
  }

  /** Perfeição 0..1 de uma linha (só faz sentido após ela terminar). */
  linePerfection(line: number): number {
    const max = this.lineMax[line] ?? 0;
    if (!max) return 0;
    // ponytail: O(notas) por chamada; chamado 1x por fim de linha, irrelevante.
    let got = 0;
    for (const a of this.accs) if (a.line === line) got += noteCredit(a) * weight(a.note);
    return got / max;
  }

  /** Crédito médio 0..1 de uma nota até agora (0 para freestyle/não cantada). */
  creditOf(note: Note): number {
    const acc = this.byNote.get(note);
    return acc ? noteCredit(acc) : 0;
  }

  /** Fração 0..1 de frames afinados na nota (combo); null se não é pontuável. */
  tunedRatio(note: Note): number | null {
    const acc = this.byNote.get(note);
    if (!acc) return null;
    return acc.judged ? acc.tuned / acc.judged : 0;
  }

  /** Por linha: [nº de notas pontuáveis, tem dourada] — entrada de `idealMultipliers`. */
  lineShape(): [number, boolean][] {
    return this.lineMax.map((_, l) => {
      const notes = this.accs.filter((a) => a.line === l);
      return [notes.length, notes.some((a) => WEIGHT[a.note.type] === 2)];
    });
  }

  /** Perfeição por linha pontuável (para o gráfico do resultado). */
  linePerfections(): number[] {
    return this.lineMax.flatMap((max, l) => (max ? [this.linePerfection(l)] : []));
  }

  /**
   * Pontuação acumulada até agora (0..10000). Sobe ao longo da música. Com combo, cada linha
   * pesa `mult[l]` no bônus, normalizado pelo multiplicador de uma execução perfeita (`ideal`):
   * cantar tudo certo continua dando exatamente 10000.
   */
  score(mult?: number[], ideal?: number[]): number {
    if (!this.totalMax) return 0;
    const lineGot = this.lineMax.map(() => 0);
    for (const a of this.accs) lineGot[a.line]! += noteCredit(a) * weight(a.note);
    let got = 0;
    let bonus = 0;
    let idealSum = 0;
    for (let l = 0; l < lineGot.length; l++) {
      const max = this.lineMax[l]!;
      if (!max) continue;
      got += lineGot[l]!;
      // Bônus cheio a partir de 90% de perfeição na linha, nada abaixo de 50%.
      const p = Math.min(1, Math.max(0, (lineGot[l]! / max - 0.5) / 0.4));
      bonus += p * (mult?.[l] ?? 1);
      idealSum += ideal?.[l] ?? 1;
    }
    return Math.round((NOTES_MAX * got) / this.totalMax + (LINE_BONUS_MAX * bonus) / idealSum);
  }

  private accAt(t: number): NoteAcc | null {
    let lo = 0;
    let hi = this.accs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const a = this.accs[mid]!;
      if (t < a.note.startMs) hi = mid - 1;
      else if (t >= a.note.endMs) lo = mid + 1;
      else return a;
    }
    return null;
  }
}

const weight = (n: Note) => WEIGHT[n.type] * (n.endMs - n.startMs);
const noteCredit = (a: NoteAcc) => (a.count ? a.sum / a.count : 0);

/**
 * Letra do resultado (estilo osu!, faixas recalibradas para voz: karaokê pontua mais baixo que
 * jogo de clique). SS só com 10000.
 */
export type Grade = 'SS' | 'S' | 'A' | 'B' | 'C' | 'D';
export const GRADES: [Grade, number][] = [
  ['SS', 10000],
  ['S', 9000],
  ['A', 8000],
  ['B', 6500],
  ['C', 5000],
  ['D', 0],
];
export const gradeFor = (score: number): Grade => GRADES.find(([, min]) => score >= min)![0];
