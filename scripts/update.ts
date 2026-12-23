import {
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { extract, type OnBytes, ROOT } from '../server/tools';

// Atualização automática de quem baixou o ZIP do GitHub (sem git). Clone com `.git` nunca é tocado:
// é máquina de desenvolvimento. O ZIP traz o sha em scripts/version.txt (export-subst do
// .gitattributes); depois de atualizar, o sha novo é gravado ali.

export const REPO = 'lurickardo/caraokay';
const SHA = /^[0-9a-f]{40}$/;
/** Pastas só de código: trocadas inteiras (arquivo apagado no repo some daqui também). */
const REPLACE = new Set(['src', 'server', 'scripts', 'public', 'tests', '.github', '.claude']);

export function installedVersion(root = ROOT): string | null {
  try {
    const v = readFileSync(join(root, 'scripts', 'version.txt'), 'utf8').trim();
    return SHA.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** sha do main no GitHub, ou null (offline, limite da API): nesse caso abre a versão atual. */
export async function latestVersion(): Promise<string | null> {
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/commits/main`, {
      headers: { accept: 'application/vnd.github.sha' },
      signal: AbortSignal.timeout(5000),
    });
    const sha = (await res.text()).trim();
    return res.ok && SHA.test(sha) ? sha : null;
  } catch {
    return null;
  }
}

/**
 * Copia a versão nova (`from`, raiz do ZIP extraído) sobre `to`. Pastas de código são trocadas;
 * outras pastas (songs/) só recebem arquivos, então músicas importadas/geradas ficam. data/, tools/,
 * node_modules/ e .env não vêm no ZIP e nunca são tocados.
 */
export function applyUpdate(from: string, to: string) {
  for (const name of readdirSync(from)) {
    const src = join(from, name);
    const dest = join(to, name);
    if (statSync(src).isDirectory()) {
      if (REPLACE.has(name)) rmSync(dest, { recursive: true, force: true, maxRetries: 5 });
      cpSync(src, dest, { recursive: true, force: true });
    } else if (!existsSync(dest) || !readFileSync(dest).equals(readFileSync(src))) {
      // Só escreve o que mudou: o cmd lê o start.cmd em execução aos pedaços e se perde se ele muda.
      cpSync(src, dest);
    }
  }
}

/** true se atualizou (quem chama reinicia com o código novo). */
export async function selfUpdate(onBytes?: OnBytes): Promise<boolean> {
  if (existsSync(join(ROOT, '.git'))) return false;
  const latest = await latestVersion();
  if (!latest || latest === installedVersion()) return false;
  console.log('» Versão nova do caraOkay: atualizando (ranking e músicas ficam)');
  const dir = await extract(`https://github.com/${REPO}/archive/${latest}.zip`, onBytes);
  try {
    const [top] = readdirSync(dir);
    if (!top) throw new Error('ZIP da atualização veio vazio');
    applyUpdate(join(dir, top), ROOT);
    writeFileSync(join(ROOT, 'scripts', 'version.txt'), `${latest}\n`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  return true;
}
