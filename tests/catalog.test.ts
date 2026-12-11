import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Servidor fixture no lugar do jsDelivr: precisa existir antes de importar o módulo.
const fixture = Bun.serve({
  port: 0,
  fetch(req) {
    const path = new URL(req.url).pathname;
    if (path === '/index.json') {
      return Response.json([
        {
          id: 'wham-last-christmas',
          title: 'Last Christmas',
          artist: 'Wham!',
          video: 'E8gmARGvPlI',
          language: ['English'],
          year: '1984',
          shortId: 4696,
          duration: 279,
        },
        {
          id: 'legiao-urbana-pais-e-filhos',
          title: 'Pais e Filhos',
          artist: 'Legião Urbana',
          video: 'abcdefghijk',
          language: ['Portuguese'],
          year: '1989',
          shortId: 120,
          duration: 300,
        },
        { id: 'sem-video', title: 'X', artist: 'Y', video: '', shortId: 1 },
      ]);
    }
    if (path === '/wham-last-christmas.txt')
      return new Response(readFileSync('songs/wham-last-christmas.txt'));
    if (path === '/quebrada.txt') return new Response('lixo sem bpm');
    return new Response('404', { status: 404 });
  },
});
process.env.CATALOG_BASE_URL = fixture.url.href.replace(/\/$/, '');
const { importSong, loadCatalog, normalize, searchCatalog } = await import('../server/catalog');

const dir = mkdtempSync(join(tmpdir(), 'caraokay-'));
let entries: Awaited<ReturnType<typeof loadCatalog>>['entries'] = [];
beforeAll(async () => {
  const r = await loadCatalog(join(dir, 'catalog.json'));
  expect(r.source).toBe('remote');
  entries = r.entries;
});
afterAll(() => fixture.stop(true));

test('normalize tira acento, pontuação e caixa', () => {
  expect(normalize('Legião Urbana — Pais & Filhos!')).toBe('legiao urbana pais filhos');
});

describe('searchCatalog', () => {
  test('descarta entradas sem vídeo e cacheia em disco', () => {
    expect(entries.map((e) => e.id)).not.toContain('sem-video');
    expect(existsSync(join(dir, 'catalog.json'))).toBe(true);
  });
  test('acha sem acento e com termos fora de ordem', () => {
    expect(searchCatalog(entries, 'filhos legiao')[0]?.id).toBe('legiao-urbana-pais-e-filhos');
    expect(searchCatalog(entries, 'LAST christ')[0]?.id).toBe('wham-last-christmas');
  });
  test('código exato', () => {
    expect(searchCatalog(entries, '4696').map((e) => e.id)).toEqual(['wham-last-christmas']);
  });
  test('vazio e sem resultado', () => {
    expect(searchCatalog(entries, '   ')).toEqual([]);
    expect(searchCatalog(entries, 'zzzz')).toEqual([]);
  });
  test('título que começa com a busca vem antes', () => {
    const list = [
      ...entries,
      {
        ...entries[0]!,
        id: 'outro',
        title: 'Christmas Last',
        artist: 'A',
        search: normalize('A Christmas Last'),
      },
    ];
    expect(searchCatalog(list, 'christmas')[0]?.id).toBe('outro');
  });
});

describe('importSong', () => {
  test('baixa, valida e é idempotente, avisando as etapas reais', async () => {
    const stages: string[] = [];
    const p = await importSong('wham-last-christmas', dir, (s) => stages.push(s));
    expect(stages).toEqual(['download', 'validate', 'save']);
    expect(readFileSync(p, 'utf8')).toContain('#TITLE:Last Christmas');
    expect(await importSong('wham-last-christmas', dir)).toBe(p);
  });
  test('rejeita txt inválido sem gravar', async () => {
    await expect(importSong('quebrada', dir)).rejects.toThrow();
    expect(existsSync(join(dir, 'quebrada.txt'))).toBe(false);
  });
});
