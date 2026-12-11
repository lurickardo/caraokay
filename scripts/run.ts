// Um comando para macOS, Windows e Linux: `make` / `start.cmd` chamam este arquivo.
//   bun scripts/run.ts [start|dev|setup|gerador]
// setup: dependências do Bun + yt-dlp/ffmpeg/ffprobe (do sistema, ou baixados para tools/bin).
// start: setup + build + servidor em http://localhost:3001 + abre o navegador (modo festa).
// dev: setup + API com --watch + Vite em :5173. gerador: UltraSinger (opcional, ~5 GB).
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  utimesSync,
} from 'node:fs';
import { basename, join } from 'node:path';

const ROOT = join(import.meta.dir, '..');
const BIN = join(ROOT, 'tools', 'bin');
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
const ARM = process.arch === 'arm64';
const BUN = process.execPath;
const PORT = process.env.PORT ?? '3001';
const exe = (name: string) => (WIN ? `${name}.exe` : name);
const local = (name: string) => join(BIN, exe(name));

function sh(cmd: string[], cwd = ROOT) {
  const r = Bun.spawnSync(cmd, { cwd, stdio: ['inherit', 'inherit', 'inherit'], env: process.env });
  if (r.exitCode !== 0) throw new Error(`falhou: ${cmd.join(' ')}`);
}

/** Baixa mostrando o progresso medido (Content-Length); sem tamanho, mostra os MB recebidos. */
async function download(url: string, dest: string, label: string) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`${label}: HTTP ${res.status} em ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const out = Bun.file(dest).writer();
  let got = 0;
  let shown = '';
  const reader = res.body.getReader();
  for (;;) {
    const { value: chunk, done } = await reader.read();
    if (done) break;
    out.write(chunk);
    got += chunk.length;
    const now = total ? `${Math.floor((got * 100) / total)}%` : `${Math.floor(got / 1e6)} MB`;
    if (now === shown) continue;
    shown = now;
    process.stdout.write(`\r  ${label}: ${now}   `);
  }
  await out.end();
  process.stdout.write('\n');
}

/** Baixa um .zip e tira dele só os executáveis pedidos para tools/bin (`tar` lê zip no Win 10+ e macOS). */
async function fromZip(url: string, names: string[], label: string) {
  // Dentro de tools/: rename para tools/bin não cruza disco (EXDEV) como cruzaria a partir do /tmp.
  const dir = join(ROOT, 'tools', `.tmp-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  try {
    const zip = join(dir, 'pkg.zip');
    await download(url, zip, label);
    // No Windows, `tar` do PATH pode ser o GNU tar do Git (lê "D:" como host e não abre zip).
    const tar = WIN ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    sh([tar, '-xf', 'pkg.zip'], dir);
    const files = readdirSync(dir, { recursive: true }) as string[];
    for (const name of names) {
      const found = files.find((f) => basename(f) === exe(name));
      if (!found) throw new Error(`${label}: ${exe(name)} não veio no pacote`);
      renameSync(join(dir, found), local(name));
      chmodSync(local(name), 0o755);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const ytdlpUrl = () =>
  `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${WIN ? 'yt-dlp.exe' : MAC ? 'yt-dlp_macos' : ARM ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'}`;

async function ensureFfmpeg() {
  if (WIN) {
    const arch = ARM ? 'winarm64' : 'win64';
    const url = `https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-${arch}-gpl.zip`;
    return fromZip(url, ['ffmpeg', 'ffprobe'], 'ffmpeg');
  }
  if (MAC) {
    // Builds estáticos para Apple Silicon e Intel (um zip por executável).
    const base = `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${ARM ? 'arm64' : 'amd64'}/release`;
    await fromZip(`${base}/ffmpeg.zip`, ['ffmpeg'], 'ffmpeg');
    return fromZip(`${base}/ffprobe.zip`, ['ffprobe'], 'ffprobe');
  }
  throw new Error('instale o ffmpeg pelo gerenciador de pacotes (ex.: sudo apt install ffmpeg)');
}

async function setup() {
  console.log('» Dependências do app');
  sh([BUN, 'install']);
  mkdirSync(BIN, { recursive: true });
  // ponytail: binário do sistema ganha do baixado; se o yt-dlp dele envelhecer, `brew upgrade`.
  if (!existsSync(local('yt-dlp')) && !Bun.which('yt-dlp')) {
    console.log('» Baixando yt-dlp (áudio das músicas)');
    await download(ytdlpUrl(), local('yt-dlp'), 'yt-dlp');
    chmodSync(local('yt-dlp'), 0o755);
  } else if (existsSync(local('yt-dlp'))) {
    // YouTube muda e o yt-dlp velho leva 403: confere atualização 1× por semana.
    const week = 7 * 24 * 3600 * 1000;
    if (Date.now() - statSync(local('yt-dlp')).mtimeMs > week) {
      console.log('» Atualizando yt-dlp');
      Bun.spawnSync([local('yt-dlp'), '-U'], { stdio: ['ignore', 'inherit', 'inherit'] });
      utimesSync(local('yt-dlp'), new Date(), new Date());
    }
  }
  const hasFf = (n: string) => existsSync(local(n)) || Bun.which(n);
  if (!hasFf('ffmpeg') || !hasFf('ffprobe')) {
    console.log('» Baixando ffmpeg (guarda a trilha sem voz)');
    await ensureFfmpeg();
  }
}

function openBrowser(url: string) {
  const cmd = WIN ? ['cmd', '/c', 'start', '', url] : MAC ? ['open', url] : ['xdg-open', url];
  try {
    Bun.spawn(cmd, { stdio: ['ignore', 'ignore', 'ignore'] });
  } catch {} // sem navegador padrão: o link já está no terminal
}

async function start() {
  await setup();
  console.log('» Build do app');
  sh([BUN, 'run', 'build']);
  const server = Bun.spawn([BUN, join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    stdio: ['inherit', 'inherit', 'inherit'],
    env: { ...process.env, PORT },
  });
  const url = `http://localhost:${PORT}`;
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(`${url}/api/songs`)
        .then((r) => r.ok)
        .catch(() => false)
    ) {
      console.log(`\n  caraOkay no ar: ${url}  (use Chrome ou Edge; Ctrl+C encerra)\n`);
      openBrowser(url);
      break;
    }
    if (server.exitCode !== null) break;
    await Bun.sleep(500);
  }
  process.exit(await server.exited);
}

