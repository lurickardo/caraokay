// Um comando para macOS, Windows e Linux: `make` / `start.cmd` / `start.command` chamam este arquivo.
//   bun scripts/run.ts [start|dev|setup|gerador] [--no-update] [--no-open]
// setup: dependências do Bun + yt-dlp/ffmpeg/ffprobe (do sistema, ou baixados para tools/bin).
// start: atualiza (instalação por ZIP) + setup + build + servidor em http://localhost:3001 + abre o
//        navegador. No Windows cria o atalho "caraOkay" na Área de Trabalho na 1ª vez.
// dev: setup + API com --watch + Vite em :5173. gerador: UltraSinger (opcional, ~5 GB).
import { chmodSync, existsSync, mkdirSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ARM,
  BIN,
  download,
  installBins,
  local,
  MAC,
  type OnBytes,
  ROOT,
  WIN,
} from '../server/tools';
import { ensureUltraSinger, SETUP_LABEL } from '../server/ultrasinger';
import { selfUpdate } from './update';

const BUN = process.execPath;
const PORT = process.env.PORT ?? '3001';
const flags = new Set(process.argv.slice(3));

function sh(cmd: string[], cwd = ROOT) {
  const r = Bun.spawnSync(cmd, { cwd, stdio: ['inherit', 'inherit', 'inherit'], env: process.env });
  if (r.exitCode !== 0) throw new Error(`falhou: ${cmd.join(' ')}`);
}

/** Progresso medido no terminal: % com Content-Length, MB recebidos sem. */
function bar(label: string): OnBytes {
  let shown = '';
  return (got, total) => {
    const now = total ? `${Math.floor((got * 100) / total)}%` : `${Math.floor(got / 1e6)} MB`;
    if (now === shown) return;
    shown = now;
    process.stdout.write(`\r  ${label}: ${now}   ${total && got >= total ? '\n' : ''}`);
  };
}

const ytdlpUrl = () =>
  `https://github.com/yt-dlp/yt-dlp/releases/latest/download/${WIN ? 'yt-dlp.exe' : MAC ? 'yt-dlp_macos' : ARM ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'}`;

