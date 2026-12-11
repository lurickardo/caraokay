import { expect, test } from 'bun:test';
import { hzToMidi, PitchTracker, WINDOW } from '../src/features/audio/pitch';

const SR = 48000;
const sine = (hz: number, amp = 0.3, offset = 0) =>
  Float32Array.from(
    { length: WINDOW },
    (_, i) => amp * Math.sin((2 * Math.PI * hz * (i + offset)) / SR),
  );

test('hzToMidi', () => {
  expect(hzToMidi(440)).toBe(69);
  expect(hzToMidi(261.6256)).toBeCloseTo(60, 3);
});

test.each([110, 220, 440, 880])('senoide %d Hz detectada com erro < 0.1 semitom', (hz) => {
  const t = new PitchTracker(SR);
  const f = t.analyze(sine(hz));
  expect(f.voiced).toBe(true);
  expect(Math.abs(f.midi! - hzToMidi(hz))).toBeLessThan(0.1);
});

test('silêncio e ruído são descartados', () => {
  const t = new PitchTracker(SR);
  expect(t.analyze(new Float32Array(WINDOW))).toMatchObject({ midi: null, voiced: false });
  let seed = 1;
  const noise = Float32Array.from({ length: WINDOW }, () => {
    seed = (seed * 16807) % 2147483647;
    return (seed / 2147483647 - 0.5) * 0.6;
  });
  expect(t.analyze(noise).midi).toBeNull();
});

test('mediana remove pico de oitava isolado', () => {
  const t = new PitchTracker(SR);
  for (let i = 0; i < 4; i++) t.analyze(sine(220, 0.3, i * 512));
  const spike = t.analyze(sine(440));
  expect(Math.abs(spike.midi! - hzToMidi(220))).toBeLessThan(0.1);
});
