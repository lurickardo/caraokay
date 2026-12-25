import { existsSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ARM, command, extract, installBins, local, MAC, ROOT, WIN } from './tools';

// Instala o UltraSinger sem git, sem Python e sem admin: o código vem por ZIP e o `uv` (um executável)
// baixa o próprio Python 3.12 e as bibliotecas. Mesmo passo a passo de install/CPU/*_cpu.* dele, sem o
// `pause` do .bat. Windows: o torch do PyPI já é a versão CPU, então o reinstall do .bat não é feito.

export const ULTRASINGER_DIR = process.env.ULTRASINGER_DIR ?? join(ROOT, 'tools', 'UltraSinger');
// Commit testado: server/lyrics_align.py troca funções internas dele; o `main` pode mudar e quebrar.
const PIN = 'e94d94246042e48214286a0e144a4bd25832e60e';

export type SetupStage = 'setup-uv' | 'setup-code' | 'setup-deps';
export const SETUP_LABEL: Record<SetupStage, string> = {
  'setup-uv': 'Baixando o instalador',
  'setup-code': 'Baixando o gerador',
  'setup-deps': 'Instalando Python e bibliotecas (1ª vez, ~1,3 GB, vários minutos)',
};

export const venvPython = (dir = ULTRASINGER_DIR) =>
  WIN ? join(dir, '.venv', 'Scripts', 'python.exe') : join(dir, '.venv', 'bin', 'python');

const uvAsset = () => {
  const cpu = ARM ? 'aarch64' : 'x86_64';
  if (WIN) return `uv-${cpu}-pc-windows-msvc.zip`;
  return MAC ? `uv-${cpu}-apple-darwin.tar.gz` : `uv-${cpu}-unknown-linux-gnu.tar.gz`;
};

// `uv sync` que caiu no meio deixa o Python do venv sem as bibliotecas: a marca só sai no fim.
// Instalação antiga por git (máquina de dev) vale sem a marca.
const mark = (dir: string) => join(dir, '.venv', '.caraokay-ok');
export const ultrasingerReady = (dir = ULTRASINGER_DIR) =>
  existsSync(venvPython(dir)) && (existsSync(mark(dir)) || existsSync(join(dir, '.git')));

let installing: Promise<void> | null = null;

/** Instala se faltar (idempotente; gerações paralelas esperam a mesma instalação). */
export function ensureUltraSinger(
  onStage: (stage: SetupStage, p?: number) => void,
  dir = ULTRASINGER_DIR,
): Promise<void> {
  if (ultrasingerReady(dir)) return Promise.resolve();
  installing ??= install(dir, onStage).finally(() => {
    installing = null;
  });
  return installing;
}

async function install(dir: string, onStage: (stage: SetupStage, p?: number) => void) {
  // Sem Content-Length (ZIP do GitHub é gerado na hora) não há medida: só a etapa, já emitida.
  const bytes = (stage: SetupStage) => (got: number, total: number) => {
    if (total) onStage(stage, got / total);
  };
  // UV_BIN: uv falso nos testes.
  const uv = process.env.UV_BIN ?? Bun.which('uv') ?? local('uv');
  if (!existsSync(uv)) {
    onStage('setup-uv');
    await installBins(
      `https://github.com/astral-sh/uv/releases/latest/download/${uvAsset()}`,
      ['uv'],
      bytes('setup-uv'),
    );
  }
  if (!existsSync(join(dir, 'pyproject.toml'))) {
    onStage('setup-code');
    const tmp = await extract(
      `https://github.com/rakuri255/UltraSinger/archive/${PIN}.zip`,
      bytes('setup-code'),
    );
    try {
      const [top] = readdirSync(tmp);
      if (!top) throw new Error('ZIP do UltraSinger veio vazio');
      rmSync(dir, { recursive: true, force: true });
      renameSync(join(tmp, top), dir);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  }
  onStage('setup-deps');
  const extra = WIN ? 'windows' : MAC ? 'macos' : 'linux';
  const proc = Bun.spawn([...command(uv), 'sync', '--extra', extra, '--python', '3.12'], {
    cwd: dir,
    env: { ...process.env, UV_LINK_MODE: 'copy' },
    stdin: 'ignore',
    stdout: 'ignore',
    stderr: 'pipe',
  });
  const err = await new Response(proc.stderr).text();
  if ((await proc.exited) !== 0 || !existsSync(venvPython(dir))) {
    const last = err.trim().split('\n').at(-1) ?? '';
    throw new Error(`instalação do gerador falhou: ${last.slice(0, 200)}`);
  }
  writeFileSync(mark(dir), '');
}
