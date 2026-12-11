import { describe, expect, test } from 'bun:test';
import { CLICKS_MS, estimateLatency } from '../src/features/audio/calibrate';
import type { NightPlayer } from '../src/lib/api';
import { awards } from '../src/lib/night';
import { assign, chunk, type Singer, stats } from '../src/lib/performance';
import { rotate } from '../src/lib/rotation';
import { Scorer } from '../src/lib/scoring';
import type { Line, Song } from '../src/lib/ultrastar';

// 8 linhas de 5 s cada: trechos de ≥ 15 s = 3 linhas.
const line = (i: number): Line => {
  const startMs = i * 5000;
  return {
    startMs,
    endMs: startMs + 4000,
    notes: [{ type: 'normal', startMs, endMs: startMs + 4000, midi: 60, syllable: `l${i}` }],
  };
};
const song: Song = {
  title: 't',
  artist: 'a',
  videoId: null,
  startSec: 0,
  lines: Array.from({ length: 8 }, (_, i) => line(i)),
  duet: null,
  durationMs: 39000,
};
const names = (lines: Line[]) => lines.map((l) => l.notes[0]!.syllable);
const s = (name: string, mic = 0, team?: 0 | 1): Singer => ({ name, mic, team });

describe('assign', () => {
  test('trechos cortam entre linhas com ≥ 15 s; sobra vai pro último', () => {
    expect(chunk(song.lines).map(names)).toEqual([
      ['l0', 'l1', 'l2', 'l3'],
      ['l4', 'l5', 'l6', 'l7'],
    ]);
    expect(chunk(song.lines, 9000).map(names)).toEqual([
      ['l0', 'l1'],
      ['l2', 'l3'],
      ['l4', 'l5'],
      ['l6', 'l7'],
    ]);
  });

  test('duelo em mics separados: os dois cantam tudo', () => {
    const p = assign(song, 'duelo', [s('Ana', 0), s('Bia', 1)]);
    expect(p.lines.map((l) => l.length)).toEqual([8, 8]);
    expect(p.turns.map((t) => t.singers)).toEqual([
      [0, 1],
      [0, 1],
    ]);
  });

  test('duelo no mesmo mic: revezam por trecho (encolhido para música curta)', () => {
    const p = assign(song, 'duelo', [s('Ana'), s('Bia')]);
    expect(p.lines.map(names)).toEqual([
      ['l0', 'l1', 'l2'],
      ['l3', 'l4', 'l5', 'l6', 'l7'],
    ]);
  });

  test('duelo misto: 3 pessoas, 2 mics', () => {
    const p = assign(song, 'duelo', [s('Ana', 0), s('Bia', 0), s('Caio', 1)]);
    expect(p.lines.map((l) => l.length)).toEqual([4, 4, 8]);
  });

  test('dueto usa P1/P2 quando existe', () => {
    const duet: Song = { ...song, lines: song.lines.slice(0, 4), duet: song.lines.slice(4) };
    const p = assign(duet, 'dueto', [s('Ana'), s('Bia')]);
    expect(p.lines.map(names)).toEqual([
      ['l0', 'l1', 'l2', 'l3'],
      ['l4', 'l5', 'l6', 'l7'],
    ]);
    expect(p.turns.map((t) => t.singers[0])).toEqual([0, 1]);
  });

  test('passa o mic: alterna time, roda membros dentro do time', () => {
    const p = assign(
      { ...song, lines: [...song.lines, ...song.lines.map((l) => line(l.startMs / 5000 + 8))] },
      'passa',
      [s('Ana', 0, 0), s('Bia', 0, 0), s('Caio', 0, 1)],
    );
    // 16 linhas → 5 trechos: A(Ana) B(Caio) A(Bia) B(Caio) A(Ana)
    expect(p.turns.map((t) => t.singers[0])).toEqual([0, 2, 1, 2, 0]);
  });

  test('solo fica com tudo', () => {
    expect(assign(song, 'solo', [s('Ana')]).lines[0]).toHaveLength(8);
  });
});

test('stats: douradas acertadas, sequência e acerto médio', () => {
  const sc = new Scorer(song, 'easy');
  for (const l of song.lines.slice(0, 3))
    for (let t = l.startMs; t < l.endMs; t += 10) sc.add(t, 60, true);
  const st = stats(sc, song.lines);
  expect(st.streak).toBe(3);
  expect(st.accuracy).toBeCloseTo(3 / 8, 5);
  expect(st.goldens).toBe(0);
});

test('rodízio: quem cantou menos vai antes; empate por chegada', () => {
  const e = (name: string, addedAt: number) => ({ singers: [{ name }], addedAt });
  const order = rotate([e('Ana', 1), e('Ana', 2), e('Bia', 3), e('Caio', 4)], { bia: 1 });
  expect(order.map((x) => `${x.singers[0]!.name}${x.addedAt}`)).toEqual([
    'Ana1',
    'Caio4',
    'Ana2',
    'Bia3',
  ]);
});

