import { Database } from 'bun:sqlite';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { parseSong } from '../src/lib/ultrastar';
import {
  fetchOriginal,
  fileResponse,
  modelResponse,
  originalPath,
  storeInstrumental,
} from './audio';
import { type CatalogEntry, importSong, loadCatalog, normalize, searchCatalog } from './catalog';
import { generateSong, LyricsReview } from './generate';
import { decodeTxt, readySong, songMeta } from './songfile';
import { ULTRASINGER_DIR } from './ultrasinger';
import { importUsdb, saveUsdbLogin, searchUsdb, UsdbLoginError, usdbEnabled } from './usdb';

// API local da festa: catálogo (songs/*.txt), ajuste de sync por música e ranking em SQLite.
// Em `bun start` também serve o build (dist/). Roda só no notebook: sem auth, de propósito.

const ROOT = join(import.meta.dir, '..');
const SONGS_DIR = process.env.SONGS_DIR ?? join(ROOT, 'songs');
const DIST = join(ROOT, 'dist');
const CATALOG_CACHE = process.env.CATALOG_CACHE ?? join(ROOT, 'data', 'catalog.json');
const STEMS_DIR = process.env.STEMS_DIR ?? join(ROOT, 'data', 'stems');
const AUDIO_DIR = process.env.AUDIO_DIR ?? join(ROOT, 'data', 'audio');
const MODEL_PATH = process.env.MODEL_PATH ?? join(ROOT, 'data', 'models', 'htdemucs.onnx');

/** Noite da festa: começa ao meio-dia e vai até o meio-dia seguinte (Réveillon não zera à 0h). */
const NIGHT = `date(created_at, '-12 hours')`;
const TONIGHT = `date('now', 'localtime', '-12 hours')`;
/** Ranking em uso: só um board fica sem `archived_at`. Os arquivados nunca recebem notas. */
const ACTIVE = '(SELECT id FROM boards WHERE archived_at IS NULL)';

export function openDb(path = process.env.DB_PATH ?? join(ROOT, 'data', 'karaoke.db')) {
  if (path !== ':memory:') mkdirSync(join(path, '..'), { recursive: true });
  const db = new Database(path, { create: true, strict: true });
  db.run('PRAGMA journal_mode = WAL');
  db.run(`CREATE TABLE IF NOT EXISTS scores (
    id INTEGER PRIMARY KEY,
    player TEXT NOT NULL,
    song_id TEXT NOT NULL,
    score INTEGER NOT NULL,
    difficulty TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  )`);
  // Colunas da v3 (modos e prêmios); ALTER falha se já existem.
  for (const col of [
    `mode TEXT NOT NULL DEFAULT 'solo'`,
    'team TEXT',
    'accuracy REAL',
    'goldens INTEGER NOT NULL DEFAULT 0',
    'streak INTEGER NOT NULL DEFAULT 0',
    // v4: maior combo da apresentação (prêmio "Maior combo").
    'max_combo INTEGER NOT NULL DEFAULT 0',
  ]) {
    try {
      db.run(`ALTER TABLE scores ADD COLUMN ${col}`);
    } catch {}
  }
  // Rankings (boards): "zerar" arquiva o atual e abre outro; import vira board arquivado novo.
  db.run(`CREATE TABLE IF NOT EXISTS boards (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
    archived_at TEXT
  )`);
  try {
    db.run('ALTER TABLE scores ADD COLUMN board_id INTEGER');
  } catch {}
  if (!db.query(`SELECT 1 FROM boards WHERE archived_at IS NULL`).get()) {
    db.run(`INSERT INTO boards (name) VALUES ('Ranking atual')`);
  }
  db.run(`UPDATE scores SET board_id = ${ACTIVE} WHERE board_id IS NULL`);
  // Nota nova sem board cai no ranking atual (no banco: vale para qualquer INSERT).
  db.run(`CREATE TRIGGER IF NOT EXISTS scores_active_board AFTER INSERT ON scores
    WHEN NEW.board_id IS NULL
    BEGIN UPDATE scores SET board_id = ${ACTIVE} WHERE id = NEW.id; END`);
  db.run(`CREATE TABLE IF NOT EXISTS song_offsets (
    song_id TEXT PRIMARY KEY,
    offset_ms INTEGER NOT NULL
  )`);
  return db;
}

