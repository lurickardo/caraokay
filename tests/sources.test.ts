import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseSong, youtubeId } from '../src/lib/ultrastar';
import { generateSong, LyricsReview } from '../server/generate';
import { ultrasingerReady } from '../server/ultrasinger';
import { decodeTxt, readySong, songMeta, withVideo } from '../server/songfile';

// Fontes novas de música: USDB (servidor falso), upload e gerador (UltraSinger falso).

const ROW = (id: number, artist: string, title: string, lang: string) =>
  `<tr class="list_tr1" data-songid="${id}" data-lastchange="1700000000" onclick="x">
<td></td><td onclick="y"><img src="data/cover/${id}.jpg" alt=""></td><td>${artist}</td>
<td><a href="?link=detail&id=${id}">${title}</a></td>
<td>Pop</td>
<td>2004</td>
<td></td>
<td>Nein</td>
<td>${lang}</td>
<td>alguém</td>
<td>★★★★</td>
<td>120</td></tr>`;

const SONG = (video: string) =>
  `#ARTIST:Ivete Sangalo\n#TITLE:Sorte Grande\n#VIDEO:${video}\n#VIDEOGAP:2.5\n#BPM:300\n#GAP:500\n: 0 4 5 Po&amp;\n: 4 4 7 lê\nE\n`;

let loggedIn = 0;
const usdb = Bun.serve({
  port: 0,
  async fetch(req) {
    const url = new URL(req.url);
    const cookie = req.headers.get('cookie') ?? '';
    if (url.pathname === '/' && req.method === 'POST') {
      const form = await req.formData();
      if (form.get('pass') !== 'certa') return new Response('Login or Password invalid');
      loggedIn++;
      return new Response('ok', { headers: { 'set-cookie': 'PHPSESSID=abc; path=/' } });
    }
    if (!cookie.includes('PHPSESSID=abc'))
      return new Response('You are not logged in. Login to use this function.');
    const link = url.searchParams.get('link');
    const id = url.searchParams.get('id');
    if (link === 'list') {
      const form = await req.formData();
      const rows = [];
      if (String(form.get('interpret')).toLowerCase().includes('ivete'))
        rows.push(
          ROW(10, 'Ivete Sangalo', 'Sorte Grande &amp; Cia', 'Portuguese'),
          ROW(11, 'Ivete Sangalo', 'Festa', 'Portuguese'),
        );
      return new Response(`<table>${rows.join('\n')}</table>`);
    }
    if (link === 'gettxt') {
      const video =
        id === '10'
          ? 'a=AAAAAAAAAAA,co=capa.jpg,v=VVVVVVVVVVV'
          : id === '11'
            ? 'video.mp4'
            : 'x.mp4';
      return new Response(`<form><textarea name="txt">${SONG(video)}</textarea></form>`);
    }
    if (link === 'detail') {
      return new Response(
        id === '11'
          ? '<iframe src="https://www.youtube.com/embed/CCCCCCCCCCC"></iframe>'
          : '<p>sem vídeo</p>',
      );
    }
    return new Response('404', { status: 404 });
  },
});
// LRCLIB falso: só conhece "MC Teteu - Jingle Bell" (letra sincronizada).
const lrclib = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/api/get' && url.searchParams.get('track_name') === 'Jingle Bell')
      return Response.json({
        instrumental: false,
        duration: 3,
        plainLyrics: 'Jingle bell\nJingle bell rock',
        syncedLyrics: '[00:01.00] Jingle bell\n[00:02.00] Jingle bell (uh) rock',
      });
    if (url.pathname === '/api/search') return Response.json([]);
    return new Response('{}', { status: 404 });
  },
});
process.env.LRCLIB_URL = lrclib.url.origin;
process.env.LYRICSOVH_URL = lrclib.url.origin;
afterAll(() => lrclib.stop(true));
process.env.USDB_BASE_URL = usdb.url.href;
process.env.USDB_USER = 'lu';
process.env.USDB_PASS = 'certa';
const LOGIN_FILE = join(mkdtempSync(join(tmpdir(), 'caraokay-usdb-login-')), 'usdb.json');
process.env.USDB_LOGIN_FILE = LOGIN_FILE;
const { importUsdb, saveUsdbLogin, searchUsdb, UsdbLoginError, videoFromTags } = await import(
  '../server/usdb'
);
afterAll(() => usdb.stop(true));

