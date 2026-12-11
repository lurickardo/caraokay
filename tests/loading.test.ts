import { afterAll, expect, test } from 'bun:test';
import { chmodSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ytdlpProgress } from '../server/audio';
import { percentOf } from '../server/generate';
import { downloadProgress } from '../src/features/library/DownloadBar';
import { type Job, jobProgress } from '../src/features/separation/jobs';

// Loading honesto: % só existe quando algo foi medido (DESIGN.md § Loading).

const dir = mkdtempSync(join(tmpdir(), 'caraokay-loading-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test('ytdlpProgress lê bytes baixados / total (ou estimativa) e ignora o resto', () => {
  expect(ytdlpProgress('download:50 100 NA')).toBe(0.5);
  expect(ytdlpProgress('download:30 NA 60')).toBe(0.5);
  expect(ytdlpProgress('download:200 100 NA')).toBe(1);
  expect(ytdlpProgress('download:10 NA NA')).toBeNull();
  expect(ytdlpProgress('[youtube] Extracting URL')).toBeNull();
});

test('percentOf lê a barra do tqdm', () => {
  expect(percentOf('Transcribing:  45%|████▌     | 9/20 [00:03<00:04]')).toBe(0.45);
  expect(percentOf('100%|██████████| 20/20')).toBe(1);
  expect(percentOf('Loading whisper model')).toBeNull();
});

test('downloadProgress: sem medida fica no início da etapa; com medida anda dentro dela', () => {
  const from = downloadProgress({ stage: 'transcribe', kind: 'generate' });
  const to = downloadProgress({ stage: 'transcribe', kind: 'generate', p: 1 });
  const mid = downloadProgress({ stage: 'transcribe', kind: 'generate', p: 0.5 });
  expect(from).toBeCloseTo(0.3);
  expect(to).toBeCloseTo(0.78);
  expect(mid).toBeCloseTo((from + to) / 2);
  expect(downloadProgress({ stage: 'transcribe', kind: 'generate', p: 9 })).toBeCloseTo(to);
});

test('jobProgress é monotônico pelas etapas do job', () => {
  const order: Job[] = [
    { stage: 'queued' },
    { stage: 'audio', p: 0.5 },
    { stage: 'load', p: 1 },
    { stage: 'decode' },
    { stage: 'prepare' },
    { stage: 'model', p: 1 },
    { stage: 'separate', p: 0 },
    { stage: 'separate', p: 1 },
    { stage: 'store', p: 1 },
    { stage: 'encode' },
    { stage: 'done' },
  ];
  const ps = order.map(jobProgress);
  expect(ps).toEqual([...ps].sort((a, b) => a - b));
  expect(ps.at(-1)).toBe(1);
});

// Script #!/bin/sh: não roda no Windows (lá o CI cobre o resto).
const posixTest = test.skipIf(process.platform === 'win32');

posixTest('fetchOriginal repassa o progresso real do yt-dlp', async () => {
  const bin = join(dir, 'fake-ytdlp.sh');
  await Bun.write(
    bin,
    `#!/bin/sh
out=""
while [ $# -gt 0 ]; do
  if [ "$1" = "-o" ]; then out="$2"; fi
  shift
done
echo "download:25 100 NA"
echo "download:100 100 NA"
touch "$(echo "$out" | sed 's/%(ext)s/m4a/')"
`,
  );
  chmodSync(bin, 0o755);
  process.env.YTDLP_BIN = bin;
  const { fetchOriginal } = await import(`../server/audio?loading=${Date.now()}`);
  const seen: number[] = [];
  await fetchOriginal(join(dir, 'audio'), 'musica', 'xxxxxxxxxxx', (p: number) => seen.push(p));
  delete process.env.YTDLP_BIN;
  expect(seen).toEqual([0.25, 1]);
});
