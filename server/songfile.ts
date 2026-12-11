import { parseSong } from '../src/lib/ultrastar';

// Arquivos .txt que chegam de fora (USDB, upload, UltraSinger): texto em UTF-8 e cabeçalho
// apontando para o vídeo do YouTube que a festa vai tocar.

/** UTF-8 quando válido; senão windows-1252 (muito .txt antigo de UltraStar é latin-1). */
export function decodeTxt(bytes: ArrayBuffer | Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** Troca cabeçalhos (`null` remove) e põe os novos antes da primeira nota. */
export function setHeaders(txt: string, headers: Record<string, string | null>): string {
  const keys = new Set(Object.keys(headers));
  const lines = txt
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !keys.has(/^#([^:]+):/.exec(l)?.[1]?.trim().toUpperCase() ?? ''));
  const firstNonHeader = lines.findIndex((l) => !l.startsWith('#'));
  const add = Object.entries(headers)
    .filter((e): e is [string, string] => e[1] !== null)
    .map(([k, v]) => `#${k}:${v}`);
  lines.splice(firstNonHeader < 0 ? lines.length : firstNonHeader, 0, ...add);
  return lines.join('\n');
}

/**
 * Grava `#VIDEO:v=<id>` e tira `#VIDEOGAP`. Nas fontes de fora o VIDEOGAP é deslocamento
 * vídeo↔áudio local; aqui o vídeo é a própria trilha, e o parser leria VIDEOGAP como início.
 */
export const withVideo = (txt: string, videoId: string, extra: Record<string, string> = {}) =>
  setHeaders(txt, { ...extra, VIDEO: `v=${videoId}`, VIDEOGAP: null });

/** Confere que é UltraStar cantável (BPM e notas); devolve o texto com o vídeo gravado. */
export function readySong(txt: string, videoId: string, extra: Record<string, string> = {}) {
  const out = withVideo(txt, videoId, extra);
  const song = parseSong(out);
  if (!song.lines.some((l) => l.notes.length)) throw new Error('o arquivo não tem notas');
  return out;
}

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const NOTE = /^[:*FRG]\s+(-?\d+)\s+(\d+)\s+-?\d+\s?(.*)$/;
/** Mesma palavra, ou a cantada perdeu/ganhou uma sílaba na ponta ("ando" × "quando"). */
const same = (a: string, b: string) =>
  a === b ||
  (Math.min(a.length, b.length) >= 2 &&
    (a.endsWith(b) || b.endsWith(a) || a.startsWith(b) || b.startsWith(a)));

/**
 * Quebra as frases do .txt nas linhas da letra (o UltraSinger quebra por silêncio). Junta as
 * sílabas em palavras (fim de palavra = espaço no fim da sílaba), casa com as palavras da letra
 * em ordem (maior subsequência comum: sílaba perdida não arrasta o resto) e quebra onde a próxima
 * palavra cantada é de outra linha. Casou menos de 60 % → devolve o texto como veio.
 */
export function relineByLyrics(txt: string, lyricLines: string[]): string {
  const rows = txt.replace(/\r\n?/g, '\n').split('\n');
  const words: { w: string; row: number; end: number; next?: number }[] = [];
  let acc = '';
  for (const [i, r] of rows.entries()) {
    const m = NOTE.exec(r);
    if (!m) continue;
    const start = Number(m[1]);
    const last = words.at(-1);
    if (last && last.next === undefined && !acc && norm(m[3]!)) last.next = start;
    acc += m[3]!;
    if (!/\s$/.test(m[3]!)) continue;
    const w = norm(acc);
    acc = '';
    const end = start + Number(m[2]);
    if (w) words.push({ w, row: i, end });
    else if (last && last.next === undefined) Object.assign(last, { row: i, end }); // `~` sustenta
  }
  const lyric = lyricLines.flatMap((l, line) =>
    l
      .split(/\s+/)
      .map(norm)
      .filter(Boolean)
      .map((w) => ({ w, line })),
  );
  // ponytail: LCS O(n·m) em palavras (~300 × 300); trecho a trecho se aparecer música enorme.
  const n = words.length;
  const m = lyric.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i]![j] = same(words[i]!.w, lyric[j]!.w)
        ? dp[i + 1]![j + 1]! + 1
        : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  if (!m || dp[0]![0]! < 0.6 * m) return txt;
  const lineOf: (number | undefined)[] = new Array(n);
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (same(words[i]!.w, lyric[j]!.w) && dp[i]![j] === dp[i + 1]![j + 1]! + 1) {
      lineOf[i++] = lyric[j++]!.line;
    } else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) i++;
    else j++;
  }
  // Palavra cantada sem par fica na linha da anterior.
  for (let i = 0; i < n; i++) lineOf[i] ??= lineOf[i - 1] ?? lineOf.find((l) => l !== undefined);

  const breakAfter = new Map<number, number>();
  for (let i = 0; i + 1 < n; i++) {
    const w = words[i]!;
    if ((lineOf[i + 1] ?? 0) > (lineOf[i] ?? 0) && w.next !== undefined)
      breakAfter.set(w.row, Math.min(w.end, w.next));
  }
  const out: string[] = [];
  for (const [i, r] of rows.entries()) {
    if (/^-\s/.test(r)) continue;
    out.push(r);
    const beat = breakAfter.get(i);
    if (beat !== undefined) out.push(`- ${beat}`);
  }
  return out.join('\n');
}

/**
 * Confere que a partitura gerada serve para cantar: tem notas, nenhuma com duração zero, em ordem
 * e dentro do áudio. Falha = erro com o motivo (melhor que salvar música que trava no canto).
 */
export function checkFit(txt: string, audioSec: number | null) {
  const song = parseSong(txt);
  const notes = song.lines.flatMap((l) => l.notes);
  if (!notes.length) throw new Error('a partitura saiu sem notas');
  if (notes.some((n) => n.endMs <= n.startMs)) throw new Error('a partitura tem nota sem duração');
  for (let i = 1; i < notes.length; i++)
    if (notes[i]!.startMs < notes[i - 1]!.startMs)
      throw new Error('as notas da partitura saíram fora de ordem');
  if (audioSec && song.durationMs > audioSec * 1000 + 1500)
    throw new Error('a partitura passa do fim do áudio');
  return song;
}

/**
 * Artista e título a partir do vídeo: "Artista - Música (Clipe Oficial)" vira os dois campos;
 * sem hífen, o canal é o artista ("MC Teteu - Topic" → "MC Teteu").
 */
export function songMeta(videoTitle: string, channel: string) {
  const clean = videoTitle
    .replace(
      /\s*[([][^)\]]*\b(official|oficial|clipe|lyrics?|letra|video|vídeo|audio|áudio|visualizer)\b[^)\]]*[)\]]/gi,
      '',
    )
    .trim();
  const i = clean.indexOf(' - ');
  if (i > 0) return { ARTIST: clean.slice(0, i).trim(), TITLE: clean.slice(i + 3).trim() };
  return { ARTIST: channel.replace(/\s*-\s*Topic$|VEVO$/i, '').trim(), TITLE: clean };
}