test('youtubeId reconhece formatos de link', () => {
  for (const url of [
    'https://www.youtube.com/watch?v=WsRiktf0YP4',
    'youtube.com/watch?feature=x&v=WsRiktf0YP4',
    'https://youtu.be/WsRiktf0YP4?t=3',
    'https://youtube.com/shorts/WsRiktf0YP4',
    'https://m.youtube.com/watch?v=WsRiktf0YP4&list=abc',
  ])
    expect(youtubeId(url)).toBe('WsRiktf0YP4');
  expect(youtubeId('mc teteu')).toBeNull();
  expect(youtubeId('https://youtu.be/curto')).toBeNull();
});

test('decodeTxt aceita latin-1 e withVideo troca vídeo e tira VIDEOGAP', () => {
  expect(decodeTxt(new Uint8Array([0x63, 0xe7, 0xe3, 0x6f]))).toBe('cção');
  expect(decodeTxt(new TextEncoder().encode('﻿canção'))).toBe('canção');
  const out = withVideo(
    '#TITLE:X\r\n#VIDEO:x.mp4\r\n#VIDEOGAP:3\r\n#BPM:1\r\n: 0 1 0 a\r\nE',
    'WsRiktf0YP4',
  );
  expect(out).toBe('#TITLE:X\n#BPM:1\n#VIDEO:v=WsRiktf0YP4\n: 0 1 0 a\nE');
  expect(() => readySong('#TITLE:X\n#BPM:300\nE', 'WsRiktf0YP4')).toThrow('não tem notas');
});

test('USDB: login da tela só é guardado se o site aceitar', async () => {
  await expect(saveUsdbLogin('lu', 'errada')).rejects.toBeInstanceOf(UsdbLoginError);
  expect(existsSync(LOGIN_FILE)).toBe(false);
  expect(process.env.USDB_PASS).toBe('certa'); // o login anterior continua valendo
  await saveUsdbLogin('lu', 'certa');
  expect(JSON.parse(readFileSync(LOGIN_FILE, 'utf8'))).toEqual({ user: 'lu', pass: 'certa' });
});

test('USDB: vídeo do a= antes do v=', () => {
  expect(videoFromTags('#VIDEO:a=AAAAAAAAAAA,v=VVVVVVVVVVV')).toBe('AAAAAAAAAAA');
  expect(videoFromTags('#VIDEO:v=VVVVVVVVVVV,co=x.jpg')).toBe('VVVVVVVVVVV');
  expect(videoFromTags('#VIDEO:a=https://site/x,v=VVVVVVVVVVVlongo')).toBeNull();
});

test('USDB: login, busca por artista e "artista título", cache', async () => {
  const hits = await searchUsdb('ivete');
  expect(hits.map((h) => [h.id, h.title, h.language[0]])).toEqual([
    ['usdb-10', 'Sorte Grande & Cia', 'Portuguese'],
    ['usdb-11', 'Festa', 'Portuguese'],
  ]);
  expect(hits[0]?.cover).toBe(`${usdb.url.href}data/cover/10.jpg`);
  expect((await searchUsdb('ivete festa')).length).toBe(2); // interpret=ivete, title=festa
  expect(await searchUsdb('iv')).toEqual([]);
  expect(loggedIn).toBe(1);
});

test('USDB: import grava UTF-8, vídeo certo e sem VIDEOGAP', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'caraokay-usdb-'));
  const stages: string[] = [];
  const path = await importUsdb('usdb-10', dir, (s) => stages.push(s));
  expect(stages).toEqual(['download', 'validate', 'save']);
  const txt = readFileSync(path, 'utf8');
  expect(txt).toContain('#VIDEO:v=AAAAAAAAAAA');
  expect(txt).not.toContain('VIDEOGAP');
  expect(parseSong(txt).lines[0]?.notes[0]?.syllable).toBe('Po&');
  // Sem tag de vídeo: pega o YouTube dos comentários.
  expect(readFileSync(await importUsdb('usdb-11', dir), 'utf8')).toContain('#VIDEO:v=CCCCCCCCCCC');
  await expect(importUsdb('usdb-12', dir)).rejects.toThrow('não tem vídeo');
});

