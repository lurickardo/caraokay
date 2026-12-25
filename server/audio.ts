import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { command } from './tools';

// Trilha sem voz: o servidor só busca o áudio original (yt-dlp) e guarda o instrumental que o
// navegador separou (ffmpeg → AAC). A separação em si roda no navegador (WebGPU).
// Uso pessoal: baixar áudio do YouTube contraria os termos dele.

// yt-dlp/ffmpeg baixados por `make`/`start.cmd` (scripts/run.ts) ficam em tools/bin e ganham do
// sistema. Bun.spawn só acha binário de PATH mudado em runtime se receber `env` (por isso o env abaixo);
// filhos (UltraSinger chama ffmpeg) herdam este PATH.
process.env.PATH = [join(import.meta.dir, '..', 'tools', 'bin'), process.env.PATH].join(delimiter);

const YTDLP = process.env.YTDLP_BIN ?? 'yt-dlp';
const FFMPEG = process.env.FFMPEG_BIN ?? 'ffmpeg';
const modelUrl = () =>
  process.env.MODEL_URL ??
  'https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx';

/** Arquivo com suporte a Range: o `<audio>` precisa para pular para o início da música. */
export function fileResponse(req: Request, path: string): Response {
  const file = Bun.file(path);
  const m = req.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/);
  const headers = { 'accept-ranges': 'bytes', 'content-type': file.type };
  if (!m || (!m[1] && !m[2])) return new Response(file, { headers });
  const size = file.size;
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
  }
  return new Response(file.slice(start, end + 1), {
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${size}` },
  });
}

/** Lê um stream linha a linha (`\r` e `\n`: as barras do tqdm usam `\r`). */
export async function eachLine(stream: ReadableStream<Uint8Array>, onLine: (line: string) => void) {
  const reader = (stream as ReadableStream<BufferSource>)
    .pipeThrough(new TextDecoderStream())
    .getReader();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const parts = buffer.split(/\r|\n/);
    buffer = parts.pop() ?? '';
    for (const p of parts) onLine(p);
  }
  if (buffer) onLine(buffer);
}

/** Linha do `--progress-template` do yt-dlp → fração 0..1 baixada, ou null se ainda sem total. */
export function ytdlpProgress(line: string): number | null {
  const m = line.match(/^download:(\S+) (\S+) (\S+)$/);
  if (!m) return null;
  const [done, total, estimate] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const size = total || estimate; // "NA" vira NaN, que é falso
  return size > 0 ? Math.min(1, done / size) : null;
}

async function run(cmd: string[], what: string, onOut?: (line: string) => void) {
  let proc: ReturnType<typeof Bun.spawn>;
  try {
    proc = Bun.spawn(cmd, { env: process.env, stdout: onOut ? 'pipe' : 'ignore', stderr: 'pipe' });
  } catch {
    throw new Error(`${what} não está instalado; rode make (macOS) ou start.cmd (Windows) de novo`);
  }
  if (onOut) void eachLine(proc.stdout as ReadableStream<Uint8Array>, onOut);
  const err = await new Response(proc.stderr as ReadableStream).text();
  if ((await proc.exited) !== 0) {
    const last = err.trim().split('\n').at(-1) ?? '';
    throw new Error(`${what} falhou: ${last.replace(/^ERROR:\s*/, '').slice(0, 200)}`);
  }
}

/** Arquivo do áudio original já baixado (qualquer extensão que o yt-dlp escolheu), ou null. */
export function originalPath(dir: string, id: string): string | null {
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).find((n) => n.startsWith(`${id}.`) && !n.endsWith('.part'));
  return f ? join(dir, f) : null;
}

/** `onProgress` recebe o progresso real do download (0..1), vindo do próprio yt-dlp. */
export async function fetchOriginal(
  dir: string,
  id: string,
  videoId: string,
  onProgress?: (p: number) => void,
): Promise<string> {
  const have = originalPath(dir, id);
  if (have) return have;
  mkdirSync(dir, { recursive: true });
  const fixture = process.env.AUDIO_FIXTURE;
  if (fixture) {
    copyFileSync(fixture, join(dir, `${id}.m4a`));
    onProgress?.(1);
  } else {
    await run(
      [
        ...command(YTDLP),
        '-q',
        '--progress',
        '--newline',
        '--progress-template',
        // 1º `download:` é o tipo (a quem vale o template); o 2º sai na linha, que ytdlpProgress lê.
        'download:download:%(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s',
        '--no-warnings',
        '--no-playlist',
        // YouTube exige um runtime JS; o deno (padrão) quase nunca existe, o Bun sempre.
        '--js-runtimes',
        `bun:${process.execPath}`,
        '-f',
        'bestaudio[ext=m4a]/bestaudio',
        '-o',
        join(dir, `${id}.%(ext)s`),
        `https://www.youtube.com/watch?v=${videoId}`,
      ],
      'yt-dlp',
      (line) => {
        const p = ytdlpProgress(line.trim());
        if (p !== null) onProgress?.(p);
      },
    );
  }
  const got = originalPath(dir, id);
  if (!got) throw new Error('yt-dlp terminou sem gerar o áudio');
  return got;
}

