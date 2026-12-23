import type { Mode } from './performance';
import type { Difficulty } from './scoring';

export interface SongSummary {
  id: string;
  title: string;
  artist: string;
  videoId: string;
  durationMs: number;
  instrumental: boolean;
}

export interface CatalogHit {
  id: string;
  title: string;
  artist: string;
  videoId: string;
  language: string[];
  year: string;
  code: number;
  durationSec: number;
  local: boolean;
  /** Capa quando ainda não há vídeo (resultado do USDB). */
  cover?: string;
  source?: 'usdb' | 'youtube';
}

export interface CatalogResponse {
  results: CatalogHit[];
  total: number;
  source: 'remote' | 'stale' | 'none';
}

export type ImportStage = 'download' | 'fallback' | 'validate' | 'save' | 'done';
/** Etapas do gerador (UltraSinger), na ordem em que acontecem. */
export type GenerateStage =
  | 'setup-uv'
  | 'setup-code'
  | 'setup-deps'
  | 'download'
  | 'lyrics'
  | 'separate'
  | 'transcribe'
  | 'pitch'
  | 'write'
  | 'save'
  | 'done';

/** Letra que precisa de decisão antes de gerar (não achada ou não bate com o áudio). */
export interface LyricsReview {
  found: boolean;
  source?: 'lrclib' | 'lyricsovh' | 'colada';
  /** Fração da letra que aparece no que o reconhecimento de voz ouviu. */
  ratio?: number;
  heard?: string;
}
export interface GenerateOptions {
  lyrics?: string;
  mode?: 'auto' | 'force' | 'whisper';
  redo?: boolean;
}

export interface VideoInfo {
  videoId: string;
  title: string;
  author: string;
}

/**
 * Lê etapas que o servidor manda em NDJSON (uma por linha) até `done` e devolve esse evento;
 * rejeita com a mensagem do servidor. Usado no import do catálogo, no gerador e no áudio.
 */
async function ndjson<S extends string>(
  url: string,
  onStage: (stage: S, p?: number) => void,
  body?: object,
): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      ...(body && { body: JSON.stringify(body), headers: { 'content-type': 'application/json' } }),
    });
  } catch {
    throw new Error('sem resposta do servidor; confira se o make / start.cmd ainda está rodando');
  }
  if (!res.ok || !res.body) throw new Error(`servidor respondeu ${res.status}`);
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as {
        stage: S | 'error';
        message?: string;
        p?: number;
        [k: string]: unknown;
      };
      if (event.stage === 'error') throw new Error(event.message ?? 'falha no servidor');
      onStage(event.stage, event.p);
      if (event.stage === 'done') return event;
    }
  }
  throw new Error('a conexão caiu antes do fim');
}

export interface ScoreRow {
  id: number;
  player: string;
  songId: string;
  score: number;
  difficulty: Difficulty;
  mode: Mode;
  team: string | null;
  createdAt: string;
}

export interface ScoreIn {
  player: string;
  songId: string;
  score: number;
  difficulty: Difficulty;
  mode: Mode;
  team?: string | null;
  accuracy: number;
  goldens: number;
  streak: number;
  maxCombo?: number;
}

/** Agregado da noite por pessoa (nota da noite = best). */
export interface NightPlayer {
  player: string;
  best: number;
  songs: number;
  accuracy: number | null;
  goldens: number;
  streak: number;
  worst: number;
  /** Maior combo da noite (v4). */
  maxCombo?: number;
}

/** Ranking (board): o atual tem `archivedAt` nulo; os outros são arquivados ou importados. */
export interface Board {
  id: number;
  name: string;
  createdAt: string;
  archivedAt: string | null;
  scores: number;
  first: string | null;
  last: string | null;
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: init?.body ? { 'content-type': 'application/json' } : undefined,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `${res.status} em ${path}`);
  }
  return res.json() as Promise<T>;
}

export interface UsdbLogin {
  configured: boolean;
  user: string | null;
}

