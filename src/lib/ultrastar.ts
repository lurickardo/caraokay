// Parser do formato UltraStar .txt (padrão de USDX, Vocaluxe, Performous, AllKaraoke).
// Spec: https://usdx.eu/format/  — pitch 0 = C4 = MIDI 60; BPM do arquivo conta quartos de beat.

export type NoteType = 'normal' | 'golden' | 'freestyle' | 'rap' | 'goldenRap';

export interface Note {
  type: NoteType;
  startMs: number;
  endMs: number;
  /** Alvo em MIDI (60 = C4). */
  midi: number;
  syllable: string;
}

export interface Line {
  notes: Note[];
  startMs: number;
  endMs: number;
}

export interface Song {
  title: string;
  artist: string;
  videoId: string | null;
  /** Segundo do vídeo onde começar (pula intro: #START / #VIDEOGAP). */
  startSec: number;
  /** Linhas do cantor 1 (P1), ou da música toda quando não é dueto. */
  lines: Line[];
  /** Parte do cantor 2 (P2) em arquivos de dueto; null nos demais (quase todo o catálogo). */
  duet: Line[] | null;
  durationMs: number;
  /** Batida da música em ms e onde ela começa (pulsos do Holofote no ritmo). */
  pulse?: { beatMs: number; gapMs: number };
}

const NOTE_TYPES: Record<string, NoteType> = {
  ':': 'normal',
  '*': 'golden',
  F: 'freestyle',
  R: 'rap',
  G: 'goldenRap',
};

const num = (v: string | undefined) => (v ? Number(v.trim().replace(',', '.')) : Number.NaN);

export function parseHeaders(txt: string): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const raw of txt.split(/\r?\n/)) {
    if (!raw.startsWith('#')) continue;
    const i = raw.indexOf(':');
    if (i > 1) headers[raw.slice(1, i).trim().toUpperCase()] = raw.slice(i + 1).trim();
  }
  return headers;
}

export function videoIdFrom(video: string | undefined): string | null {
  if (!video) return null;
  const m = video.match(/(?:^|[?&,])v=([\w-]{11})/) ?? video.match(/^([\w-]{11})$/);
  return m?.[1] ?? null;
}

/** Id de vídeo de um link do YouTube (watch, youtu.be, shorts, embed) ou null. */
export function youtubeId(text: string): string | null {
  const m = text
    .trim()
    .match(
      /^(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})(?![\w-])/,
    );
  return m?.[1] ?? null;
}

export function parseSong(txt: string): Song {
  const h = parseHeaders(txt);
  const bpm = num(h.BPM);
  if (!(bpm > 0)) throw new Error('UltraStar inválido: #BPM ausente');
  const gap = num(h.GAP) || 0;
  const beatMs = 60000 / (bpm * 4);
  const toMs = (beat: number) => gap + beat * beatMs;

  const lines: Line[] = [];
  const duet: Line[] = [];
  let current: Note[] = [];
  // P1 → cantor 1, P2 → cantor 2, P3 (alguns arquivos) → os dois.
  let player = 1;
  const flush = () => {
    if (current.length) {
      const line = {
        notes: current,
        startMs: current[0]!.startMs,
        endMs: current[current.length - 1]!.endMs,
      };
      if (player !== 2) lines.push(line);
      if (player !== 1) duet.push({ ...line, notes: [...line.notes] });
    }
    current = [];
  };

  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/\r$/, '');
    if (/^P\s*\d/.test(line)) {
      flush();
      player = Number(line.replace(/\D/g, ''));
      continue;
    }
    if (line.startsWith('E')) break;
    if (line.startsWith('-')) {
      flush();
      continue;
    }
    const type = NOTE_TYPES[line[0] ?? ''];
    if (!type) continue;
    const m = line.match(/^.\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s?(.*)$/);
    if (!m) continue;
    const start = Number(m[1]);
    const length = Number(m[2]);
    current.push({
      type,
      startMs: toMs(start),
      endMs: toMs(start + length),
      midi: 60 + Number(m[3]),
      // `~` marca sílaba sustentada no formato; não é para exibir.
      syllable: (m[4] ?? '').replace(/~/g, ''),
    });
  }
  flush();
  normalizeOctave([...lines, ...duet]);
  const byStart = (a: Line, b: Line) => a.startMs - b.startMs;
  lines.sort(byStart);
  duet.sort(byStart);

  const ends = [...lines, ...duet].map((l) => l.endMs);
  return {
    // BPM do arquivo conta quartos de batida; #ALLKARAOKE_REALBPM, quando existe, é a real.
    pulse: { beatMs: 60000 / (num(h.ALLKARAOKE_REALBPM) || bpm / 4), gapMs: gap },
    title: h.TITLE ?? 'Sem título',
    artist: h.ARTIST ?? 'Desconhecido',
    videoId: videoIdFrom(h.VIDEO),
    startSec: Math.max(0, num(h.START) || 0, num(h.VIDEOGAP) || 0),
    lines,
    duet: duet.length ? duet : null,
    durationMs: ends.length ? Math.max(...ends) : 0,
  };
}

/**
 * Muitos arquivos (convertidos de SingStar/USDB) gravam pitch MIDI absoluto em vez de relativo
 * ao Dó4, e a música fica 4–5 oitavas acima. Pontuação ignora oitava, mas o medidor não: desloca
 * tudo em oitavas inteiras até a mediana cair na região da voz (MIDI 54–65, Fá#3–Fá4).
 */
function normalizeOctave(lines: Line[]) {
  const midis = lines
    .flatMap((l) => l.notes)
    .map((n) => n.midi)
    .sort((a, b) => a - b);
  if (!midis.length) return;
  const median = midis[midis.length >> 1]!;
  const shift = -12 * Math.floor((median - 54) / 12);
  if (!shift) return;
  for (const l of lines) for (const n of l.notes) n.midi += shift;
}
