import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { audioSeconds, eachLine, fetchOriginal } from './audio';
import { findLyrics, type LyricsSource, pastedLyrics } from './lyrics';
import { checkFit, decodeTxt, readySong, relineByLyrics } from './songfile';
import { command } from './tools';
import { ensureUltraSinger, type SetupStage, venvPython } from './ultrasinger';

// Karaokê de qualquer vídeo do YouTube com o UltraSinger (github.com/rakuri255/UltraSinger):
// separa a voz (Demucs), acha o tempo das palavras (Whisper, local) e detecta o pitch. O áudio
// vem do mesmo yt-dlp do app (`fetchOriginal`): o yt-dlp fixado no UltraSinger envelhece e leva
// 403, e o áudio baixado já serve depois para a trilha sem voz.
// O TEXTO da letra vem de base de letras (server/lyrics.ts) ou colado, e é encaixado no áudio por
// server/lyrics_align.py. Letra que não confere com o áudio para em `LyricsReview` (a pessoa
// escolhe: colar outra, usar o reconhecimento de voz ou usar mesmo assim).
// Roda fora do app (Python). Instala sozinho na 1ª geração (server/ultrasinger.ts, etapas `setup-*`).
// Leva minutos por música.

export type GenerateStage =
  | SetupStage
  | 'download'
  | 'lyrics'
  | 'separate'
  | 'transcribe'
  | 'pitch'
  | 'write'
  | 'save';
/** `auto` confere a letra com o áudio; `force` usa a letra mesmo sem bater; `whisper` = só Whisper. */
export type LyricsMode = 'auto' | 'force' | 'whisper';
export interface GenerateOptions {
  /** Letra colada pela pessoa (no lugar da busca). */
  lyrics?: string;
  mode?: LyricsMode;
  /** Refazer música já gerada (o arquivo antigo só é trocado quando o novo fica pronto). */
  redo?: boolean;
}
export interface LyricsReport {
  found: boolean;
  source?: LyricsSource;
  /** Fração da letra que aparece, em ordem, no que o Whisper ouviu. */
  ratio?: number;
  /** Começo do que o Whisper ouviu (para a pessoa julgar). */
  heard?: string;
}
/** Letra não achada ou que não confere com o áudio: a geração espera a decisão da pessoa. */
export class LyricsReview extends Error {
  constructor(readonly report: LyricsReport) {
    super('a letra precisa de conferência');
  }
}
const WRAPPER = join(import.meta.dir, 'lyrics_align.py');
const REVIEW_EXIT = 3;

// Frases do log do UltraSinger que marcam cada etapa (ver src/modules/** no repositório dele).
const MARKS: [RegExp, GenerateStage][] = [
  [/Downloading/i, 'download'],
  [/Separating vocals|cached separated vocals/i, 'separate'],
  [/Loading whisper|Transcribing|cached transcribed/i, 'transcribe'],
  [/Pitching with|cached pitch/i, 'pitch'],
  [/Creating UltraStar file/i, 'write'],
];
const ORDER = MARKS.map(([, s]) => s);
export const stageOf = (line: string) => MARKS.find(([re]) => re.test(line))?.[1] ?? null;
/** Barra do tqdm (`Nome: 45%|███ |`) → fração 0..1; null se a linha não é barra. */
export const percentOf = (line: string) => {
  const m = line.match(/(\d{1,3})%\|/);
  return m ? Math.min(1, Number(m[1]) / 100) : null;
};

// Gerações em paralelo (cada uma: Whisper + Demucs, pesados em RAM/CPU). `ULTRASINGER_MAX`.
const running = new Set<string>();
const MAX_RUNNING = () => Number(process.env.ULTRASINGER_MAX ?? 2);

