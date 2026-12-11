// Letra real para o gerador do YouTube: o Whisper erra palavras, então o TEXTO vem de uma base de
// letras e o Whisper só serve para o TEMPO (alinhamento em server/lyrics_align.py).
// Fontes automáticas: LRCLIB (aberta, sem chave, tem letra sincronizada por linha) e lyrics.ovh.
// Letras.mus.br/Vagalume bloqueiam acesso de servidor (403/503): lá a pessoa copia e cola.

export type LyricsSource = 'lrclib' | 'lyricsovh' | 'colada';
export interface LyricsLine {
  text: string;
  /** Segundo da linha no LRC (outra gravação pode estar deslocada; só uma pista). */
  t?: number;
}
export interface Lyrics {
  source: LyricsSource;
  lines: LyricsLine[];
}

const LRCLIB = () => process.env.LRCLIB_URL ?? 'https://lrclib.net';
const LYRICSOVH = () => process.env.LYRICSOVH_URL ?? 'https://api.lyrics.ovh';
// LRCLIB pede identificação do cliente (nome e versão), sem dados pessoais.
const UA = 'caraOkay/1.0 (karaoke local de festa)';

/**
 * Uma linha cantável por linha da letra: sem `[Refrão]`/marcações, sem trecho entre parênteses
 * (backing vocal que o cantor principal não canta) e sem linha vazia.
 */
export function cleanLine(raw: string): string {
  return raw
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const singable = (s: string) => /\p{L}/u.test(s);

export function cleanLyrics(text: string): LyricsLine[] {
  return text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((l) => !/^paroles de la chanson/i.test(l.trim())) // cabeçalho do lyrics.ovh
    .map(cleanLine)
    .filter(singable)
    .map((text) => ({ text }));
}

/** LRC (`[01:02.34] texto`) → linhas com segundo. Linhas sem tempo ou sem letra saem. */
export function parseLrc(lrc: string): LyricsLine[] {
  const out: LyricsLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const times = [...raw.matchAll(/\[(\d+):(\d+(?:[.,]\d+)?)\]/g)];
    if (!times.length) continue;
    const text = cleanLine(raw.replace(/\[[^\]]*\]/g, ''));
    if (!singable(text)) continue;
    for (const m of times)
      out.push({ text, t: Number(m[1]) * 60 + Number(m[2]!.replace(',', '.')) });
  }
  return out.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
}

export const pastedLyrics = (text: string): Lyrics => ({
  source: 'colada',
  lines: cleanLyrics(text),
});

async function getJson(url: string): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      headers: { 'user-agent': UA },
      signal: AbortSignal.timeout(8_000),
    }).catch(() => null);
    if (!res) return null;
    // LRCLIB exige respeitar Retry-After; uma nova tentativa só se a espera for curta.
    const wait = Number(res.headers.get('retry-after'));
    if (res.status === 429 && attempt === 0 && wait <= 10) {
      await Bun.sleep(wait * 1000 + 200);
      continue;
    }
    return res.ok ? res.json().catch(() => null) : null;
  }
}

interface LrcRecord {
  instrumental?: boolean;
  duration?: number;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

const fromRecord = (r: LrcRecord): Lyrics | null => {
  const lines = r.syncedLyrics ? parseLrc(r.syncedLyrics) : cleanLyrics(r.plainLyrics ?? '');
  return lines.length ? { source: 'lrclib', lines } : null;
};

/**
 * "Envolver ft. Fulano" / "Evidências (Remastered 2020)" → só o nome: participação e versão
 * atrapalham a busca, e a letra costuma ser a mesma.
 */
export const bareTitle = (t: string) =>
  t
    .replace(/\s*[([][^)\]]*[)\]]/g, '')
    .replace(/\s+(?:ft\.?|feat\.?|part\.?)\s.*$/i, '')
    .trim();

/**
 * Letra pelo artista/título do vídeo. LRCLIB: busca exata (com duração, ±2 s) e depois busca livre
 * escolhendo a duração mais próxima (≤ 30 s: outra versão ainda costuma ter a mesma letra).
 * Se o resultado não for desta gravação, a conferência com o áudio reprova depois.
 */
export async function findLyrics(
  artist: string,
  title: string,
  durationSec: number | null,
): Promise<Lyrics | null> {
  const track = bareTitle(title);
  if (!track) return null;
  const exact = new URLSearchParams({ artist_name: artist, track_name: track });
  if (durationSec) exact.set('duration', String(Math.round(durationSec)));
  const hit = (await getJson(`${LRCLIB()}/api/get?${exact}`)) as LrcRecord | null;
  const first = hit && !hit.instrumental ? fromRecord(hit) : null;
  if (first) return first;

  const found = (await getJson(
    `${LRCLIB()}/api/search?${new URLSearchParams({ q: `${artist} ${track}`.trim() })}`,
  )) as LrcRecord[] | null;
  const gap = (r: LrcRecord) =>
    durationSec && r.duration ? Math.abs(r.duration - durationSec) : 0;
  const best = (Array.isArray(found) ? found : [])
    .filter((r) => !r.instrumental && (r.plainLyrics || r.syncedLyrics) && gap(r) <= 30)
    .sort((a, b) => gap(a) - gap(b) || Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))[0];
  const second = best ? fromRecord(best) : null;
  if (second) return second;

  if (!artist) return null;
  const ovh = (await getJson(
    `${LYRICSOVH()}/v1/${encodeURIComponent(artist)}/${encodeURIComponent(track)}`,
  )) as { lyrics?: string } | null;
  const lines = cleanLyrics(ovh?.lyrics ?? '');
  return lines.length ? { source: 'lyricsovh', lines } : null;
}