async function dev() {
  await setup();
  const procs = [
    Bun.spawn([BUN, '--watch', join(ROOT, 'server', 'index.ts')], {
      cwd: ROOT,
      stdio: ['inherit', 'inherit', 'inherit'],
    }),
    Bun.spawn([BUN, 'run', 'dev'], { cwd: ROOT, stdio: ['inherit', 'inherit', 'inherit'] }),
  ];
  const stop = () => {
    for (const p of procs) p.kill();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  // Um caiu → derruba o outro (o mesmo que o `trap 'kill 0'` fazia).
  const code = await Promise.race(procs.map((p) => p.exited));
  stop();
  process.exit(code);
}

/** Gerador de karaokê por link do YouTube (UltraSinger, CPU). Opcional e pesado (~5 GB). */
function gerador() {
  const dir = join(ROOT, 'tools', 'UltraSinger');
  if (!Bun.which('git')) throw new Error('instale o git (https://git-scm.com) e rode de novo');
  if (existsSync(dir)) sh(['git', '-C', dir, 'pull', '--ff-only']);
  else sh(['git', 'clone', '--depth', '1', 'https://github.com/rakuri255/UltraSinger', dir]);
  const cpu = join(dir, 'install', 'CPU');
  if (WIN) {
    if (!Bun.which('py') && !Bun.which('python')) {
      throw new Error('o gerador precisa do Python 3.12: winget install Python.Python.3.12');
    }
    console.log('» No fim o instalador pede "pressione uma tecla": é só apertar Enter.');
    sh(['cmd', '/c', join(cpu, 'windows_cpu.bat')]);
  } else {
    sh(['bash', join(cpu, MAC ? 'macos_cpu.sh' : 'linux_cpu.sh')]);
  }
}

const cmd = process.argv[2] ?? 'start';
const run = { start, dev, setup, gerador }[cmd];
if (!run) {
  console.error(`comando desconhecido: ${cmd} (use start, dev, setup ou gerador)`);
  process.exit(2);
}
try {
  await run();
} catch (e) {
  console.error(`\n✖ ${(e as Error).message}`);
  process.exit(1);
}