// Depois de escrever o .txt o UltraSinger ainda calcula pontuação, MIDI e partitura em PDF (que
// a festa não usa) e já pendurou ali baixando modelo. Com o .txt pronto, espera um pouco e encerra.
const AFTER_WRITE_MS = () => Number(process.env.ULTRASINGER_AFTER_WRITE_MS ?? 90_000);
// Sem nenhuma linha de log por tanto tempo = travado (o download "xet" do Hugging Face já parou
// assim). A transcrição mais lenta observada ficou bem abaixo disso.
const IDLE_MS = () => Number(process.env.ULTRASINGER_IDLE_MS ?? 20 * 60_000);

interface Dirs {
  songsDir: string;
  /** Instalação do UltraSinger (feita sozinha na 1ª geração, server/ultrasinger.ts). */
  toolDir: string;
  /** Áudios originais baixados (mesma pasta da separação de voz). */
  audioDir: string;
  /** Cache do UltraSinger por música (voz separada, Whisper, pitch) até a música ficar pronta. */
  cacheDir?: string;
}

/**
 * Gera `songsDir/yt-<videoId>.txt` (idempotente, salvo `redo`). Até `ULTRASINGER_MAX` (2) por vez:
 * CPU e memória. Rejeita com `LyricsReview` quando a letra precisa de decisão.
 */