export const api = {
  songs: () => req<SongSummary[]>('/api/songs'),
  usdbLogin: () => req<UsdbLogin>('/api/usdb/login'),
  /** Confere no USDB e só grava se ele aceitar (erro diz se foi senha ou internet). */
  saveUsdbLogin: (user: string, pass: string) =>
    req<UsdbLogin>('/api/usdb/login', { method: 'POST', body: JSON.stringify({ user, pass }) }),
  catalog: (q: string, signal?: AbortSignal) =>
    req<CatalogResponse>(`/api/catalog?q=${encodeURIComponent(q)}`, { signal }),
  importSong: (id: string, title: string, onStage: (stage: ImportStage, p?: number) => void) =>
    ndjson(`/api/catalog/${id}/import?title=${encodeURIComponent(title)}`, onStage),
  usdb: (q: string, signal?: AbortSignal) =>
    req<{ enabled: boolean; results: CatalogHit[] }>(`/api/usdb?q=${encodeURIComponent(q)}`, {
      signal,
    }),
  video: (videoId: string, signal?: AbortSignal) =>
    req<VideoInfo>(`/api/youtube/${videoId}`, { signal }),
  /** `review` presente = a letra espera decisão (nada foi salvo). */
  generate: async (
    videoId: string,
    onStage: (stage: GenerateStage, p?: number) => void,
    opts?: GenerateOptions,
  ) => {
    const done = await ndjson(`/api/generate/${videoId}`, onStage, opts);
    return { review: done.review as LyricsReview | undefined };
  },
  /** Trabalhos longos em andamento no servidor (retomar a barra ao voltar/recarregar). */
  jobs: () =>
    req<{ kind: 'generate' | 'import' | 'audio'; id: string; title?: string }[]>('/api/jobs'),
  uploadSong: async (file: File, videoId: string) => {
    const form = new FormData();
    form.set('file', file);
    form.set('videoId', videoId);
    const res = await fetch('/api/songs/upload', { method: 'POST', body: form }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (SongSummary & { error?: string }) | null;
    if (!res?.ok || !body) throw new Error(body?.error ?? 'sem resposta do servidor');
    return body;
  },
  fetchAudio: (id: string, onProgress: (p?: number) => void) =>
    ndjson(`/api/songs/${id}/audio`, (_stage, p) => onProgress(p)),
  song: (id: string) =>
    req<{ txt: string; offsetMs: number; instrumental: boolean }>(`/api/songs/${id}`),
  saveOffset: (id: string, offsetMs: number) =>
    req(`/api/songs/${id}/offset`, { method: 'PUT', body: JSON.stringify({ offsetMs }) }),
  saveScore: (body: ScoreIn) =>
    req<{ id: number; rankToday: number }>('/api/scores', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  ranking: ({ board, from, to }: { board?: number; from?: string; to?: string }) => {
    const q = new URLSearchParams({ scope: 'all' });
    if (board) q.set('board', String(board));
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    return req<ScoreRow[]>(`/api/ranking?${q}`);
  },
  boards: () => req<Board[]>('/api/boards'),
  importBoard: (json: string) =>
    req<{ id: number; name: string; scores: number }>('/api/boards/import', {
      method: 'POST',
      body: json,
    }),
  rotateBoard: (name: string) =>
    req<{ id: number; name: string }>('/api/boards/rotate', {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  /** Baixa o JSON do ranking como arquivo; só resolve depois que o download começou. */
  downloadBoard: async (id: number) => {
    const res = await fetch(`/api/boards/${id}/export`).catch(() => null);
    if (!res?.ok) throw new Error('não deu para gerar a cópia do ranking');
    const name =
      /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
      'caraokay-ranking.json';
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob());
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    return name;
  },
  night: () => req<{ players: NightPlayer[]; performances: ScoreRow[] }>('/api/night'),
  deleteScore: async (id: number) => {
    const res = await fetch(`/api/scores/${id}`, { method: 'DELETE' });
    if (!res.ok && res.status !== 404) throw new Error(`não deu para remover (${res.status})`);
  },
};

export const thumb = (videoId: string) => `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

export const fmtDuration = (ms: number) => {
  const s = Math.round(ms / 1000);
  if (!s) return '';
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

const LANG: Record<string, string> = {
  English: 'Inglês',
  Portuguese: 'Português',
  Spanish: 'Espanhol',
  French: 'Francês',
  German: 'Alemão',
  Italian: 'Italiano',
  Polish: 'Polonês',
  Japanese: 'Japonês',
  Korean: 'Coreano',
};
export const langLabel = (langs: string[]) => langs.map((l) => LANG[l] ?? l).join(', ');
