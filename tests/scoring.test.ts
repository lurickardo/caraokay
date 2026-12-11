import { describe, expect, test } from 'bun:test';
import { frameCredit, octaveFold, Scorer, tierFor } from '../src/lib/scoring';
import { parseSong } from '../src/lib/ultrastar';

// 2 linhas: normal (C4) + dourada (D4) | rap + freestyle. BPM 15 → beat = 1000 ms.
const song = parseSong(`#BPM:15
#GAP:0
: 0 1 0 a
* 1 1 2 b
- 2
R 2 1 0 c
F 3 1 0 d
E`);

/** Simula frames a cada 10 ms cobrindo a música. */
function sing(scorer: Scorer, pitchAt: (t: number) => number | null) {
  for (let t = 0; t < 4000; t += 10) {
    const midi = pitchAt(t);
    scorer.add(t, midi, midi !== null);
  }
  return scorer.score();
}

const perfect = (t: number) => (t < 1000 ? 60 : t < 2000 ? 62 : 50);

describe('octaveFold', () => {
  test('ignora oitavas', () => {
    expect(octaveFold(72, 60)).toBe(0);
    expect(octaveFold(48, 60)).toBe(0);
    expect(octaveFold(61, 60)).toBe(1);
    expect(octaveFold(59, 60)).toBe(-1);
    expect(octaveFold(71, 60)).toBe(-1);
  });
});

describe('frameCredit', () => {
  const note = song.lines[0]!.notes[0]!;
  test('contínuo entre full e zero (médio: 0.5→1, 1.5→0)', () => {
    expect(frameCredit(note, 60.4, true, 'medium')).toBe(1);
    expect(frameCredit(note, 61, true, 'medium')).toBeCloseTo(0.5);
    expect(frameCredit(note, 61.6, true, 'medium')).toBe(0);
    expect(frameCredit(note, 61.6, true, 'easy')).toBeCloseTo(0.4);
    expect(frameCredit(note, null, true, 'easy')).toBe(0);
  });
});

describe('Scorer', () => {
  test('cantar perfeito = 10000', () => {
    expect(sing(new Scorer(song, 'hard'), perfect)).toBe(10000);
  });

  test('oitava abaixo também = 10000', () => {
    expect(sing(new Scorer(song, 'hard'), (t) => perfect(t) - 12)).toBe(10000);
  });

  test('silêncio = 0', () => {
    expect(sing(new Scorer(song, 'easy'), () => null)).toBe(0);
  });

  test('dourada vale o dobro', () => {
    // Só a primeira nota (peso 1 de 4 no total: 1 + 2 + rap 1).
    const onlyFirst = sing(new Scorer(song, 'hard'), (t) => (t < 1000 ? 60 : null));
    const onlyGolden = sing(new Scorer(song, 'hard'), (t) => (t >= 1000 && t < 2000 ? 62 : null));
    expect(onlyFirst).toBe(2250);
    // 4500 de notas + bônus parcial: linha 1 com 2/3 de perfeição → (0.667-0.5)/0.4 × 500.
    expect(onlyGolden).toBe(4708);
  });

  test('freestyle não pontua e noteAt ignora', () => {
    const s = new Scorer(song, 'easy');
    expect(s.noteAt(3500)).toBeNull();
    expect(s.add(3500, 60, true)).toBeNull();
  });

  test('linha perfeita ganha bônus, linha ruim não', () => {
    const s = new Scorer(song, 'hard');
    sing(s, perfect);
    expect(s.linePerfection(0)).toBe(1);
    // Só a linha de rap: 2250 de notas + 500 de bônus da linha 2.
    expect(sing(new Scorer(song, 'hard'), (t) => (t >= 2000 ? 50 : null))).toBe(2750);
  });
});

test('tierFor', () => {
  expect(tierFor(0).key).toBe('flop');
  expect(tierFor(4000).key).toBe('shower');
  expect(tierFor(7499).key).toBe('promise');
  expect(tierFor(7500).key).toBe('star');
  expect(tierFor(10000).key).toBe('legend');
});

test('creditOf e linePerfections expõem o desempenho para a UI', () => {
  const s = new Scorer(song, 'hard');
  sing(s, (t) => (t < 1000 ? 60 : null));
  expect(s.creditOf(song.lines[0]!.notes[0]!)).toBe(1);
  expect(s.creditOf(song.lines[0]!.notes[1]!)).toBe(0);
  expect(s.creditOf(song.lines[1]!.notes[1]!)).toBe(0); // freestyle
  expect(s.linePerfections()).toEqual([1 / 3, 0]);
});
