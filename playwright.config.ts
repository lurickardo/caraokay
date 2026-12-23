import { cpSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig } from '@playwright/test';

// Mic falso do Chrome: senoide cantando a música de teste (toda em Lá 440 Hz).
// Fora de test-results/: o Playwright limpa essa pasta ao iniciar.
const E2E_SONGS = join(tmpdir(), 'caraokay-e2e-songs');
// Trilhas sem voz prontas (silêncio) para as músicas de teste: o modelo de 180 MB + WebGPU não
// rodam no e2e. `e2e-sem-trilha` fica sem, para provar que a música é bloqueada.
const E2E_STEMS = join(tmpdir(), 'caraokay-e2e-stems');
// Cópia das músicas/trilhas de teste (o e2e de download grava em SONGS_DIR). Em Node, não `rm`/`cp`:
// roda igual no Windows. Só no processo principal: os workers também carregam este arquivo.
if (!process.env.TEST_WORKER_INDEX) {
  for (const [from, to] of [
    ['tests/fixtures/songs', E2E_SONGS],
    ['tests/fixtures/stems', E2E_STEMS],
  ] as const) {
    rmSync(to, { recursive: true, force: true });
    cpSync(from, to, { recursive: true });
  }
}
const wav = (hz: number) => join(tmpdir(), `caraokay-${hz}.wav`);
function writeSineWav(path: string, hz: number, seconds: number, rate = 48000) {
  const n = rate * seconds;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVEfmt ', 8);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24);
  buf.writeUInt32LE(rate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    // Primeiro 1 s em silêncio (calibração do noise gate), depois o tom.
    const v = i < rate ? 0 : 0.4 * Math.sin((2 * Math.PI * hz * i) / rate);
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  writeFileSync(path, buf);
}
const fakeMic = (hz: number) => {
  writeSineWav(wav(hz), hz, 30);
  return {
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      `--use-file-for-fake-audio-capture=${wav(hz)}%noloop`,
      '--autoplay-policy=no-user-gesture-required',
      // Saída de áudio falsa: o relógio do AudioContext/<audio> anda sem depender da placa de
      // som do notebook (com o CoreAudio travado ele ficava parado e o mic nunca calibrava).
      '--disable-audio-output',
      // Tela do notebook apagada deixa a página "oculta" e o Chrome pausa mídia sem som em
      // segundo plano (a trilha de teste é silêncio). Na festa a aba está na TV, com som.
      '--disable-background-media-suspend',
    ],
  };
};

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  // Um Chrome por vez: em paralelo, iframe do YouTube + mic falso disputam CPU e ficam instáveis.
  workers: 1,
  use: {
    // Chrome instalado: evita baixar o Chromium do Playwright e toca vídeo do YouTube.
    channel: 'chrome',
    baseURL: 'http://localhost:3100',
  },
  projects: [
    {
      name: 'afinado',
      testMatch: /(sing|download|meter|party|ranking|game|loading|lyrics|usdb)\.e2e\.ts/,
      use: { launchOptions: fakeMic(440) },
    },
    { name: 'desafinado', testMatch: /off-key\.e2e\.ts/, use: { launchOptions: fakeMic(523.25) } },
    {
      // Mobile first: telas de escolha em 390 px (iPhone 12–15), sem rolagem lateral.
      name: 'celular',
      testMatch: /mobile\.e2e\.ts/,
      use: { viewport: { width: 390, height: 844 }, hasTouch: true, launchOptions: fakeMic(440) },
    },
  ],
  webServer: [
    {
      command: 'bun tests/fixtures/catalog-server.ts',
      url: 'http://127.0.0.1:3901/index.json',
      reuseExistingServer: false,
    },
    {
      command: 'bun run build && bun server/index.ts',
      url: 'http://127.0.0.1:3100/api/songs',
      env: {
        PORT: '3100',
        SONGS_DIR: E2E_SONGS,
        STEMS_DIR: E2E_STEMS,
        AUDIO_DIR: join(tmpdir(), 'caraokay-e2e-audio'),
        AUDIO_FIXTURE: join(process.cwd(), 'tests/fixtures/stems/e2e-la.m4a'),
        // Modelo inexistente: a separação falha de propósito (música sem trilha fica bloqueada).
        MODEL_URL: 'http://127.0.0.1:3901/nao-existe.onnx',
        MODEL_PATH: join(tmpdir(), 'caraokay-e2e-sem-modelo.onnx'),
        DB_PATH: ':memory:',
        CATALOG_BASE_URL: 'http://127.0.0.1:3901',
        // Login do USDB já feito (o portão da 1ª vez tem e2e próprio em usdb.e2e.ts).
        USDB_BASE_URL: 'http://127.0.0.1:3901/usdb/',
        USDB_USER: 'e2e',
        USDB_PASS: 'certa',
        USDB_LOGIN_FILE: join(tmpdir(), `caraokay-e2e-usdb-${Date.now()}.json`),
        CATALOG_CACHE: join(tmpdir(), `caraokay-e2e-catalog-${Date.now()}.json`),
      },
      reuseExistingServer: false,
    },
  ],
});
