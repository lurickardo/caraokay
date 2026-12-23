import { expect, test } from 'bun:test';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { applyUpdate, installedVersion } from '../scripts/update';

const tree = (root: string, files: Record<string, string>) => {
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  }
};

test('atualização: troca código, mescla músicas, não toca dados nem launcher igual', () => {
  const app = mkdtempSync(join(tmpdir(), 'caraokay-app-'));
  const zip = mkdtempSync(join(tmpdir(), 'caraokay-zip-'));
  tree(app, {
    'src/velho.ts': 'apagado no repo',
    'src/main.ts': 'v1',
    'songs/abba.txt': 'v1',
    'songs/yt-gerada.txt': 'da festa',
    'data/karaoke.db': 'ranking',
    'tools/bin/yt-dlp': 'bin',
    '.env': 'USDB_USER=x',
    'start.cmd': 'igual',
    'README.md': 'v1',
  });
  tree(zip, {
    'src/main.ts': 'v2',
    'songs/abba.txt': 'v2',
    'start.cmd': 'igual',
    'README.md': 'v2',
  });
  const old = new Date(2020, 0, 1);
  utimesSync(join(app, 'start.cmd'), old, old);

  applyUpdate(zip, app);

  const read = (p: string) => readFileSync(join(app, p), 'utf8');
  expect(read('src/main.ts')).toBe('v2');
  expect(existsSync(join(app, 'src/velho.ts'))).toBe(false);
  expect(read('songs/abba.txt')).toBe('v2');
  expect(read('songs/yt-gerada.txt')).toBe('da festa');
  expect(read('data/karaoke.db')).toBe('ranking');
  expect(read('tools/bin/yt-dlp')).toBe('bin');
  expect(read('.env')).toBe('USDB_USER=x');
  expect(read('README.md')).toBe('v2');
  // O cmd lê o start.cmd em execução aos pedaços: arquivo igual não é reescrito.
  expect(statSync(join(app, 'start.cmd')).mtime.getFullYear()).toBe(2020);
});

test('versão instalada: só sha de verdade (no clone o export-subst não roda)', () => {
  const app = mkdtempSync(join(tmpdir(), 'caraokay-ver-'));
  tree(app, { 'scripts/version.txt': '$Format:%H$\n' });
  expect(installedVersion(app)).toBeNull();
  const sha = 'a'.repeat(40);
  tree(app, { 'scripts/version.txt': `${sha}\n` });
  expect(installedVersion(app)).toBe(sha);
});