test('calibração: mediana do atraso, null sem ouvir os bipes', () => {
  const frames = [];
  for (let t = 0; t < 9000; t += 11) {
    const loud = CLICKS_MS.some((c) => t >= c + 180 && t < c + 230);
    frames.push({ t, rms: loud ? 0.2 : 0.002 });
  }
  const lat = estimateLatency(CLICKS_MS, frames)!;
  expect(lat).toBeGreaterThanOrEqual(180);
  expect(lat).toBeLessThan(192);
  expect(
    estimateLatency(
      CLICKS_MS,
      frames.map((f) => ({ ...f, rms: 0.002 })),
    ),
  ).toBeNull();
});

test('prêmios da noite', () => {
  const p = (player: string, o: Partial<NightPlayer>): NightPlayer => ({
    player,
    best: 5000,
    songs: 1,
    accuracy: 0.5,
    goldens: 0,
    streak: 0,
    worst: 5000,
    ...o,
  });
  const got = awards([
    p('Ana', { best: 9000, songs: 3, streak: 4 }),
    p('Bia', { accuracy: 0.9, goldens: 2 }),
    p('Caio', { worst: 1200 }),
  ]);
  expect(Object.fromEntries(got.map((a) => [a.key, a.player]))).toEqual({
    rei: 'Ana',
    afinado: 'Bia',
    douradas: 'Bia',
    maratona: 'Ana',
    sequencia: 'Ana',
    coragem: 'Caio',
  });
  expect(awards([])).toEqual([]);
});

describe('fila: vez cumprida', () => {
  test('tira a entrada e duplicatas da mesma música com as mesmas pessoas', async () => {
    const { withoutSung } = await import('../src/stores/queueStore');
    const e = (id: string, songId: string, names: string[]) => ({
      id,
      songId,
      title: '',
      artist: '',
      videoId: '',
      mode: 'solo' as const,
      difficulty: 'easy' as const,
      addedAt: 0,
      singers: names.map((name) => ({ name, mic: 0 })),
    });
    const queue = [
      e('a', 'x', ['Ana']),
      e('b', 'x', [' ana ']), // mesma pessoa, mesma música
      e('c', 'y', ['Ana']), // outra música da Ana fica
      e('d', 'x', ['Ana', 'Bia']), // dupla é outra vez
      e('e', 'x', ['Bia']),
    ];
    expect(withoutSung(queue, 'a', 'x', ['Ana']).map((q) => q.id)).toEqual(['c', 'd', 'e']);
    // Cantou por fora da fila (sem id): a entrada igual sai mesmo assim.
    expect(withoutSung(queue, null, 'x', ['Bia', 'Ana']).map((q) => q.id)).toEqual([
      'a',
      'b',
      'c',
      'e',
    ]);
  });
});

describe('fila: ordem manual', () => {
  const e = (id: string, name: string, addedAt: number) => ({
    id,
    songId: 's',
    title: '',
    artist: '',
    videoId: '',
    mode: 'solo' as const,
    difficulty: 'easy' as const,
    addedAt,
    singers: [{ name, mic: 0 }],
  });
  test('pedido novo entra pelo rodízio sem desfazer a ordem que o operador montou', async () => {
    const { insertFair } = await import('../src/stores/queueStore');
    // Operador pôs o 2º pedido da Ana na frente da Bia.
    const queue = [e('a1', 'Ana', 1), e('a2', 'Ana', 2), e('b', 'Bia', 3)];
    const ids = (q: { id: string }[]) => q.map((x) => x.id);
    // Caio nunca cantou: fura o 2º pedido da Ana, mas Bia (empatada, chegou antes) fica na frente.
    expect(ids(insertFair(queue, e('c', 'Caio', 4), {}))).toEqual(['a1', 'a2', 'b', 'c']);
    expect(ids(insertFair(queue.slice(0, 2), e('c', 'Caio', 4), {}))).toEqual(['a1', 'c', 'a2']);
    // Ana já cantou 3 na noite: novo pedido dela vai para o fim.
    expect(ids(insertFair(queue, e('a3', 'Ana', 5), { ana: 3 }))).toEqual(['a1', 'a2', 'b', 'a3']);
    expect(ids(insertFair([], e('x', 'X', 1), {}))).toEqual(['x']);
  });
  test('moveTo leva para a posição pedida e ignora id que não existe', async () => {
    const { moveTo } = await import('../src/stores/queueStore');
    const queue = [e('a', 'A', 1), e('b', 'B', 2), e('c', 'C', 3)];
    const ids = (q: { id: string }[]) => q.map((x) => x.id);
    expect(ids(moveTo(queue, 'c', 0))).toEqual(['c', 'a', 'b']);
    expect(ids(moveTo(queue, 'a', 2))).toEqual(['b', 'c', 'a']);
    expect(ids(moveTo(queue, 'a', 99))).toEqual(['b', 'c', 'a']);
    expect(moveTo(queue, 'zz', 0)).toBe(queue);
  });
});
