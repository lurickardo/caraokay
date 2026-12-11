import { afterAll, expect, test } from 'bun:test';
import { join } from 'node:path';
import { bareTitle, cleanLyrics, findLyrics, parseLrc } from '../server/lyrics';
import { checkFit, relineByLyrics } from '../server/songfile';

// Letra real do gerador: limpeza, LRC, escolha no LRCLIB (servidor falso), fallback lyrics.ovh,
// quebra de linha pela letra, conferência da partitura e a parte pura do alinhador (Python).

const hits: string[] = [];
const fake = Bun.serve({
  port: 0,
  fetch(req) {
    const url = new URL(req.url);
    hits.push(`${url.pathname}?${url.searchParams}`);
    if (url.pathname === '/api/get') return new Response('{}', { status: 404 });
    if (url.pathname === '/api/search') {
      if (!url.searchParams.get('q')?.includes('Evidências')) return Response.json([]);
      return Response.json([
        { instrumental: false, duration: 400, plainLyrics: 'versão ao vivo longa' },
        { instrumental: true, duration: 279, plainLyrics: null },
        {
          instrumental: false,
          duration: 281,
          plainLyrics: 'Quando eu digo\nque deixei de te amar',
        },
        { instrumental: false, duration: 286, syncedLyrics: '[00:10.00] outra' },
      ]);
    }
    if (url.pathname === '/v1/Coldplay/Yellow')
      return Response.json({
        lyrics: 'Paroles de la chanson Yellow par Coldplay\r\nLook at the stars',
      });
    return new Response('{}', { status: 404 });
  },
});
process.env.LRCLIB_URL = fake.url.origin;
process.env.LYRICSOVH_URL = fake.url.origin;
afterAll(() => fake.stop(true));

test('cleanLyrics tira marcações, backing vocal e linhas vazias', () => {
  expect(
    cleanLyrics(
      '[Refrão]\nQuando eu digo (quero ouvir mais, vai!)\n\n(uh uh)\n  É porque  eu te amo\n',
    ),
  ).toEqual([{ text: 'Quando eu digo' }, { text: 'É porque eu te amo' }]);
});

test('bareTitle tira participação e versão do título do vídeo', () => {
  expect(bareTitle('Evidências (Remastered 2020)')).toBe('Evidências');
  expect(bareTitle('Envolver ft. Fulano [Ao Vivo]')).toBe('Envolver');
});

test('parseLrc lê tempos (inclusive repetidos na mesma linha) e ordena', () => {
  expect(parseLrc('[ar:X]\n[00:12.50]Linha dois\n[00:01.00][01:00.00]Refrão\n[00:20.00]')).toEqual([
    { text: 'Refrão', t: 1 },
    { text: 'Linha dois', t: 12.5 },
    { text: 'Refrão', t: 60 },
  ]);
});

test('findLyrics: busca exata, depois a duração mais próxima; lyrics.ovh no fim', async () => {
  const found = await findLyrics('Chitãozinho', 'Evidências ft. Xororó', 280);
  expect(found).toEqual({
    source: 'lrclib',
    lines: [{ text: 'Quando eu digo' }, { text: 'que deixei de te amar' }],
  });
  expect(hits[0]).toBe(
    '/api/get?artist_name=Chit%C3%A3ozinho&track_name=Evid%C3%AAncias&duration=280',
  );
  expect(await findLyrics('Coldplay', 'Yellow', null)).toEqual({
    source: 'lyricsovh',
    lines: [{ text: 'Look at the stars' }],
  });
  expect(await findLyrics('Ninguém', 'Nada', 100)).toBeNull();
});

const TXT = [
  '#BPM:300',
  '#GAP:0',
  ': 0 2 0 Quan',
  ': 2 2 0 do ',
  ': 4 2 0 eu ',
  '- 6',
  ': 8 2 0 di',
  ': 10 2 0 go~ ',
  ': 12 2 0 ~ ',
  ': 16 2 0 que ',
  ': 18 2 0 dei',
  ': 20 2 0 xei ',
  'E',
].join('\n');

test('relineByLyrics quebra nas linhas da letra, não no silêncio', () => {
  const out = relineByLyrics(TXT, ['Quando eu digo', 'que deixei']);
  expect(out).toContain(': 12 2 0 ~ \n- 14\n: 16 2 0 que ');
  expect(out).not.toContain('- 6');
  expect(out.match(/^- /gm)?.length).toBe(1);
  // Sílaba perdida pelo gerador ("Qu" de "Quando") não arrasta as quebras seguintes.
  const lost = TXT.replace(': 0 2 0 Quan\n: 2 2 0 do ', ': 2 2 0 ando ');
  expect(relineByLyrics(lost, ['Quando eu digo', 'que deixei'])).toContain(
    ': 12 2 0 ~ \n- 14\n: 16 2 0 que ',
  );
  // Letra que não bate com as sílabas: deixa como veio.
  expect(relineByLyrics(TXT, ['outra letra bem diferente e maior'])).toBe(TXT);
});

test('checkFit reprova partitura que não dá para cantar', () => {
  expect(checkFit(TXT, 10).lines.length).toBe(2);
  expect(() => checkFit('#BPM:300\nE', 10)).toThrow('sem notas');
  expect(() => checkFit(TXT.replace(': 20 2', ': 2000 2'), 3)).toThrow('fim do áudio');
});

// python3 não existe com esse nome no Windows.
test.skipIf(process.platform === 'win32')(
  'alinhador (Python): conferência e trechos por linha',
  () => {
    const r = Bun.spawnSync([
      'python3',
      '-I',
      join(import.meta.dir, '..', 'server', 'lyrics_align.py'),
      '--selftest',
    ]);
    expect(r.stderr.toString()).toBe('');
    expect(r.stdout.toString().trim()).toBe('ok');
  },
);
