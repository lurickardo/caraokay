import { afterAll, expect, test } from 'bun:test';
import { rmSync } from 'node:fs';
import { createServer, openDb } from '../server/index';

const server = createServer(openDb(':memory:'), 0);
const api = (path: string, init?: RequestInit) => fetch(new URL(path, server.url), init);
const json = (body: unknown) => ({
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});
afterAll(() => server.stop(true));

test('lista músicas do catálogo com videoId', async () => {
  const songs = (await (await api('/api/songs')).json()) as { id: string; videoId: string }[];
  expect(songs.length).toBeGreaterThan(0);
  expect(songs.every((s) => s.videoId.length === 11)).toBe(true);
});

test('busca música e salva offset', async () => {
  const id = 'wham-last-christmas';
  expect(((await (await api(`/api/songs/${id}`)).json()) as { offsetMs: number }).offsetMs).toBe(0);
  const put = await api(`/api/songs/${id}/offset`, { ...json({ offsetMs: -120 }), method: 'PUT' });
  expect(put.status).toBe(200);
  const got = (await (await api(`/api/songs/${id}`)).json()) as { txt: string; offsetMs: number };
  expect(got.offsetMs).toBe(-120);
  expect(got.txt).toContain('#TITLE:Last Christmas');
});

test('rejeita path traversal e id inexistente', async () => {
  expect((await api('/api/songs/..%2Fpackage')).status).toBe(404);
  expect((await api('/api/songs/nao-existe')).status).toBe(404);
});

test('salva pontuação, devolve posição e ranking ordena', async () => {
  const post = (player: string, score: number) =>
    api('/api/scores', json({ player, songId: 'wham-last-christmas', score, difficulty: 'easy' }));
  expect((await post('Ana', 7000)).status).toBe(201);
  const res = (await (await post('Beto', 9100)).json()) as { rankToday: number };
  expect(res.rankToday).toBe(1);
  const third = (await (await post('Caio', 8000)).json()) as { rankToday: number };
  expect(third.rankToday).toBe(2);
  const rows = (await (await api('/api/ranking')).json()) as { player: string }[];
  expect(rows.map((r) => r.player)).toEqual(['Beto', 'Caio', 'Ana']);
  const bySong = (await (await api('/api/ranking?songId=wham-last-christmas')).json()) as unknown[];
  expect(bySong).toHaveLength(3);
});

test('valida payload de pontuação', async () => {
  const r = await api('/api/scores', json({ player: '', songId: 'x', score: 99999 }));
  expect(r.status).toBe(400);
});

test('noite: nota da noite é a melhor de cada um, agregados para prêmios', async () => {
  const db = openDb(':memory:');
  const s = createServer(db, 0);
  const add = (player: string, score: number, extra: object = {}, ago = '0 hours') =>
    db
      .query(
        `INSERT INTO scores (player, song_id, score, difficulty, goldens, streak, accuracy, created_at)
         VALUES (?, 'x', ?, 'easy', ?, ?, ?, datetime('now', 'localtime', ?))`,
      )
      .run(
        player,
        score,
        (extra as { goldens?: number }).goldens ?? 0,
        (extra as { streak?: number }).streak ?? 0,
        (extra as { accuracy?: number }).accuracy ?? 0.5,
        `-${ago}`,
      );
  add('Ana', 6000, { goldens: 3 });
  add('ana', 8000, { streak: 4 });
  add('Beto', 7000, { accuracy: 0.9 });
  add('Velho', 9999, {}, '30 hours'); // outra noite
  const night = (await (await fetch(new URL('/api/night', s.url))).json()) as {
    players: { player: string; best: number; songs: number; goldens: number; streak: number }[];
    performances: { id: number }[];
  };
  expect(night.players.map((p) => [p.best, p.songs])).toEqual([
    [8000, 2],
    [7000, 1],
  ]);
  expect(night.players[0]!.goldens).toBe(3);
  expect(night.players[0]!.streak).toBe(4);
  expect(night.performances).toHaveLength(3);
  s.stop(true);
});

test('remove nota de teste', async () => {
  const post = await api(
    '/api/scores',
    json({ player: 'Teste', songId: 'wham-last-christmas', score: 10, difficulty: 'easy' }),
  );
  const { id } = (await post.json()) as { id: number };
  expect((await api(`/api/scores/${id}`, { method: 'DELETE' })).status).toBe(204);
  expect((await api(`/api/scores/${id}`, { method: 'DELETE' })).status).toBe(404);
});

test('áudio: rotas validam id e WAV', async () => {
  expect((await api('/api/songs/nao-existe/instrumental')).status).toBe(404);
  const put = await api('/api/songs/wham-last-christmas/instrumental', {
    method: 'PUT',
    body: 'nada disso é WAV',
  });
  expect(put.status).toBe(400);
  expect((await api('/api/songs/nao-existe/audio', { method: 'POST' })).status).toBe(404);
});

