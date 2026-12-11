import { expect, test } from 'bun:test';
import { YouTubeClock } from '../src/features/player/youtubeClock';

test('interpola entre degraus e ressincroniza em drift > 50 ms', () => {
  let perf = 0;
  let raw = 10; // segundos
  const player = { getCurrentTime: () => raw, getPlaybackRate: () => 1 };
  const clock = new YouTubeClock(() => perf);

  expect(clock.tick(player, true)).toBe(10_000);
  perf = 16; // player ainda não atualizou: interpola
  expect(clock.tick(player, true)).toBe(10_016);
  raw = 10.03;
  perf = 32; // leitura atrasada 2 ms: mantém interpolação suave
  expect(clock.tick(player, true)).toBe(10_032);
  raw = 12; // seek
  perf = 48;
  expect(clock.tick(player, true)).toBe(12_000);
  perf = 60;
  expect(clock.current()).toBe(12_012);
  expect(clock.tick(player, false)).toBe(12_000);
});
