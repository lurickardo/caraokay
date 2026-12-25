#!/usr/bin/env bun
// UltraSinger falso: imprime as frases de etapa do log real (com cor ANSI e \r do tqdm) e grava
// um .txt em <-o>/<Artista - Título>/. FAKE_ULTRASINGER_FAIL=1 simula erro.
// Com CARAOKAY_LYRICS faz o papel de server/lyrics_align.py: confere (FAKE_RATIO, padrão 0.9),
// sai com 3 em `auto` abaixo de 0.45 e, usando a letra, escreve uma nota por palavra dela.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// Sem UTF-8 o Python do Windows cai no primeiro print fora do cp1252: aqui também.
if (process.env.PYTHONUTF8 !== '1') {
  console.error("UnicodeEncodeError: 'charmap' codec can't encode character");
  process.exit(1);
}
const out = process.argv[process.argv.indexOf('-o') + 1] ?? '.';
const say = (s: string) => process.stdout.write(`\x1b[32m[UltraSinger]\x1b[0m ${s}\n`);
say('Downloading Video with Audio');
process.stdout.write(' 10%|#  |\r 90%|#########|\r');
say('Separating vocals from audio with demucs with model htdemucs');
say('Loading whisper with model large-v2 and cpu as worker');
say('Transcribing /tmp/x.wav');
// Trava no meio sem dizer nada (download de modelo parado).
if (process.env.FAKE_ULTRASINGER_STALL) await new Promise(() => setInterval(() => {}, 1000));
if (process.env.FAKE_ULTRASINGER_FAIL) {
  console.error('[UltraSinger] Error: whisper crashed');
  process.exit(1);
}
const lyricsPath = process.env.CARAOKAY_LYRICS;
const lyrics = lyricsPath
  ? (JSON.parse(readFileSync(lyricsPath, 'utf8')) as { lines: { text: string }[] })
  : null;
const ratio = Number(process.env.FAKE_RATIO ?? 0.9);
const report = (r: object) =>
  process.env.CARAOKAY_REPORT && writeFileSync(process.env.CARAOKAY_REPORT, JSON.stringify(r));
if (lyrics && process.env.CARAOKAY_MODE === 'auto' && ratio < 0.45) {
  report({ review: true, ratio, heard: 'outra coisa' });
  process.exit(3);
}
report(lyrics ? { used: true, ratio } : { used: false });
say('Pitching with SwiftF0');
const dir = join(out, 'MC Teste - Jingle');
mkdirSync(dir, { recursive: true });
const txt = join(dir, 'MC Teste - Jingle.txt');
say(`Creating UltraStar file ${txt}`);
writeFileSync(
  txt,
  [
    '#TITLE:Jingle',
    '#ARTIST:MC Teste',
    '#MP3:MC Teste - Jingle.mp3',
    '#VIDEO:MC Teste - Jingle.mp4',
    '#VIDEOGAP:3',
    '#BPM:300',
    '#GAP:1000',
    // Letra usada: uma nota por palavra e quebra por "silêncio" só no meio (lugar errado).
    ...(lyrics
      ? lyrics.lines
          .flatMap((l) => l.text.split(' '))
          .flatMap((w, i) => [`: ${i * 4} 3 5 ${w} `, ...(i === 2 ? ['- 11'] : [])])
      : [': 0 4 5 Jin', ': 4 4 7 gle', '- 10', ': 12 0 5 bell']),
    'E',
    '',
  ].join('\n'),
);
writeFileSync(join(dir, 'MC Teste - Jingle [Karaoke].txt'), 'karaoke');
// Simula o travamento real depois do .txt (cálculo de pontuação baixando modelo).
if (process.env.FAKE_ULTRASINGER_HANG) setInterval(() => {}, 1000);