test('rankings: zerar arquiva, export → import cria board novo, reimport recusa', async () => {
  const db = openDb(':memory:');
  const s = createServer(db, 0);
  const call = (path: string, init?: RequestInit) => fetch(new URL(path, s.url), init);
  const post = (player: string, score: number) =>
    call('/api/scores', json({ player, songId: 'x', score, difficulty: 'easy' }));
  await post('Ana', 9000);
  await post('Beto', 8000);

  expect((await call('/api/boards/rotate', json({}))).status).toBe(201);
  // Atual zerado: hoje não tem ninguém, nota nova cai no board novo.
  expect(await (await call('/api/ranking')).json()).toEqual([]);
  await post('Caio', 7000);
  expect(((await (await call('/api/ranking')).json()) as unknown[]).length).toBe(1);
  // Zerar de novo com o atual só com Caio funciona; vazio não.
  type Board = { id: number; name: string; archivedAt: string | null; scores: number };
  let boards = (await (await call('/api/boards')).json()) as Board[];
  expect(boards[0]).toMatchObject({ archivedAt: null, scores: 1 });
  const old = boards.find((b) => b.scores === 2)!;
  expect(old.archivedAt).not.toBeNull();
  const archived = (await (await call(`/api/ranking?board=${old.id}`)).json()) as {
    player: string;
  }[];
  expect(archived.map((r) => r.player)).toEqual(['Ana', 'Beto']);

  const res = await call(`/api/boards/${old.id}/export`);
  expect(res.headers.get('content-disposition')).toContain('attachment');
  const file = await res.text();
  // Mesmo conteúdo já existe (é o próprio board arquivado): recusa.
  expect((await call('/api/boards/import', { method: 'POST', body: file })).status).toBe(409);

  // Num banco novo (próximo ano), entra como board arquivado separado.
  const db2 = openDb(':memory:');
  const s2 = createServer(db2, 0);
  const call2 = (path: string, init?: RequestInit) => fetch(new URL(path, s2.url), init);
  const imp = await call2('/api/boards/import', { method: 'POST', body: file });
  expect(imp.status).toBe(201);
  const { id } = (await imp.json()) as { id: number };
  const back = (await (await call2(`/api/ranking?board=${id}`)).json()) as { score: number }[];
  expect(back.map((r) => r.score)).toEqual([9000, 8000]);
  expect(await (await call2('/api/ranking')).json()).toEqual([]); // atual intocado
  expect((await call2('/api/boards/import', { method: 'POST', body: file })).status).toBe(409);
  expect((await call2('/api/boards/import', { method: 'POST', body: '{"x":1}' })).status).toBe(400);
  expect((await call2('/api/boards/rotate', json({}))).status).toBe(400); // atual vazio
  boards = (await (await call2('/api/boards')).json()) as Board[];
  expect(boards).toHaveLength(2);
  s.stop(true);
  s2.stop(true);
});

test('ranking por período usa a data da noite', async () => {
  const db = openDb(':memory:');
  const s = createServer(db, 0);
  const add = (player: string, at: string) =>
    db
      .query(
        `INSERT INTO scores (player, song_id, score, difficulty, created_at) VALUES (?, 'x', 5000, 'easy', ?)`,
      )
      .run(player, at);
  add('Virada', '2026-01-01 01:00:00'); // noite de 31/12
  add('Natal', '2025-12-24 22:00:00');
  const get = async (q: string) =>
    ((await (await fetch(new URL(`/api/ranking?${q}`, s.url))).json()) as { player: string }[]).map(
      (r) => r.player,
    );
  expect(await get('from=2025-12-31&to=2025-12-31')).toEqual(['Virada']);
  expect((await get('from=2025-12-01&scope=all')).sort()).toEqual(['Natal', 'Virada']);
  expect((await fetch(new URL('/api/ranking?from=31/12', s.url))).status).toBe(400);
  s.stop(true);
});

test('upload de .txt: valida link e partitura, grava com o vídeo escolhido', async () => {
  const send = (txt: string, videoId: string) => {
    const form = new FormData();
    form.set('file', new Blob([txt]), 'x.txt');
    form.set('videoId', videoId);
    return api('/api/songs/upload', { method: 'POST', body: form });
  };
  const ok = '#TITLE:Upload\n#ARTIST:E2E\n#VIDEO:x.mp4\n#BPM:300\n#GAP:0\n: 0 4 5 a\nE\n';
  expect((await send(ok, 'curto')).status).toBe(400);
  expect((await send('lixo', 'zzzzzzzzzzz')).status).toBe(400);
  const res = await send(ok, 'zzzzzzzzzzz');
  expect(res.status).toBe(201);
  expect(((await res.json()) as { id: string; videoId: string }).videoId).toBe('zzzzzzzzzzz');
  rmSync('songs/up-zzzzzzzzzzz.txt');
});
