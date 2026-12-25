import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseSong } from '../src/lib/ultrastar';

// Catálogo do AllKaraoke (UltraStar com vídeo do YouTube). Eram ~7,7 mil; em 12/2026 o índice público
// foi reduzido para 22 pelo projeto de origem, e a busca passou a depender do USDB.
// Único catálogo público sem login que traz notas de pitch + id de vídeo. O índice
// (um JSON) fica em cache em disco por 24 h; os .txt são baixados só quando escolhidos.
// Dados comunitários sem licença declarada: uso pessoal.

export const CATALOG_BASE =
  process.env.CATALOG_BASE_URL ??
  'https://cdn.jsdelivr.net/gh/Asvarox/allkaraoke@master/public/songs';
const FALLBACK_BASE = 'https://raw.githubusercontent.com/Asvarox/allkaraoke/HEAD/public/songs';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface CatalogEntry {
  id: string;
  title: string;
  artist: string;
  videoId: string;
  language: string[];
  year: string;
  /** Código curto estável (shortId do AllKaraoke), digitável no lugar do nome. */
  code: number;
  durationSec: number;
  /** artista + título normalizados, para busca. */
  search: string;
  /** Capa quando ainda não há vídeo conhecido (resultados do USDB). */
  cover?: string;
  /** Fonte quando não é o AllKaraoke. */
  source?: 'usdb';
}

export interface CatalogHit extends CatalogEntry {
  local: boolean;
}

interface RawEntry {
  id: string;
  title: string;
  artist: string;
  video: string;
  language?: string[];
  year?: string;
  shortId: number;
  duration?: number;
}

export const normalize = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function slim(raw: RawEntry[]): CatalogEntry[] {
  return raw
    .filter((r) => r.id && r.video && /^[\w-]+$/.test(r.id))
    .map((r) => ({
      id: r.id,
      title: r.title,
      artist: r.artist,
      videoId: r.video,
      language: r.language ?? [],
      year: r.year ?? '',
      code: r.shortId,
      durationSec: r.duration ?? 0,
      search: normalize(`${r.artist} ${r.title}`),
    }));
}

/**
 * Busca: todos os termos precisam aparecer em "artista título" (sem acento).
 * Ordem: código exato > título começa com a busca > artista começa > resto (alfabético).
 */
export function searchCatalog(entries: CatalogEntry[], q: string, limit = 30): CatalogEntry[] {
  const query = normalize(q);
  if (!query) return [];
  const code = /^\d+$/.test(query) ? Number(query) : null;
  const terms = query.split(' ');
  const rank = (e: CatalogEntry) => {
    if (e.code === code) return 0;
    const title = normalize(e.title);
    if (title.startsWith(query)) return 1;
    if (normalize(e.artist).startsWith(query)) return 2;
    if (title.includes(query)) return 3;
    return 4;
  };
  return entries
    .filter((e) => e.code === code || terms.every((t) => e.search.includes(t)))
    .map((e) => ({ e, r: rank(e) }))
    .sort(
      (a, b) =>
        a.r - b.r || a.e.artist.localeCompare(b.e.artist) || a.e.title.localeCompare(b.e.title),
    )
    .slice(0, limit)
    .map(({ e }) => e);
}

export type CatalogSource = 'remote' | 'stale' | 'none';

/** Carrega o índice: cache fresco → download → cache velho → vazio. */
export async function loadCatalog(
  cachePath: string,
): Promise<{ entries: CatalogEntry[]; source: CatalogSource }> {
  const fresh = existsSync(cachePath) && Date.now() - statSync(cachePath).mtimeMs < MAX_AGE_MS;
  if (fresh) return { entries: await Bun.file(cachePath).json(), source: 'remote' };
  try {
    const res = await fetch(`${CATALOG_BASE}/index.json`, { signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = slim((await res.json()) as RawEntry[]);
    mkdirSync(dirname(cachePath), { recursive: true });
    await Bun.write(cachePath, JSON.stringify(entries));
    return { entries, source: 'remote' };
  } catch (e) {
    console.warn(`[catálogo] falha ao baixar índice: ${(e as Error).message}`);
    if (existsSync(cachePath))
      return { entries: await Bun.file(cachePath).json(), source: 'stale' };
    return { entries: [], source: 'none' };
  }
}

export type ImportStage = 'download' | 'fallback' | 'validate' | 'save';

// jsDelivr é rápido quando o arquivo já está no cache da CDN; no primeiro acesso ele busca no
// GitHub e pode demorar. Prazo curto nele e cai para o raw do GitHub, que responde direto.
const SOURCES = [
  { base: CATALOG_BASE, timeoutMs: 8_000, stage: 'download' as const },
  { base: FALLBACK_BASE, timeoutMs: 15_000, stage: 'fallback' as const },
];

/**
 * Baixa o .txt da música para `songsDir` (idempotente). Valida antes de gravar.
 * `onStage` recebe as etapas reais, para a interface mostrar o progresso.
 */
export async function importSong(
  id: string,
  songsDir: string,
  onStage: (stage: ImportStage) => void = () => {},
): Promise<string> {
  const path = join(songsDir, `${id}.txt`);
  if (existsSync(path)) return path;
  let lastError = 'não encontrado';
  for (const { base, timeoutMs, stage } of SOURCES) {
    onStage(stage);
    try {
      const res = await fetch(`${base}/${id}.txt`, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) {
        lastError = `HTTP ${res.status}`;
        continue;
      }
      const txt = await res.text();
      onStage('validate');
      if (!parseSong(txt).videoId) throw new Error('música sem vídeo do YouTube');
      onStage('save');
      await Bun.write(path, txt);
      return path;
    } catch (e) {
      const err = e as Error;
      lastError = err.name === 'TimeoutError' ? 'servidor do catálogo não respondeu' : err.message;
    }
  }
  throw new Error(lastError);
}
