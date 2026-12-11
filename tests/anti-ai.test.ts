import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * Trava contra a "cara de IA" (skill `anti-ai-design`, DESIGN.md). Não julga gosto: trava a volta
 * de padrões que a pesquisa aponta como média de modelo. Comentários ficam de fora. Exceção
 * pontual: comentário `anti-ai-allow: <motivo>` libera a linha seguinte.
 */

const ROOT = join(import.meta.dir, '..', 'src');

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });

const stripAllowed = (src: string) => {
  const lines = src.split('\n');
  return lines
    .filter(
      (_, i) => !lines[i]?.includes('anti-ai-allow:') && !lines[i - 1]?.includes('anti-ai-allow:'),
    )
    .join('\n');
};

const FILES = walk(ROOT)
  .filter((f) => /\.(tsx?|css)$/.test(f))
  .map((f) => ({
    path: relative(ROOT, f).replaceAll('\\', '/'), // Windows usa \\
    code: stripAllowed(readFileSync(f, 'utf8'))
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/^\s*\/\/.*$/gm, ''),
  }));
const TSX = FILES.filter((f) => /\.tsx?$/.test(f.path));
const offenders = (files: typeof FILES, re: RegExp) =>
  files.filter((f) => re.test(f.code)).map((f) => f.path);

describe('cor e superfície', () => {
  test('sem vidro nem blur decorativo', () => {
    expect(offenders(FILES, /\bglass\b|backdrop-blur|backdrop-filter|blur-(?:xl|2xl|3xl)/)).toEqual(
      [],
    );
  });
  test('sem gradiente nem texto em gradiente em componente', () => {
    expect(
      offenders(TSX, /bg-gradient-|bg-clip-text|text-transparent|linear-gradient|radial-gradient/),
    ).toEqual([]);
  });
  test('sem paleta padrão do Tailwind (cor vem de token)', () => {
    const re =
      /\b(?:bg|text|border|ring|fill|stroke|from|via|to)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/;
    expect(offenders(TSX, re)).toEqual([]);
  });
  test('hex literal só nos arquivos de cor', () => {
    const allowed = new Set(['index.css', 'lib/palette.ts']);
    expect(
      offenders(
        FILES.filter((f) => !allowed.has(f.path)),
        /['"`(\s]#[0-9a-fA-F]{6}\b/,
      ),
    ).toEqual([]);
  });
  test('sem preto/branco puro de utilitário', () => {
    expect(offenders(TSX, /\b(?:bg|text|border)-(?:black|white)\b/)).toEqual([]);
  });
});

describe('tipografia e composição', () => {
  test('sem eyebrow em caixa-alta espaçada', () => {
    expect(
      offenders(TSX, /\buppercase\b[^'"`]*\btracking-|\btracking-(?:wide|wider|widest|\[)/),
    ).toEqual([]);
  });
  test('sem pílula em botão e controle', () => {
    expect(readFileSync(join(ROOT, 'components/ui/button.tsx'), 'utf8')).not.toContain(
      'rounded-full',
    );
    expect(offenders(TSX, /rounded-full[^'"`]*\b(?:px-|h-1[0-9]|h-9)/)).toEqual([]);
  });
  test('sem fontes padrão de IA', () => {
    expect(
      offenders(FILES, /\b(?:Inter|Roboto|Poppins|Montserrat|Space Grotesk|Geist|DM Sans)\b/),
    ).toEqual([]);
  });
});

describe('ícones', () => {
  test('sem Sparkles', () => {
    expect(offenders(TSX, /\bSparkles\b/)).toEqual([]);
  });
  // Símbolos musicais ♩–♯ (U+2669–266F) são notação, não emoji: ficam liberados.
  test('sem emoji como ícone', () => {
    expect(
      offenders(TSX, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{2668}\u{2670}-\u{27BF}\u{2B50}\u{2705}]/u),
    ).toEqual([]);
  });
});

describe('movimento', () => {
  test('sem fade-up genérico nem crescer no hover', () => {
    expect(
      offenders(TSX, /\bfadeUp\b|hover:scale-|hover:-translate-y|whileHover=\{\{ ?(?:y|scale)/),
    ).toEqual([]);
  });
  test('camada de jogo: só o botão cresce no hover', () => {
    expect(
      offenders(
        TSX.filter((f) => f.path !== 'components/ui/button.tsx'),
        /whileHover/,
      ),
    ).toEqual([]);
  });
  test('sem pulso decorativo, quique nem transition-all', () => {
    expect(
      offenders(TSX, /animate-(?:pulse|bounce|ping)|\btransition-all\b|transition: all/),
    ).toEqual([]);
  });
});

describe('texto', () => {
  const visible = (code: string) =>
    [...code.matchAll(/'([^'\n]{3,})'|"([^"\n]{3,})"|`([^`\n]{3,})`|>([^<>{}\n]{3,})</g)]
      .map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? '')
      .join('\n');

  test('sem jargão de vitrine', () => {
    const banned =
      /\b(?:desbloqueie|potencialize|turbine|revolucione|transforme sua|eleve (?:seu|sua|o|a)|sem esforço|em segundos|tudo em um só lugar|próximo nível|jornada|mais escolhido|comece agora|experiência imersiva)\b/i;
    expect(TSX.filter((f) => banned.test(visible(f.code))).map((f) => f.path)).toEqual([]);
  });
  test('sem exclamação em texto de interface', () => {
    expect(
      TSX.filter((f) => /[a-zà-ú]!(?:\s|$|['"`])/i.test(visible(f.code))).map((f) => f.path),
    ).toEqual([]);
  });
  test('sem seta em rótulo de botão', () => {
    expect(offenders(TSX, />[^<]*→[^<]*<\/(?:Button|button|a|Link)>/)).toEqual([]);
  });
});
