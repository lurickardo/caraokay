import { afterAll, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  fetchOriginal,
  fileResponse,
  modelResponse,
  originalPath,
  storeInstrumental,
} from '../server/audio';
import { encodeWav } from '../src/features/separation/wav';

const dir = mkdtempSync(join(tmpdir(), 'caraokay-audio-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const tone = () => {
  const n = 44100;
  const l = new Float32Array(n).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / 44100));
  return encodeWav(l, l.slice(), 44100);
};

test('encodeWav gera WAV PCM 16-bit estéreo válido', () => {
  const wav = new Uint8Array(
    encodeWav(new Float32Array([0, 1, -1]), new Float32Array([0.5, 2, -2]), 44100),
  );
  const v = new DataView(wav.buffer);
  expect(new TextDecoder().decode(wav.slice(0, 4))).toBe('RIFF');
  expect(v.getUint16(22, true)).toBe(2);
  expect(v.getUint32(24, true)).toBe(44100);
  expect(v.getUint32(40, true)).toBe(3 * 4);
  expect(v.getInt16(48, true)).toBe(32767); // L[1] = 1
  expect(v.getInt16(50, true)).toBe(32767); // R[1] = 2, saturado
  expect(v.getInt16(54, true)).toBe(-32767); // R[2] = -2, saturado
});

test('fetchOriginal usa fixture e não baixa de novo', async () => {
  const fixture = join(dir, 'fixture.wav');
  await Bun.write(fixture, tone());
  process.env.AUDIO_FIXTURE = fixture;
  const audio = join(dir, 'audio');
  const p = await fetchOriginal(audio, 'musica', 'xxxxxxxxxxx');
  expect(existsSync(p)).toBe(true);
  expect(originalPath(audio, 'musica')).toBe(p);
  delete process.env.AUDIO_FIXTURE;
});

test('fetchOriginal sem yt-dlp devolve erro legível', async () => {
  process.env.YTDLP_BIN = '/nao/existe/yt-dlp';
  const { fetchOriginal: f } = await import(`../server/audio?bin=${Date.now()}`);
  await expect(f(join(dir, 'x'), 'y', 'zzzzzzzzzzz')).rejects.toThrow(/yt-dlp/);
  delete process.env.YTDLP_BIN;
});

test('storeInstrumental converte para m4a com ffmpeg e apaga o original', async () => {
  const audio = join(dir, 'audio');
  const stems = join(dir, 'stems');
  await storeInstrumental(stems, audio, 'musica', tone());
  const out = join(stems, 'musica.m4a');
  expect(existsSync(out)).toBe(true);
  expect(readFileSync(out).subarray(4, 8).toString()).toBe('ftyp');
  expect(originalPath(audio, 'musica')).toBeNull();
});

test('modelo: baixa uma vez, repassa com tamanho e depois serve do disco', async () => {
  const up = Bun.serve({ port: 0, fetch: () => new Response('MODELO') });
  process.env.MODEL_URL = `${up.url}m.onnx`;
  const path = join(dir, 'models', 'm.onnx');
  const first = await modelResponse(path);
  expect(first.headers.get('content-length')).toBe('6');
  expect(await first.text()).toBe('MODELO');
  for (let i = 0; i < 50 && !existsSync(path); i++) await Bun.sleep(10);
  up.stop(true);
  expect(await (await modelResponse(path)).text()).toBe('MODELO');
  delete process.env.MODEL_URL;
});

test('fileResponse atende Range (206) e arquivo inteiro', async () => {
  const path = join(dir, 'range.bin');
  await Bun.write(path, '0123456789');
  const get = (range?: string) =>
    fileResponse(new Request('http://x/', { headers: range ? { range } : {} }), path);
  const part = get('bytes=2-4');
  expect(part.status).toBe(206);
  expect(part.headers.get('content-range')).toBe('bytes 2-4/10');
  expect(await part.text()).toBe('234');
  expect(await get('bytes=7-').text()).toBe('789');
  expect(await get('bytes=-3').text()).toBe('789');
  expect(get('bytes=20-').status).toBe(416);
  const full = get();
  expect(full.headers.get('accept-ranges')).toBe('bytes');
  expect(await full.text()).toBe('0123456789');
});
