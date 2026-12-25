import { chmodSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';

// Baixar e extrair ferramentas (yt-dlp, ffmpeg, uv, UltraSinger, atualização do app). Usado pelo
// scripts/run.ts (terminal) e pelo servidor (gerador instalado pela interface).

export const ROOT = join(import.meta.dir, '..');
export const BIN = join(ROOT, 'tools', 'bin');
export const WIN = process.platform === 'win32';
export const MAC = process.platform === 'darwin';
export const ARM = process.arch === 'arm64';
export const exe = (name: string) => (WIN ? `${name}.exe` : name);
export const local = (name: string) => join(BIN, exe(name));
/** Comando de um executável; script .ts (falsos dos testes) roda no Bun: Windows ignora o shebang. */
export const command = (bin: string) => (bin.endsWith('.ts') ? [process.execPath, bin] : [bin]);

/** Progresso medido: bytes recebidos e total (0 quando o servidor não manda Content-Length). */
export type OnBytes = (got: number, total: number) => void;

export async function download(url: string, dest: string, onBytes: OnBytes = () => {}) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} em ${url}`);
  const total = Number(res.headers.get('content-length')) || 0;
  const out = Bun.file(dest).writer();
  let got = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { value: chunk, done } = await reader.read();
    if (done) break;
    out.write(chunk);
    got += chunk.length;
    onBytes(got, total);
  }
  await out.end();
}

/**
 * Baixa um .zip/.tar.gz e extrai numa pasta nova dentro de tools/ (rename para tools/bin ou para a
 * raiz não cruza disco, o que daria EXDEV a partir do /tmp). Quem chama apaga a pasta.
 */
export async function extract(url: string, onBytes?: OnBytes): Promise<string> {
  const dir = join(ROOT, 'tools', `.tmp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  mkdirSync(dir, { recursive: true });
  try {
    const file = url.endsWith('.tar.gz') ? 'pkg.tar.gz' : 'pkg.zip';
    await download(url, join(dir, file), onBytes);
    // No Windows, `tar` do PATH pode ser o GNU tar do Git (lê "D:" como host e não abre zip); o do
    // System32 (bsdtar, Win 10+) lê zip e tar.gz, como o do macOS.
    const tar = WIN ? join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe') : 'tar';
    const r = Bun.spawnSync([tar, '-xf', file], { cwd: dir, stdio: ['ignore', 'ignore', 'pipe'] });
    if (r.exitCode !== 0) throw new Error(`não consegui extrair ${url}: ${r.stderr.toString()}`);
    rmSync(join(dir, file));
    return dir;
  } catch (e) {
    rmSync(dir, { recursive: true, force: true });
    throw e;
  }
}

/** Baixa um pacote e tira dele só os executáveis pedidos para tools/bin. */
export async function installBins(url: string, names: string[], onBytes?: OnBytes) {
  mkdirSync(BIN, { recursive: true });
  const dir = await extract(url, onBytes);
  try {
    const files = readdirSync(dir, { recursive: true }) as string[];
    for (const name of names) {
      const found = files.find((f) => basename(f) === exe(name));
      if (!found) throw new Error(`${exe(name)} não veio em ${url}`);
      renameSync(join(dir, found), local(name));
      chmodSync(local(name), 0o755);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