/** Duração do áudio em segundos (ffprobe, vem com o ffmpeg); null se não der para ler. */
export function audioSeconds(path: string): number | null {
  let r: ReturnType<typeof Bun.spawnSync>;
  try {
    r = Bun.spawnSync(
      [
        process.env.FFPROBE_BIN ?? 'ffprobe',
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'csv=p=0',
        path,
      ],
      { env: process.env, stderr: 'ignore' },
    );
  } catch {
    return null; // ffprobe ausente: busca a letra sem duração
  }
  const s = Number(r.stdout?.toString().trim());
  return r.exitCode === 0 && s > 0 ? s : null;
}

/** WAV do navegador → AAC 192k em `<stems>/<id>.m4a` (escrita atômica); apaga o original. */
export async function storeInstrumental(
  stemsDir: string,
  audioDir: string,
  id: string,
  wav: ArrayBuffer,
) {
  mkdirSync(stemsDir, { recursive: true });
  const tmpWav = join(tmpdir(), `caraokay-${id}-${Date.now()}.wav`);
  const tmpOut = join(stemsDir, `${id}.tmp.m4a`);
  await Bun.write(tmpWav, wav);
  try {
    await run(
      [FFMPEG, '-y', '-loglevel', 'error', '-i', tmpWav, '-c:a', 'aac', '-b:a', '192k', tmpOut],
      'ffmpeg',
    );
    renameSync(tmpOut, join(stemsDir, `${id}.m4a`));
  } finally {
    rmSync(tmpWav, { force: true });
    rmSync(tmpOut, { force: true });
  }
  const orig = originalPath(audioDir, id);
  if (orig) rmSync(orig, { force: true });
}

/**
 * Modelo de separação (~180 MB) servido do disco. Primeira vez: baixa do Hugging Face e repassa
 * ao navegador enquanto grava (tee), com Content-Length para a barra de progresso.
 */
export async function modelResponse(path: string): Promise<Response> {
  if (existsSync(path)) return new Response(Bun.file(path));
  const up = await fetch(modelUrl()).catch(() => null);
  if (!up?.ok || !up.body) return Response.json({ error: 'modelo indisponível' }, { status: 502 });
  mkdirSync(join(path, '..'), { recursive: true });
  const [toDisk, toClient] = up.body.tee();
  const tmp = `${path}.${Date.now()}.part`;
  void (async () => {
    const w = Bun.file(tmp).writer();
    try {
      const r = toDisk.getReader();
      for (let c = await r.read(); !c.done; c = await r.read()) w.write(c.value);
      await w.end();
      renameSync(tmp, path);
    } catch {
      rmSync(tmp, { force: true });
    }
  })();
  const len = up.headers.get('content-length');
  return new Response(toClient, { headers: len ? { 'content-length': len } : {} });
}