// Script UltraSinger falso por shebang: não roda no Windows (lá o CI cobre o resto).
const posixTest = test.skipIf(process.platform === 'win32');

posixTest('gerador: etapas reais em ordem, salva .txt com o vídeo; erro traz a causa', async () => {
  process.env.ULTRASINGER_BIN = join(import.meta.dir, 'fixtures', 'fake-ultrasinger.ts');
  const dir = mkdtempSync(join(tmpdir(), 'caraokay-gen-'));
  const stages: string[] = [];
  process.env.AUDIO_FIXTURE = join(import.meta.dir, 'fixtures', 'stems', 'e2e-la.m4a');
  const dirs = { songsDir: dir, toolDir: '/nao/existe', audioDir: join(dir, 'audio') };
  const meta = { ARTIST: 'MC Teteu', TITLE: 'Jingle Bell' };
  const path = await generateSong('WsRiktf0YP4', dirs, meta, (s) => {
    // Eventos com progresso (`p`) repetem a etapa: aqui só importa a ordem das etapas.
    if (stages.at(-1) !== s) stages.push(s);
  });
  expect(stages).toEqual([
    'download',
    'lyrics',
    'separate',
    'transcribe',
    'pitch',
    'write',
    'save',
  ]);
  expect(path).toBe(join(dir, 'yt-WsRiktf0YP4.txt'));
  const txt = readFileSync(path, 'utf8');
  const song = parseSong(txt);
  // Letra do LRCLIB (sem o "(uh)" do backing vocal), quebrada nas linhas dela.
  expect(txt).toContain('#X-LYRICS:lrclib 90%');
  expect(song.lines.map((l) => l.notes.map((n) => n.syllable.trim()).join(' '))).toEqual([
    'Jingle bell',
    'Jingle bell rock',
  ]);
  expect([song.videoId, song.startSec, song.artist, song.title]).toEqual([
    'WsRiktf0YP4',
    0,
    'MC Teteu',
    'Jingle Bell',
  ]);
  // Áudio baixado fica para a trilha sem voz.
  expect(existsSync(join(dir, 'audio', 'yt-WsRiktf0YP4.m4a'))).toBe(true);

  // Duas gerações em paralelo; a terceira (acima de ULTRASINGER_MAX) é recusada com motivo.
  const [a, b, c] = await Promise.allSettled(
    ['ccccccccccc', 'ddddddddddd', 'eeeeeeeeeee'].map((v) =>
      generateSong(v, dirs, null, undefined, { mode: 'whisper' }),
    ),
  );
  expect([a?.status, b?.status, c?.status]).toEqual(['fulfilled', 'fulfilled', 'rejected']);
  expect(String((c as PromiseRejectedResult).reason)).toContain('2 músicas sendo geradas');

  // Pendurou depois de escrever o .txt: encerra e usa a partitura.
  process.env.FAKE_ULTRASINGER_HANG = '1';
  process.env.ULTRASINGER_AFTER_WRITE_MS = '300';
  const hung = await generateSong('aaaaaaaaaaa', dirs, null, undefined, { mode: 'whisper' });
  const whisperTxt = readFileSync(hung, 'utf8');
  expect(parseSong(whisperTxt).videoId).toBe('aaaaaaaaaaa');
  expect(whisperTxt).toContain('#X-LYRICS:whisper');
  expect(whisperTxt).toContain(': 12 1 5 bell'); // nota de 0 beat vira 1
  // Nada de log por tempo demais: erro claro em vez de fila presa.
  process.env.ULTRASINGER_AFTER_WRITE_MS = '60000';
  process.env.ULTRASINGER_IDLE_MS = '300';
  process.env.FAKE_ULTRASINGER_STALL = '1';
  await expect(
    generateSong('bbbbbbbbbbb', dirs, null, undefined, { mode: 'whisper' }),
  ).rejects.toThrow('parou de responder');
  delete process.env.FAKE_ULTRASINGER_STALL;
  delete process.env.FAKE_ULTRASINGER_HANG;
  delete process.env.ULTRASINGER_AFTER_WRITE_MS;
  delete process.env.ULTRASINGER_IDLE_MS;

  process.env.FAKE_ULTRASINGER_FAIL = '1';
  await expect(
    generateSong('mMo8DvW9DP8', dirs, null, undefined, { mode: 'whisper' }),
  ).rejects.toThrow('whisper crashed');
  expect(existsSync(join(dir, 'yt-mMo8DvW9DP8.txt'))).toBe(false);
  delete process.env.FAKE_ULTRASINGER_FAIL;

  // Letra: não achou → conferência antes de rodar o gerador; colada que não bate → conferência
  // com a nota; "usar mesmo assim" grava; "Refazer letra" troca o arquivo existente.
  const review = (p: Promise<unknown>) =>
    p.then(
      () => null,
      (e) => (e instanceof LyricsReview ? e.report : Promise.reject(e)),
    );
  expect(await review(generateSong('fffffffffff', dirs, null))).toEqual({ found: false });
  process.env.FAKE_RATIO = '0.2';
  const pasted = { lyrics: 'outra música\n[Refrão]\nnada a ver' };
  expect(await review(generateSong('fffffffffff', dirs, null, undefined, pasted))).toEqual({
    found: true,
    source: 'colada',
    ratio: 0.2,
    heard: 'outra coisa',
  });
  expect(existsSync(join(dir, 'yt-fffffffffff.txt'))).toBe(false);
  const forced = await generateSong('fffffffffff', dirs, null, undefined, {
    ...pasted,
    mode: 'force',
  });
  expect(readFileSync(forced, 'utf8')).toContain('#X-LYRICS:colada 20%');
  delete process.env.FAKE_RATIO;
  await generateSong('fffffffffff', dirs, null, undefined, { lyrics: 'refeita', redo: true });
  expect(parseSong(readFileSync(forced, 'utf8')).lines[0]?.notes[0]?.syllable).toBe('refeita ');
  await expect(
    generateSong('fffffffffff', dirs, null, undefined, { lyrics: '[só tag]', redo: true }),
  ).rejects.toThrow('letra colada está vazia');
  // Cache do UltraSinger sai quando a música fica pronta.
  expect(existsSync(join(dir, 'gen-cache', 'yt-fffffffffff'))).toBe(false);
  delete process.env.ULTRASINGER_BIN;
  delete process.env.AUDIO_FIXTURE;
  // Sem gerador instalado: instala sozinho na 1ª geração (código já presente, uv falso sem rede).
  const toolDir = mkdtempSync(join(tmpdir(), 'caraokay-us-'));
  await Bun.write(join(toolDir, 'pyproject.toml'), '');
  process.env.UV_BIN = join(import.meta.dir, 'fixtures', 'fake-uv.ts');
  const setup: string[] = [];
  await expect(
    generateSong('mMo8DvW9DP8', { ...dirs, toolDir }, null, (s) => setup.push(s)),
  ).rejects.toThrow('instalação do gerador falhou: error: Failed to fetch: sem rede');
  expect(setup).toEqual(['setup-deps']);
  expect(ultrasingerReady(toolDir)).toBe(false);
  delete process.env.UV_BIN;
});

test('songMeta separa artista e título do vídeo', () => {
  expect(songMeta('Jingle Bell', 'MC Teteu - Topic')).toEqual({
    ARTIST: 'MC Teteu',
    TITLE: 'Jingle Bell',
  });
  expect(songMeta('MC Teteu - Dingo Bell (GR6 Explode) Perera DJ', 'GR6 EXPLODE')).toEqual({
    ARTIST: 'MC Teteu',
    TITLE: 'Dingo Bell (GR6 Explode) Perera DJ',
  });
  expect(songMeta('Anitta - Envolver (Clipe Oficial)', 'AnittaVEVO').TITLE).toBe('Envolver');
});