const SONG_ID = /^[\w-]+$/;
const ScoreIn = z.object({
  player: z.string().trim().min(1).max(40),
  songId: z.string().regex(SONG_ID),
  score: z.number().int().min(0).max(10000),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  mode: z.enum(['solo', 'duelo', 'dueto', 'passa']).default('solo'),
  team: z.string().trim().max(40).nullish(),
  accuracy: z.number().min(0).max(1).nullish(),
  goldens: z.number().int().min(0).default(0),
  streak: z.number().int().min(0).default(0),
  maxCombo: z.number().int().min(0).default(0),
});
/** Áudio sem voz pronto para a música. */
const stemPath = (id: string) => join(STEMS_DIR, `${id}.m4a`);
const MAX_WAV = 128 * 1024 * 1024;
const OffsetIn = z.object({ offsetMs: z.number().int().min(-2000).max(2000) });
const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** Arquivo de ranking exportado (`GET /api/boards/:id/export`), aceito de volta no import. */
const ArchivedScore = ScoreIn.extend({
  createdAt: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
});
const BoardFile = z.object({
  format: z.literal('caraokay-ranking'),
  version: z.literal(1),
  board: z.object({ name: z.string().trim().min(1).max(80) }),
  scores: z.array(ArchivedScore).max(100_000),
});
const MAX_BOARD_FILE = 5 * 1024 * 1024;
type ArchivedRow = Omit<z.infer<typeof ArchivedScore>, 'team' | 'accuracy'> & {
  team?: string | null;
  accuracy?: number | null;
};
/** Assinatura do conteúdo de um ranking: mesmo arquivo enviado duas vezes não duplica. */
const fingerprint = (rows: ArchivedRow[]) =>
  JSON.stringify(
    rows
      .map((r) => [
        r.createdAt,
        r.player,
        r.songId,
        r.score,
        r.difficulty,
        r.mode,
        r.team ?? null,
        r.accuracy ?? null,
        r.goldens,
        r.streak,
      ])
      .sort(),
  );

const songPath = (id: string) => (SONG_ID.test(id) ? join(SONGS_DIR, `${id}.txt`) : null);
const bad = (msg: string, status = 400) => Response.json({ error: msg }, { status });
const VIDEO_ID = /^[\w-]{11}$/;

/** Título e canal do vídeo (oEmbed do YouTube, sem chave), ou null. */
async function videoInfo(id: string) {
  const res = await fetch(
    `https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v=${id}`,
    { signal: AbortSignal.timeout(6_000) },
  ).catch(() => null);
  if (!res?.ok) return null;
  const { title, author_name } = (await res.json()) as { title: string; author_name: string };
  return { videoId: id, title, author: author_name };
}
const MAX_TXT = 1024 * 1024;
const UsdbLogin = z.object({
  user: z.string().trim().min(1).max(64),
  pass: z.string().min(1).max(128),
});
const GenerateBody = z.object({
  lyrics: z.string().max(20_000).optional(),
  mode: z.enum(['auto', 'force', 'whisper']).optional(),
  redo: z.boolean().optional(),
});

/**
 * Resposta NDJSON: uma linha por etapa real ({stage}), depois {stage:'done', ...} ou
 * {stage:'error', message}. Linha vazia a cada 20 s mantém viva a conexão em etapa longa
 * (idleTimeout); se a aba fechar, o trabalho continua e o resultado fica salvo.
 */
