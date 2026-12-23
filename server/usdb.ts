import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseHeaders } from '../src/lib/ultrastar';
import type { CatalogEntry, ImportStage } from './catalog';
import { decodeTxt, readySong } from './songfile';

// USDB (usdb.animux.de): maior base UltraStar, só .txt, exige conta grátis. Login digitado na
// tela inicial (obrigatório, `saveUsdbLogin` → data/usdb.json) ou `.env` (USDB_USER / USDB_PASS,
// ganha do arquivo). Endpoints e regex da lista seguem o usdb_syncer
// (github.com/bohning/usdb_syncer). Base sem licença formal: uso pessoal.

const base = () => process.env.USDB_BASE_URL ?? 'https://usdb.animux.de/';
export const usdbEnabled = () => !!(process.env.USDB_USER && process.env.USDB_PASS);
const loginFile = () =>
  process.env.USDB_LOGIN_FILE ?? join(import.meta.dir, '..', 'data', 'usdb.json');
if (!usdbEnabled()) {
  try {
    const { user, pass } = JSON.parse(readFileSync(loginFile(), 'utf8'));
    process.env.USDB_USER = user;
    process.env.USDB_PASS = pass;
  } catch {} // sem arquivo: a tela inicial pede o login
}

/** Usuário ou senha recusados (≠ USDB fora do ar). */
export class UsdbLoginError extends Error {}

let cookie: string | null = null;
let loggingIn: Promise<void> | null = null; // buscas paralelas dividem o mesmo login

async function login(): Promise<void> {
  const res = await fetch(base(), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      user: process.env.USDB_USER ?? '',
      pass: process.env.USDB_PASS ?? '',
      login: 'Login',
    }),
    redirect: 'manual',
    signal: AbortSignal.timeout(8_000),
  });
  const html = await res.text();
  if (/Login or Password invalid/i.test(html)) {
    throw new UsdbLoginError('o USDB não aceitou esse usuário e senha');
  }
  cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

/** Página do USDB com a sessão (POST com form, GET sem); refaz o login uma vez se expirou. */
async function page(query: string, form: Record<string, string> | null, timeoutMs = 8_000) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!cookie) {
      loggingIn ??= login().finally(() => {
        loggingIn = null;
      });
      await loggingIn;
    }
    const res = await fetch(`${base()}index.php?${query}`, {
      method: form ? 'POST' : 'GET',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: cookie ?? '' },
      body: form ? new URLSearchParams(form) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`USDB respondeu ${res.status}`);
    const html = decodeTxt(await res.arrayBuffer());
    if (!/not logged in/i.test(html)) return html;
    cookie = null;
  }
  throw new UsdbLoginError('o USDB não manteve o login');
}

/**
 * Confere o login no USDB (entra e abre uma busca) e só então guarda em data/usdb.json. Falhou →
 * volta o login anterior. `UsdbLoginError` = usuário/senha errados; outro erro = rede/USDB fora.
 */
export async function saveUsdbLogin(user: string, pass: string) {
  const before = [process.env.USDB_USER, process.env.USDB_PASS] as const;
  process.env.USDB_USER = user;
  process.env.USDB_PASS = pass;
  cookie = null;
  try {
    await page('link=list', { interpret: 'caraokay-teste-de-login' });
  } catch (e) {
    // `process.env.X = undefined` grava a palavra "undefined": apagar.
    for (const [key, value] of [
      ['USDB_USER', before[0]],
      ['USDB_PASS', before[1]],
    ] as const) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    cookie = null;
    throw e;
  }
  mkdirSync(dirname(loginFile()), { recursive: true });
  writeFileSync(loginFile(), JSON.stringify({ user, pass }));
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
export const unescapeHtml = (s: string) =>
  s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e: string) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? m;
    const code = e[1]?.toLowerCase() === 'x' ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
    return Number.isFinite(code) ? String.fromCodePoint(code) : m;
  });
const text = (html: string) => unescapeHtml(html.replace(/<[^>]*>/g, '')).trim();