export async function generateSong(
  videoId: string,
  { songsDir, toolDir, audioDir, cacheDir = join(audioDir, '..', 'gen-cache') }: Dirs,
  meta: { ARTIST: string; TITLE: string } | null,
  /** `p` = progresso real dentro da etapa (0..1); ausente quando a etapa não mede. */
  onStage: (stage: GenerateStage, p?: number) => void = () => {},
  { lyrics: pasted, mode = 'auto', redo = false }: GenerateOptions = {},
): Promise<string> {
  const id = `yt-${videoId}`;
  const path = join(songsDir, `${id}.txt`);
  if (existsSync(path) && !redo) return path;
  if (running.size >= MAX_RUNNING()) {
    throw new Error(`já tem ${running.size} músicas sendo geradas; espere uma terminar`);
  }
  // ULTRASINGER_BIN: executável no lugar do Python do UltraSinger (testes usam um script falso).
  const bin = process.env.ULTRASINGER_BIN;
  const python = venvPython(toolDir);
  running.add(videoId);
  const out = mkdtempSync(join(tmpdir(), 'caraokay-gen-'));
  try {
    if (!bin) await ensureUltraSinger(onStage, toolDir);
    onStage('download');
    const audio = await fetchOriginal(audioDir, id, videoId, (p) => onStage('download', p));
    const seconds = audioSeconds(audio);
    onStage('lyrics');
    const lyrics =
      mode === 'whisper'
        ? null
        : pasted !== undefined
          ? pastedLyrics(pasted)
          : meta
            ? await findLyrics(meta.ARTIST, meta.TITLE, seconds)
            : null;
    if (mode !== 'whisper' && pasted !== undefined && !lyrics?.lines.length) {
      throw new Error('a letra colada está vazia');
    }
    if (mode !== 'whisper' && !lyrics) throw new LyricsReview({ found: false });
    const lyricsFile = join(out, 'lyrics.json');
    const reportFile = join(out, 'report.json');
    if (lyrics) await Bun.write(lyricsFile, JSON.stringify(lyrics));
    const cache = join(cacheDir, id);
    mkdirSync(cache, { recursive: true });
    const args = [
      '-i',
      audio,
      '-o',
      out,
      '--whisper',
      process.env.ULTRASINGER_WHISPER ?? 'large-v2',
      '--disable_karaoke',
    ];
    const env: Record<string, string | undefined> = {
      ...process.env,
      // Downloader "xet" do Hugging Face travou num modelo de 1 GB; HTTP comum retoma.
      HF_HUB_DISABLE_XET: '1',
      // Windows: com a saída num pipe o Python usa cp1252 e um print com título em japonês, russo ou
      // "✓" derruba a geração (UnicodeEncodeError); acento chegava trocado aqui.
      PYTHONUTF8: '1',
      CARAOKAY_REPORT: reportFile,
      CARAOKAY_MODE: mode,
      CARAOKAY_CACHE: cache,
    };
    if (lyrics) env.CARAOKAY_LYRICS = lyricsFile;
    const proc = Bun.spawn(bin ? [...command(bin), ...args] : [python, WRAPPER, ...args], {
      cwd: bin ? undefined : join(toolDir, 'src'),
      env,
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'pipe',
    });
    let stalled = false;
    const stop = () => {
      // Filhos (multiprocessing) seguram o pipe aberto se ficarem órfãos.
      if (process.platform === 'win32') {
        Bun.spawnSync(['taskkill', '/PID', String(proc.pid), '/T', '/F']); // árvore inteira
      } else {
        Bun.spawnSync(['pkill', '-TERM', '-P', String(proc.pid)]);
        proc.kill();
      }
    };
    let idle = setTimeout(() => {
      stalled = true;
      stop();
    }, IDLE_MS());
    let wrapUp: ReturnType<typeof setTimeout> | undefined;
    const tail: string[] = [];
    let at = 0; // download já foi
    let lastP = -1;
    const onLine = (raw: string) => {
      // biome-ignore lint/suspicious/noControlCharactersInRegex: tira as cores ANSI do log.
      const line = raw.replace(/\x1b\[[\d;]*m/g, '').trim();
      if (!line) return;
      clearTimeout(idle);
      idle = setTimeout(() => {
        stalled = true;
        stop();
      }, IDLE_MS());
      tail.push(line);
      if (tail.length > 30) tail.shift();
      const stage = stageOf(line);
      const i = stage ? ORDER.indexOf(stage) : -1;
      if (stage && i > at) {
        at = i;
        lastP = -1;
        onStage(stage);
        if (stage === 'write') wrapUp = setTimeout(stop, AFTER_WRITE_MS());
      }
      const p = percentOf(line);
      if (at > 0 && p !== null && p !== lastP) {
        lastP = p;
        onStage(ORDER[at] as GenerateStage, p);
      }
    };
    const logs = Promise.all([eachLine(proc.stdout, onLine), eachLine(proc.stderr, onLine)]);
    const code = await proc.exited;
    clearTimeout(idle);
    clearTimeout(wrapUp);
    await Promise.race([logs, Bun.sleep(2000)]); // últimas linhas, sem esperar pipe órfão
    const report = (await Bun.file(reportFile)
      .json()
      .catch(() => ({}))) as LyricsReport & { used?: boolean; review?: boolean };
    if (code === REVIEW_EXIT && report.review) {
      throw new LyricsReview({
        found: true,
        source: lyrics?.source,
        ratio: report.ratio,
        heard: report.heard,
      });
    }
    const txt = (readdirSync(out, { recursive: true }) as string[]).find(
      (f) => f.endsWith('.txt') && !f.includes('[Karaoke]'),
    );
    if (!txt) {
      if (stalled) throw new Error('o gerador parou de responder (20 min sem progresso)');
      const why =
        [...tail].reverse().find((l) => /error|exception|erro\b/i.test(l)) ??
        'terminou sem gerar a partitura';
      throw new Error(`o gerador falhou: ${why.slice(0, 200)}`);
    }
    onStage('save');
    const used = !!(report.used && lyrics);
    let song = readySong(decodeTxt(await Bun.file(join(out, txt)).arrayBuffer()), videoId, {
      ...meta,
      // Origem da letra no próprio arquivo: "lrclib 87%", "colada 62%" ou "whisper".
      'X-LYRICS': used ? `${lyrics?.source} ${Math.round((report.ratio ?? 0) * 100)}%` : 'whisper',
    });
    if (used) song = relineByLyrics(song, lyrics?.lines.map((l) => l.text) ?? []);
    // UltraSinger arredonda sílaba curtíssima para 0 beat; o formato pede ≥ 1.
    song = song.replace(/^([:*FRG]\s+-?\d+\s+)0(?=\s)/gm, (_, head) => `${head}1`);
    checkFit(song, seconds);
    await Bun.write(path, song);
    rmSync(cache, { recursive: true, force: true });
    return path;
  } finally {
    running.delete(videoId);
    rmSync(out, { recursive: true, force: true });
  }
}