function ndjsonResponse(work: (send: (event: object) => void) => Promise<void>) {
  const enc = new TextEncoder();
  const body = new ReadableStream({
    async start(ctrl) {
      const push = (s: string) => {
        try {
          ctrl.enqueue(enc.encode(s));
        } catch {} // cliente saiu
      };
      const ping = setInterval(() => push('\n'), 20_000);
      try {
        await work((event) => push(`${JSON.stringify(event)}\n`));
      } catch (e) {
        push(`${JSON.stringify({ stage: 'error', message: (e as Error).message })}\n`);
      }
      clearInterval(ping);
      try {
        ctrl.close();
      } catch {}
    },
  });
  return new Response(body, {
    headers: { 'content-type': 'application/x-ndjson', 'cache-control': 'no-store' },
  });
}

type JobEvent = { stage: string; p?: number; song?: unknown; message?: string };
interface Job {
  kind: 'generate' | 'import' | 'audio';
  id: string;
  title?: string;
  last: JobEvent;
  subs: Set<(e: JobEvent) => void>;
  end: Promise<void>;
}
/**
 * Trabalhos longos em andamento (`kind:id`). A resposta HTTP só segue o job: fechar a aba não o
 * mata, e um POST repetido (voltou à página, recarregou) reanexa em vez de repetir o trabalho.
 * `work` devolve campos extras do evento `done` (ex.: `{ song }`).
 */
const jobs = new Map<string, Job>();

function followJob(
  kind: Job['kind'],
  id: string,
  work: (emit: (e: JobEvent) => void, job: Job) => Promise<object | undefined>,
  title?: string,
): Response {
  const key = `${kind}:${id}`;
  let job = jobs.get(key);
  if (!job) {
    const made: Job = {
      kind,
      id,
      title,
      last: { stage: 'start' },
      subs: new Set(),
      end: Promise.resolve(),
    };
    const emit = (e: JobEvent) => {
      made.last = e;
      for (const sub of made.subs) sub(e);
    };
    jobs.set(key, made);
    made.end = (async () => {
      try {
        emit({ stage: 'done', ...(await work(emit, made)) });
      } catch (e) {
        emit({ stage: 'error', message: (e as Error).message });
      } finally {
        jobs.delete(key);
      }
    })();
    job = made;
  }
  const following = job;
  return ndjsonResponse(async (send) => {
    const sub = (e: JobEvent) => send(e);
    following.subs.add(sub);
    send(following.last);
    await following.end;
    following.subs.delete(sub);
  });
}

async function listSongs() {
  const files = readdirSync(SONGS_DIR).filter((f) => f.endsWith('.txt'));
  const songs = await Promise.all(
    files.map(async (f) => {
      const id = f.slice(0, -4);
      try {
        const s = parseSong(await Bun.file(join(SONGS_DIR, f)).text());
        if (!s.videoId) return null;
        return {
          id,
          title: s.title,
          artist: s.artist,
          videoId: s.videoId,
          durationMs: s.durationMs,
          instrumental: existsSync(stemPath(id)),
        };
      } catch {
        console.warn(`[songs] ignorado (formato inválido): ${f}`);
        return null;
      }
    }),
  );
  return songs
    .filter((s) => s !== null)
    .sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
}

// Índice carregado na primeira busca (não atrasa o boot); músicas locais sempre entram.
let catalog: ReturnType<typeof loadCatalog> | null = null;
const getCatalog = () => {
  catalog ??= loadCatalog(CATALOG_CACHE);
  return catalog;
};

async function localEntries(): Promise<CatalogEntry[]> {
  return (await listSongs()).map((s) => ({
    id: s.id,
    title: s.title,
    artist: s.artist,
    videoId: s.videoId,
    language: [],
    year: '',
    code: 0,
    durationSec: Math.round(s.durationMs / 1000),
    search: '',
  }));
}

