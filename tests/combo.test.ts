import { describe, expect, test } from 'bun:test';
import { Combo, idealMultipliers } from '../src/lib/combo';
import { Scorer } from '../src/lib/scoring';
import type { Line, Note, Song } from '../src/lib/ultrastar';

describe('Combo', () => {
  test('sobe degraus em 10, 25 e 50 notas; marcos em 25 e 50', () => {
    const c = new Combo();
    const ups: number[] = [];
    const marks: number[] = [];
    for (let i = 1; i <= 50; i++) {
      const e = c.note(1);
      if (e.kind === 'hit' && e.tierUp) ups.push(i);
      if (e.kind === 'hit' && e.milestone) marks.push(e.milestone);
    }
    expect(ups).toEqual([10, 25, 50]);
    expect(marks).toEqual([25, 50]);
    expect(c.mult).toBe(4);
  });

  test('zona 30–60% mantém; abaixo quebra, zera o contador e desce só um degrau', () => {
    const c = new Combo();
    for (let i = 0; i < 25; i++) c.note(1);
    expect(c.note(0.45)).toEqual({ kind: 'hold', combo: 25 });
    const brk = c.note(0.1);
    expect(brk).toEqual({ kind: 'break', lost: 25, tierDown: true });
    expect(c.combo).toBe(0);
    expect(c.mult).toBe(2);
    expect(c.maxCombo).toBe(25);
  });

  test('Holofote: 4 linhas douradas enchem, liga na seguinte por 2 linhas e dobra', () => {
    const c = new Combo();
    const mults: number[] = [];
    for (let l = 0; l < 7; l++) {
      c.lineStart();
      const e = c.lineEnd(l, l < 4 ? 0.9 : null);
      mults.push(e.mult);
      if (l === 3) expect(e.spotReady).toBe(true);
    }
    expect(mults).toEqual([1, 1, 1, 1, 2, 2, 1]);
  });

  test('dourada mal cantada não enche o Holofote', () => {
    const c = new Combo();
    c.lineStart();
    c.lineEnd(0, 0.5);
    expect(c.spotMeter).toBe(0);
  });
});

describe('bônus com multiplicador', () => {
  const note = (startMs: number, golden = false): Note => ({
    type: golden ? 'golden' : 'normal',
    startMs,
    endMs: startMs + 400,
    midi: 60,
    syllable: 'la',
  });
  const line = (i: number): Line => {
    const notes = Array.from({ length: 5 }, (_, k) => note(i * 3000 + k * 500, k === 0));
    return { notes, startMs: notes[0]!.startMs, endMs: notes.at(-1)!.endMs };
  };
  const song: Song = {
    title: 't',
    artist: 'a',
    videoId: null,
    startSec: 0,
    lines: Array.from({ length: 12 }, (_, i) => line(i)),
    duet: null,
    durationMs: 36000,
  };
  const sing = (sc: Scorer, ok: (l: number) => boolean) => {
    song.lines.forEach((l, i) => {
      for (const n of l.notes)
        for (let t = n.startMs; t < n.endMs; t += 10) sc.add(t, ok(i) ? 60 : 63, true);
    });
  };

  test('execução perfeita com combo dá exatamente 10000', () => {
    const sc = new Scorer(song, 'easy');
    sing(sc, () => true);
    const combo = new Combo();
    song.lines.forEach((l, i) => {
      combo.lineStart();
      for (const n of l.notes) combo.note(sc.tunedRatio(n)!);
      combo.lineEnd(i, sc.creditOf(l.notes[0]!));
    });
    const ideal = idealMultipliers(sc.lineShape());
    expect(combo.lineMult).toEqual(ideal);
    expect(sc.score(combo.lineMult, ideal)).toBe(10000);
    expect(sc.score()).toBe(10000);
  });

  test('errar no começo derruba mais o bônus que sem combo (multiplicador baixo depois)', () => {
    const sc = new Scorer(song, 'easy');
    sing(sc, (l) => l % 2 === 0);
    const combo = new Combo();
    song.lines.forEach((l, i) => {
      combo.lineStart();
      for (const n of l.notes) combo.note(sc.tunedRatio(n)!);
      combo.lineEnd(i, sc.creditOf(l.notes[0]!));
    });
    const ideal = idealMultipliers(sc.lineShape());
    const withCombo = sc.score(combo.lineMult, ideal);
    expect(withCombo).toBeLessThan(sc.score());
    expect(withCombo).toBeGreaterThan(4500);
  });

  test('ataque da nota não conta para combo', () => {
    const sc = new Scorer(song, 'easy');
    const n = song.lines[0]!.notes[1]!;
    for (let t = n.startMs; t < n.startMs + 90; t += 10) sc.add(t, 70, true);
    for (let t = n.startMs + 90; t < n.endMs; t += 10) sc.add(t, 60, true);
    expect(sc.tunedRatio(n)).toBe(1);
  });
});

test('letra do resultado pelas faixas de voz', async () => {
  const { gradeFor } = await import('../src/lib/scoring');
  expect([10000, 9999, 9000, 8000, 6500, 5000, 4999, 0].map(gradeFor)).toEqual([
    'SS',
    'S',
    'S',
    'A',
    'B',
    'C',
    'D',
    'D',
  ]);
});

test('prêmio Maior combo a partir de 10 notas seguidas', async () => {
  const { awards } = await import('../src/lib/night');
  const p = (player: string, maxCombo: number) => ({
    player,
    best: 5000,
    songs: 1,
    accuracy: 0.5,
    goldens: 0,
    streak: 0,
    worst: 5000,
    maxCombo,
  });
  expect(awards([p('Ana', 87), p('Bia', 30)]).find((a) => a.key === 'combo')?.player).toBe('Ana');
  expect(awards([p('Ana', 5)]).some((a) => a.key === 'combo')).toBe(false);
});