async function ensureFfmpeg() {
  if (WIN) {
    const arch = ARM ? 'winarm64' : 'win64';
    const url = `https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-${arch}-gpl.zip`;
    return installBins(url, ['ffmpeg', 'ffprobe'], bar('ffmpeg'));
  }
  if (MAC) {
    // Builds estáticos para Apple Silicon e Intel (um zip por executável).
    const base = `https://ffmpeg.martin-riedl.de/redirect/latest/macos/${ARM ? 'arm64' : 'amd64'}/release`;
    await installBins(`${base}/ffmpeg.zip`, ['ffmpeg'], bar('ffmpeg'));
    return installBins(`${base}/ffprobe.zip`, ['ffprobe'], bar('ffprobe'));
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
    await download(ytdlpUrl(), local('yt-dlp'), bar('yt-dlp'));
    process.stdout.write('\n');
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

/** Chrome/Edge (WebGPU separa a voz). No Windows, `start chrome` sem Chrome abre janela de erro. */
function openBrowser(url: string) {
  if (flags.has('--no-open')) return;
  let cmd = MAC ? ['open', url] : ['xdg-open', url];
  if (WIN) {
    const env = process.env;
    const chrome = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
      .filter(Boolean)
      .map((d) => join(d as string, 'Google', 'Chrome', 'Application', 'chrome.exe'))
      .find((p) => existsSync(p));
    cmd = ['cmd', '/c', 'start', '', chrome ?? 'msedge', url];
  }
  try {
    Bun.spawn(cmd, { stdio: ['ignore', 'ignore', 'ignore'] });
  } catch {} // sem navegador: o link já está no terminal
}

/**
 * Windows, 1ª vez: tira a marca "baixado da internet" do start.cmd (aviso a cada abertura) e cria o
 * atalho na Área de Trabalho (GetFolderPath acha a do OneDrive também). Marca em tools/ para não
 * recriar se a pessoa apagar o atalho.
 */
function windowsFirstRun() {
  const mark = join(ROOT, 'tools', '.atalho');
  if (!WIN || existsSync(mark)) return;
  const q = (s: string) => `'${s.replaceAll("'", "''")}'`;
  const ps = [
    `Unblock-File -LiteralPath ${q(join(ROOT, 'start.cmd'))} -ErrorAction SilentlyContinue`,
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath('Desktop')) 'caraOkay.lnk'))`,
    `$s.TargetPath = ${q(join(ROOT, 'start.cmd'))}`,
    `$s.WorkingDirectory = ${q(ROOT)}`,
    `$s.IconLocation = ${q(join(ROOT, 'public', 'favicon.ico'))}`,
    `$s.Description = 'caraOkay: karaokê'`,
    '$s.Save()',
  ].join('; ');
  const r = Bun.spawnSync(
    ['powershell', '-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
    {
      stdio: ['ignore', 'ignore', 'pipe'],
    },
  );
  if (r.exitCode === 0) {
    console.log('» Atalho "caraOkay" criado na Área de Trabalho: da próxima vez, abra por ele.');
    writeFileSync(mark, '');
  } else
    console.warn(`  (não consegui criar o atalho: ${r.stderr.toString().trim().slice(0, 200)})`);
}

const up = (url: string) =>
  fetch(`${url}/api/songs`, { signal: AbortSignal.timeout(2000) })
    .then((r) => r.ok)
    .catch(() => false);

async function start() {
  const url = `http://localhost:${PORT}`;
  const probe = `http://127.0.0.1:${PORT}`;
  // Clicou no atalho com o caraOkay já aberto: só abre o navegador de novo.
  if (await up(probe)) {
    console.log(`  caraOkay já está aberto em ${url}`);
    return openBrowser(url);
  }
  if (!flags.has('--no-update') && (await selfUpdate(bar('versão nova')))) {
    // Este processo ainda é o código velho: continua no novo.
    const next = Bun.spawn(
      [BUN, join(ROOT, 'scripts', 'run.ts'), 'start', '--no-update', ...flags],
      {
        cwd: ROOT,
        stdio: ['inherit', 'inherit', 'inherit'],
        env: process.env,
      },
    );
    process.exit(await next.exited);
  }
  if (/onedrive/i.test(ROOT)) {
    console.warn(
      '  Aviso: a pasta está dentro do OneDrive. Funciona, mas o OneDrive vai sincronizar centenas de\n' +
        '  arquivos e pode deixar tudo lento. Melhor mover a pasta para fora (ex.: C:\\caraOkay).',
    );
  }
  await setup();
  windowsFirstRun();
  console.log('» Preparando o app');
  sh([BUN, 'run', 'build']);
  const server = Bun.spawn([BUN, join(ROOT, 'server', 'index.ts')], {
    cwd: ROOT,
    stdio: ['inherit', 'inherit', 'inherit'],
    env: { ...process.env, PORT },
  });
  for (let i = 0; i < 60; i++) {
    if (await up(probe)) {
      console.log(
        `\n  caraOkay no ar: ${url}  (use Chrome ou Edge)\n` +
          '  Não feche esta janela durante a festa: fechar = desligar o caraOkay.\n',
      );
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

/** Gerador por link do YouTube. A interface instala sozinha na 1ª geração; isto adianta. */
async function gerador() {
  await setup();
  await ensureUltraSinger((stage, p) => {
    const label = SETUP_LABEL[stage];
    if (p === undefined) console.log(`» ${label}`);
    else process.stdout.write(`\r  ${label}: ${Math.floor(p * 100)}%   ${p >= 1 ? '\n' : ''}`);
  });
  console.log('» Gerador pronto: cole um link do YouTube na busca.');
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