// Linha da lista com details=1 (mesma regex do usdb_syncer).
const ROW =
  /<tr class="list_tr\d"\s+data-songid="(\d+)"\s+data-lastchange="\d+"[^>]*?>\s*<td(?:.*?<source src=".*?".*?)?><\/td><td[^>]*?><img src="(.*?)".*?><\/td><td[^>]*?>(.*?)<\/td>\n<td[^>]*?><a href=.*?>(.*?)<\/td>\n<td[^>]*?>.*?<\/td>\n<td[^>]*?>(.*?)<\/td>\n<td[^>]*?>.*?<\/td>\n<td[^>]*?>.*?<\/td>\n<td[^>]*?>(.*?)<\/td>/gs;

export function parseList(html: string): CatalogEntry[] {
  return [...html.matchAll(ROW)].map(([, id, cover, artist, title, year, language]) => ({
    id: `usdb-${id}`,
    title: text(title ?? ''),
    artist: text(artist ?? ''),
    videoId: '',
    cover: cover && !cover.includes('nocover') ? new URL(cover, base()).href : undefined,
    language: language ? [text(language)] : [],
    year: text(year ?? ''),
    code: 0,
    durationSec: 0,
    search: '',
    source: 'usdb' as const,
  }));
}

const cache = new Map<string, CatalogEntry[]>();

/** Busca por artista OU título (e "artista título" quando há mais de uma palavra). */
export async function searchUsdb(q: string): Promise<CatalogEntry[]> {
  const query = q.trim().replace(/\s+/g, ' ');
  if (!usdbEnabled() || query.length < 3) return [];
  const hit = cache.get(query.toLowerCase());
  if (hit) return hit;
  const words = query.split(' ');
  const filters: Record<string, string>[] = [{ interpret: query }, { title: query }];
  for (let i = 1; i < words.length; i++) {
    filters.push({ interpret: words.slice(0, i).join(' '), title: words.slice(i).join(' ') });
  }
  const pages = await Promise.all(
    filters.map((f) =>
      page(
        'link=list',
        { order: 'rating', ud: 'desc', limit: '30', start: '0', details: '1', ...f },
        6_000,
      ).then(parseList, () => [] as CatalogEntry[]),
    ),
  );
  const seen = new Set<string>();
  const out = pages.flat().filter((e) => !seen.has(e.id) && seen.add(e.id));
  cache.set(query.toLowerCase(), out);
  return out;
}

const YT = /(?:youtube(?:-nocookie)?\.com\/(?:embed\/|watch\?v=|v\/)|youtu\.be\/)([\w-]{11})/g;
const isYt = (v: string | undefined): v is string => !!v && /^[\w-]{11}$/.test(v);

/**
 * Vídeo das notas: tag `a=` do #VIDEO (áudio de referência do autor) > `v=` > primeiro
 * vídeo do YouTube nos comentários da música.
 */
export function videoFromTags(txt: string): string | null {
  const tags = new Map(
    (parseHeaders(txt).VIDEO ?? '').split(',').map((t) => {
      const [k = '', ...v] = t.split('=');
      return [k.trim(), v.join('=').trim()] as const;
    }),
  );
  const a = tags.get('a');
  const v = tags.get('v');
  return isYt(a) ? a : isYt(v) ? v : null;
}
export const videoFromComments = (html: string) => [...html.matchAll(YT)][0]?.[1] ?? null;

/** Baixa o .txt do USDB para `songsDir/usdb-<n>.txt` (idempotente). */
export async function importUsdb(
  id: string,
  songsDir: string,
  onStage: (stage: ImportStage) => void = () => {},
): Promise<string> {
  const n = /^usdb-(\d+)$/.exec(id)?.[1];
  if (!n) throw new Error('id do USDB inválido');
  const path = join(songsDir, `${id}.txt`);
  if (existsSync(path)) return path;
  if (!usdbEnabled()) throw new Error('USDB sem login: entre com sua conta na tela inicial');
  onStage('download');
  const html = await page(`link=gettxt&id=${n}`, { wd: '1' }, 15_000);
  const area = /<textarea[^>]*>([\s\S]*?)<\/textarea>/i.exec(html)?.[1];
  if (!area) throw new Error('USDB não devolveu a partitura');
  const txt = unescapeHtml(area);
  onStage('validate');
  const videoId =
    videoFromTags(txt) ?? videoFromComments(await page(`link=detail&id=${n}`, null, 10_000));
  if (!videoId) {
    throw new Error('a música não tem vídeo no USDB; cole um link do YouTube e envie o .txt');
  }
  const out = readySong(txt, videoId);
  onStage('save');
  await Bun.write(path, out);
  return path;
}
