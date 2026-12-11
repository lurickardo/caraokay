import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { parseSong, videoIdFrom } from '../src/lib/ultrastar';

const TXT = `#TITLE:Teste
#ARTIST:Fulano
#BPM:300,5
#GAP:1000
#VIDEO:v=E8gmARGvPlI,co=cover.jpg
#START:12.5
: 0 4 0 Ho
* 4 4 2 la
F 8 2 0 ~
- 12
R 14 2 -3 rap
P2
: 20 4 5 dois
E
: 99 1 0 depois-do-fim
`;

describe('parseSong', () => {
  const song = parseSong(TXT);
  const beatMs = 60000 / (300.5 * 4);

  test('headers e vídeo', () => {
    expect(song.title).toBe('Teste');
    expect(song.artist).toBe('Fulano');
    expect(song.videoId).toBe('E8gmARGvPlI');
    expect(song.startSec).toBe(12.5);
  });

  test('beat→ms usa BPM×4 e GAP, vírgula decimal', () => {
    const [first, golden] = song.lines[0]!.notes;
    expect(first!.startMs).toBe(1000);
    expect(golden!.startMs).toBeCloseTo(1000 + 4 * beatMs, 6);
    expect(golden!.endMs).toBeCloseTo(1000 + 8 * beatMs, 6);
  });

  test('tipos, pitch relativo a C4, quebras; P2 separado, depois de E ignorado', () => {
    expect(song.lines.map((l) => l.notes.map((n) => n.type))).toEqual([
      ['normal', 'golden', 'freestyle'],
      ['rap'],
    ]);
    expect(song.lines[0]!.notes[1]!.midi).toBe(62);
    expect(song.lines[1]!.notes[0]!.midi).toBe(57);
    expect(song.lines[0]!.notes[0]!.syllable).toBe('Ho');
    expect(song.duet?.map((l) => l.notes.map((n) => n.syllable))).toEqual([['dois']]);
  });

  test('P3 vai para os dois cantores; sem P2 duet é null', () => {
    const d = parseSong('#BPM:100\nP1\n: 0 1 0 a\nP3\n: 4 1 0 b\nP2\n: 8 1 0 c\nE');
    expect(d.lines.map((l) => l.notes[0]!.syllable)).toEqual(['a', 'b']);
    expect(d.duet!.map((l) => l.notes[0]!.syllable)).toEqual(['b', 'c']);
    expect(parseSong('#BPM:100\n: 0 1 0 a\nE').duet).toBeNull();
  });

  test('sem BPM lança erro', () => {
    expect(() => parseSong('#TITLE:x\n: 0 1 0 a')).toThrow();
  });

  test('todas as músicas do catálogo parseiam com vídeo e letras', () => {
    for (const f of readdirSync('songs').filter((f) => f.endsWith('.txt'))) {
      const s = parseSong(readFileSync(`songs/${f}`, 'utf8'));
      expect(s.videoId, f).not.toBeNull();
      expect(s.lines.length, f).toBeGreaterThan(5);
      expect(s.durationMs, f).toBeGreaterThan(30_000);
    }
  });
});

test('videoIdFrom aceita formatos comuns', () => {
  expect(videoIdFrom('v=abcdefghijk')).toBe('abcdefghijk');
  expect(videoIdFrom('abcdefghijk')).toBe('abcdefghijk');
  expect(videoIdFrom('video.mp4')).toBeNull();
});

test('pitch absoluto (estilo SingStar) é trazido para a região da voz', () => {
  const txt = '#BPM:100\n#GAP:0\n: 0 1 58 a\n: 1 1 63 b\n: 2 1 72 c\nE';
  const midis = parseSong(txt).lines[0]!.notes.map((n) => n.midi);
  // 118/123/132 viram 58/63/72: mesma melodia, oitavas inteiras.
  expect(midis).toEqual([58, 63, 72]);
});

test('pitch relativo normal não muda', () => {
  const midis = parseSong('#BPM:100\n: 0 1 0 a\n: 1 1 4 b\nE').lines[0]!.notes.map((n) => n.midi);
  expect(midis).toEqual([60, 64]);
});