export function createServer(db = openDb(), port = Number(process.env.PORT ?? 3001)) {
  const rankingQuery = (where: string) =>
    db.query(
      `SELECT id, player, song_id AS songId, score, difficulty, mode, team, created_at AS createdAt
       FROM scores ${where} ORDER BY score DESC, id ASC LIMIT 50`,
    );
  const rankToday = rankingQuery(`WHERE board_id = ${ACTIVE} AND ${NIGHT} = ${TONIGHT}`);
  // Período pela data da noite (meio-dia a meio-dia): 01:00 de 01/01 conta em 31/12.
  const rankPeriod = rankingQuery(
    `WHERE board_id = $board AND ($from IS NULL OR ${NIGHT} >= $from) AND ($to IS NULL OR ${NIGHT} <= $to)`,
  );
  const rankSong = rankingQuery('WHERE song_id = $songId');
  const boardScores = db.query(
    `SELECT player, song_id AS songId, score, difficulty, mode, team, accuracy, goldens, streak,
            created_at AS createdAt
     FROM scores WHERE board_id = ? ORDER BY created_at, id`,
  );
  const activeBoard = () => (db.query(`SELECT ${ACTIVE} AS id`).get() as { id: number }).id;
  const nameTaken = db.query('SELECT 1 FROM boards WHERE name = ? AND id IS NOT ?');
  const uniqueName = (base: string, self: number | null = null) => {
    let name = base;
    for (let i = 2; nameTaken.get(name, self); i++) name = `${base} (${i})`;
    return name;
  };

  return Bun.serve({
    port,
    // Só este computador: escutar na rede faz o Windows abrir o pop-up do firewall na 1ª vez.
    // `HOST=0.0.0.0` libera para outros aparelhos (sem login: só em rede de confiança).
    hostname: process.env.HOST ?? '127.0.0.1',
    // Padrão do Bun é 10 s: um download lento do catálogo tinha a conexão cortada no meio
    // (navegador via "Failed to fetch" enquanto o servidor terminava o download sozinho).
    idleTimeout: 120,
    routes: {
      '/api/songs': { GET: async () => Response.json(await listSongs()) },

      '/api/catalog': {
        GET: async (req) => {
          const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 100);
          const [{ entries, source }, local] = await Promise.all([getCatalog(), localEntries()]);
          const localIds = new Set(local.map((l) => l.id));
          const known = new Map(entries.map((e) => [e.id, e]));
          // Locais herdam código/idioma do catálogo quando existem lá.
          const localFull = local.map(
            (l) => known.get(l.id) ?? { ...l, search: normalize(`${l.artist} ${l.title}`) },
          );
          const hits = q.trim()
            ? searchCatalog([...localFull.filter((l) => !known.has(l.id)), ...entries], q)
            : localFull;
          return Response.json({
            results: hits.map((h) => ({ ...h, local: localIds.has(h.id) })),
            total: entries.length,
            source,
          });
        },
      },

      '/api/catalog/:id/import': {
        // Resposta em NDJSON: uma linha por etapa real ({stage}), depois {stage:'done', song}
        // ou {stage:'error', message}. A interface desenha a barra a partir disso.
        POST: (req) => {
          const { id } = req.params;
          if (!SONG_ID.test(id)) return bad('id inválido');
          const from = id.startsWith('usdb-') ? importUsdb : importSong;
          // Título só para a barra retomada saber o nome (a lista de resultados já pode ter sumido).
          const title = new URL(req.url).searchParams.get('title')?.slice(0, 200) || undefined;
          return followJob(
            'import',
            id,
            async (emit) => {
              try {
                await from(id, SONGS_DIR, (stage) => emit({ stage }));
              } catch (e) {
                throw new Error(`não deu para baixar: ${(e as Error).message}`);
              }
              return { song: (await listSongs()).find((s) => s.id === id) };
            },
            title,
          );
        },
      },

      '/api/usdb': {
        // Separado do /api/catalog: a busca local não espera a rede do USDB.
        GET: async (req) => {
          const q = (new URL(req.url).searchParams.get('q') ?? '').slice(0, 100);
          if (!usdbEnabled()) return Response.json({ enabled: false, results: [] });
          const local = new Set((await listSongs()).map((s) => s.id));
          try {
            const hits = await searchUsdb(q);
            return Response.json({
              enabled: true,
              results: hits.map((h) => ({ ...h, local: local.has(h.id) })),
            });
          } catch (e) {
            return bad(`USDB indisponível: ${(e as Error).message}`, 502);
          }
        },
      },

      '/api/usdb/login': {
        // Login obrigatório antes de usar o app (tela inicial). Só grava se o USDB aceitar.
        GET: () =>
          Response.json({ configured: usdbEnabled(), user: process.env.USDB_USER ?? null }),
        POST: async (req) => {
          const body = UsdbLogin.safeParse(await req.json().catch(() => null));
          if (!body.success) return bad('preencha usuário e senha');
          try {
            await saveUsdbLogin(body.data.user, body.data.pass);
          } catch (e) {
            if (e instanceof UsdbLoginError) return bad(`${e.message}: confira e tente de novo`);
            return bad('não consegui falar com o USDB; confira a internet e tente de novo', 502);
          }
          return Response.json({ configured: true, user: body.data.user });
        },
      },

      '/api/youtube/:id': {
        // Título e canal do vídeo (oEmbed) para a linha de "colar link".
        GET: async (req) => {
          const { id } = req.params;
          if (!VIDEO_ID.test(id)) return bad('vídeo inválido');
          const info = await videoInfo(id);
          return info ? Response.json(info) : bad('vídeo não encontrado ou privado', 404);
        },
      },

      '/api/jobs': {
        // Em andamento (generate/import/audio): a interface retoma as barras ao voltar ou recarregar.
        GET: () =>
          Response.json(
            [...jobs.values()].map(({ kind, id, title, last }) => ({ kind, id, title, ...last })),
          ),
      },

      '/api/generate/:videoId': {
        // Gera o karaokê com o UltraSinger. Minutos de trabalho: NDJSON com etapas reais.
        // Corpo opcional: letra colada, modo da letra (auto/force/whisper) e `redo` (Refazer letra).
        // Letra a conferir termina em `done` com `review` (a interface pergunta o que fazer).
        POST: async (req) => {
          const { videoId } = req.params;
          if (!VIDEO_ID.test(videoId)) return bad('vídeo inválido');
          const text = await req.text();
          let body: unknown = {};
          try {
            if (text) body = JSON.parse(text);
          } catch {}
          const opts = GenerateBody.safeParse(body);
          if (!opts.success) return bad('pedido inválido (letra até 20 mil caracteres)');
          return followJob('generate', videoId, async (emit, job) => {
            const info = await videoInfo(videoId);
            job.title = info?.title;
            try {
              await generateSong(
                videoId,
                { songsDir: SONGS_DIR, toolDir: ULTRASINGER_DIR, audioDir: AUDIO_DIR },
                info && songMeta(info.title, info.author),
                (stage, p) => emit({ stage, p }),
                opts.data,
              );
            } catch (e) {
              if (e instanceof LyricsReview) return { review: e.report };
              throw e;
            }
            const id = `yt-${videoId}`;
            return { song: (await listSongs()).find((s) => s.id === id) };
          });
        },
      },

      '/api/songs/upload': {
        // .txt baixado à mão (UltraStar ES, ultrastar.club…) + vídeo do YouTube escolhido.
        POST: async (req) => {
          const form = await req.formData().catch(() => null);
          const file = form?.get('file');
          const videoId = String(form?.get('videoId') ?? '');
          if (!VIDEO_ID.test(videoId)) return bad('link do YouTube inválido');
          if (!(file instanceof Blob) || file.size === 0) return bad('escolha um arquivo .txt');
          if (file.size > MAX_TXT)
            return bad('arquivo grande demais para uma partitura (máx. 1 MB)');
          let txt: string;
          try {
            txt = readySong(decodeTxt(await file.arrayBuffer()), videoId);
          } catch (e) {
            return bad(`não é um UltraStar válido: ${(e as Error).message}`);
          }
          const id = `up-${videoId}`;
          await Bun.write(join(SONGS_DIR, `${id}.txt`), txt);
          return Response.json(
            (await listSongs()).find((s) => s.id === id),
            { status: 201 },
          );
        },
      },

      '/api/songs/:id': {
        GET: async (req) => {
          const path = songPath(req.params.id);
          if (!path || !existsSync(path)) return bad('música não encontrada', 404);
          const row = db
            .query('SELECT offset_ms AS offsetMs FROM song_offsets WHERE song_id = ?')
            .get(req.params.id) as { offsetMs: number } | null;
          return Response.json({
            txt: await Bun.file(path).text(),
            offsetMs: row?.offsetMs ?? 0,
            instrumental: existsSync(stemPath(req.params.id)),
          });
        },
      },

      '/api/songs/:id/audio': {
        // Busca o áudio original (yt-dlp) para o navegador separar a voz. NDJSON como o import.
        POST: async (req) => {
          const { id } = req.params;
          const path = songPath(id);
          if (!path || !existsSync(path)) return bad('música não encontrada', 404);
          const videoId = parseSong(await Bun.file(path).text()).videoId;
          if (!videoId) return bad('música sem vídeo');
          return followJob('audio', id, async (emit) => {
            let last = -1;
            await fetchOriginal(AUDIO_DIR, id, videoId, (p) => {
              const pct = Math.round(p * 100);
              if (pct !== last) emit({ stage: 'fetch', p: pct / 100 });
              last = pct;
            });
            return undefined;
          });
        },
      },

      '/api/songs/:id/original': {
        GET: (req) => {
          const path = SONG_ID.test(req.params.id) && originalPath(AUDIO_DIR, req.params.id);
          return path ? fileResponse(req, path) : bad('áudio original não baixado', 404);
        },
      },

      '/api/songs/:id/instrumental': {
        GET: (req) => {
          if (!SONG_ID.test(req.params.id)) return bad('id inválido');
          const path = stemPath(req.params.id);
          return existsSync(path) ? fileResponse(req, path) : bad('sem trilha sem voz', 404);
        },
        PUT: async (req) => {
          const { id } = req.params;
          const path = songPath(id);
          if (!path || !existsSync(path)) return bad('música não encontrada', 404);
          const wav = await req.arrayBuffer();
          const head = new TextDecoder().decode(wav.slice(0, 4));
          if (head !== 'RIFF' || wav.byteLength > MAX_WAV) return bad('WAV inválido');
          try {
            await storeInstrumental(STEMS_DIR, AUDIO_DIR, id, wav);
          } catch (e) {
            return bad((e as Error).message, 500);
          }
          return Response.json({ instrumental: true });
        },
      },

      '/api/model': { GET: () => modelResponse(MODEL_PATH) },

      '/api/songs/:id/offset': {
        PUT: async (req) => {
          if (!songPath(req.params.id)) return bad('id inválido');
          const body = OffsetIn.safeParse(await req.json().catch(() => null));
          if (!body.success) return bad('offsetMs inválido');
          db.query(
            `INSERT INTO song_offsets (song_id, offset_ms) VALUES (?, ?)
             ON CONFLICT(song_id) DO UPDATE SET offset_ms = excluded.offset_ms`,
          ).run(req.params.id, body.data.offsetMs);
          return Response.json(body.data);
        },
      },

      '/api/scores': {
        POST: async (req) => {
          const body = ScoreIn.safeParse(await req.json().catch(() => null));
          if (!body.success) return bad('pontuação inválida');
          const d = body.data;
          const { id } = db
            .query(
              `INSERT INTO scores (player, song_id, score, difficulty, mode, team, accuracy, goldens, streak, max_combo)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
            )
            .get(
              d.player,
              d.songId,
              d.score,
              d.difficulty,
              d.mode,
              d.team ?? null,
              d.accuracy ?? null,
              d.goldens,
              d.streak,
              d.maxCombo,
            ) as { id: number };
          const score = d.score;
          const { rank } = db
            .query(
              `SELECT COUNT(*) + 1 AS rank FROM scores
               WHERE board_id = ${ACTIVE} AND ${NIGHT} = ${TONIGHT} AND score > ?`,
            )
            .get(score) as { rank: number };
          return Response.json({ id, rankToday: rank }, { status: 201 });
        },
      },

      '/api/scores/:id': {
        // Apaga nota de teste/engano. Sem desfazer: a interface pede confirmação.
        DELETE: (req) => {
          const id = Number(req.params.id);
          if (!Number.isInteger(id)) return bad('id inválido');
          const { changes } = db.query('DELETE FROM scores WHERE id = ?').run(id);
          return changes ? new Response(null, { status: 204 }) : bad('nota não encontrada', 404);
        },
      },

      '/api/night': {
        // Nota da noite = melhor nota de cada pessoa; agregados alimentam os prêmios.
        GET: () =>
          Response.json({
            players: db
              .query(
                `SELECT player, MAX(score) AS best, COUNT(*) AS songs, AVG(accuracy) AS accuracy,
                        SUM(goldens) AS goldens, MAX(streak) AS streak, MIN(score) AS worst,
                        MAX(max_combo) AS maxCombo
                 FROM scores WHERE board_id = ${ACTIVE} AND ${NIGHT} = ${TONIGHT}
                 GROUP BY player COLLATE NOCASE ORDER BY best DESC`,
              )
              .all(),
            performances: rankToday.all(),
          }),
      },

      '/api/ranking': {
        GET: (req) => {
          const url = new URL(req.url);
          const songId = url.searchParams.get('songId');
          if (songId) {
            if (!SONG_ID.test(songId)) return bad('songId inválido');
            return Response.json(rankSong.all({ songId }));
          }
          const p = url.searchParams;
          if (p.get('scope') !== 'all' && !p.has('board') && !p.has('from') && !p.has('to')) {
            return Response.json(rankToday.all());
          }
          const from = p.get('from') || null;
          const to = p.get('to') || null;
          if ((from && !DAY.test(from)) || (to && !DAY.test(to))) return bad('data inválida');
          const board = p.get('board') ? Number(p.get('board')) : activeBoard();
          if (!Number.isInteger(board)) return bad('ranking inválido');
          return Response.json(rankPeriod.all({ board, from, to }));
        },
      },

      '/api/boards': {
        GET: () =>
          Response.json(
            db
              .query(
                `SELECT b.id, b.name, b.created_at AS createdAt, b.archived_at AS archivedAt,
                        COUNT(s.id) AS scores, MIN(s.created_at) AS first, MAX(s.created_at) AS last
                 FROM boards b LEFT JOIN scores s ON s.board_id = b.id
                 GROUP BY b.id ORDER BY b.archived_at IS NOT NULL, b.archived_at DESC, b.id DESC`,
              )
              .all(),
          ),
      },

      '/api/boards/:id/export': {
        // Cópia de segurança completa (sem LIMIT), no formato que o import aceita de volta.
        GET: (req) => {
          const id = Number(req.params.id);
          const board = db
            .query(
              'SELECT name, created_at AS createdAt, archived_at AS archivedAt FROM boards WHERE id = ?',
            )
            .get(id) as { name: string } | null;
          if (!board) return bad('ranking não encontrado', 404);
          const file = {
            format: 'caraokay-ranking',
            version: 1,
            exportedAt: new Date().toISOString(),
            board,
            scores: boardScores.all(id),
          };
          const slug = normalize(board.name).replace(/ /g, '-') || 'ranking';
          const day = new Date().toLocaleDateString('sv-SE');
          return new Response(JSON.stringify(file, null, 1), {
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'content-disposition': `attachment; filename="caraokay-ranking-${slug}-${day}.json"`,
              'cache-control': 'no-store',
            },
          });
        },
      },

      '/api/boards/rotate': {
        // "Zerar": arquiva o ranking atual (nada é apagado) e abre um novo, vazio.
        POST: async (req) => {
          const body = z
            .object({ name: z.string().trim().min(1).max(80).optional() })
            .safeParse(await req.json().catch(() => ({})));
          if (!body.success) return bad('nome inválido');
          const active = activeBoard();
          const { n } = db
            .query('SELECT COUNT(*) AS n FROM scores WHERE board_id = ?')
            .get(active) as { n: number };
          if (!n) return bad('o ranking atual está vazio: nada para arquivar');
          const name = uniqueName(
            body.data.name ?? `Ranking até ${new Date().toLocaleDateString('pt-BR')}`,
            active,
          );
          db.transaction(() => {
            db.query(
              `UPDATE boards SET name = ?, archived_at = datetime('now', 'localtime') WHERE id = ?`,
            ).run(name, active);
            db.run(`INSERT INTO boards (name) VALUES ('Ranking atual')`);
          })();
          return Response.json({ id: active, name }, { status: 201 });
        },
      },

      '/api/boards/import': {
        // Ranking antigo vira um board arquivado NOVO: nunca mistura com o atual nem com outro.
        POST: async (req) => {
          const text = await req.text();
          if (text.length > MAX_BOARD_FILE) return bad('arquivo grande demais (máx. 5 MB)', 413);
          let raw: unknown;
          try {
            raw = JSON.parse(text);
          } catch {
            return bad('o arquivo não é JSON');
          }
          const file = BoardFile.safeParse(raw);
          if (!file.success) return bad('o arquivo não é um ranking exportado pelo caraOkay');
          const { scores } = file.data;
          if (!scores.length) return bad('o ranking do arquivo está vazio');
          const sig = fingerprint(scores);
          const boards = db.query('SELECT id, name FROM boards').all() as {
            id: number;
            name: string;
          }[];
          const twin = boards.find(
            (b) => fingerprint(boardScores.all(b.id) as ArchivedRow[]) === sig,
          );
          if (twin) return bad(`esse ranking já está aqui, como “${twin.name}”`, 409);
          const name = uniqueName(file.data.board.name);
          const first = scores.map((s) => s.createdAt).sort()[0];
          const insert = db.query(
            `INSERT INTO scores (player, song_id, score, difficulty, mode, team, accuracy, goldens,
                                 streak, created_at, board_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          );
          const id = db.transaction(() => {
            const { id } = db
              .query(
                `INSERT INTO boards (name, created_at, archived_at)
                 VALUES (?, ?, datetime('now', 'localtime')) RETURNING id`,
              )
              .get(name, first ?? null) as { id: number };
            for (const s of scores) {
              insert.run(
                s.player,
                s.songId,
                s.score,
                s.difficulty,
                s.mode,
                s.team ?? null,
                s.accuracy ?? null,
                s.goldens,
                s.streak,
                s.createdAt,
                id,
              );
            }
            return id;
          })();
          return Response.json({ id, name, scores: scores.length }, { status: 201 });
        },
      },

      '/api/*': () => bad('rota não encontrada', 404),
    },

    // Build de produção (SPA): arquivo do dist/ ou index.html.
    async fetch(req) {
      const { pathname } = new URL(req.url);
      const file = Bun.file(join(DIST, pathname.replace(/\.\.+/g, '')));
      if (pathname !== '/' && (await file.exists())) return new Response(file);
      const index = Bun.file(join(DIST, 'index.html'));
      return (await index.exists())
        ? new Response(index)
        : new Response('Rode `make` (macOS) ou `start.cmd` (Windows).', { status: 404 });
    },
  });
}

if (import.meta.main) {
  const server = createServer();
  console.log(`caraOkay API em ${server.url}`);
}
