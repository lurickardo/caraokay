import { mediaSource, YouTubeClock } from '@/features/player/youtubeClock';
import { encodeWav } from '@/features/separation/wav';
import type { PitchFrame } from './pitch';

// Calibração de atraso: toca bipes pelo mesmo caminho da música (<audio> + relógio da trilha)
// e vê quando o mic os ouve. A diferença é exatamente o `latencyMs` que a tela de canto desconta.

export const CLICKS_MS = [1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000];
const RATE = 44100;

/** WAV com um bipe de 1 kHz (30 ms, com rampa) em cada instante de CLICKS_MS. */
export function clickTrack(): Blob {
  const n = Math.round(((CLICKS_MS.at(-1)! + 1000) / 1000) * RATE);
  const ch = new Float32Array(n);
  const len = Math.round(0.03 * RATE);
  for (const at of CLICKS_MS) {
    const s0 = Math.round((at / 1000) * RATE);
    for (let i = 0; i < len; i++) {
      const env = Math.min(1, i / 40, (len - i) / 40);
      ch[s0 + i] = 0.8 * env * Math.sin((2 * Math.PI * 1000 * i) / RATE);
    }
  }
  return new Blob([encodeWav(ch, ch, RATE)], { type: 'audio/wav' });
}

export interface HeardFrame {
  /** Instante no relógio da trilha em que o frame chegou (ms). */
  t: number;
  rms: number;
}

/**
 * Atraso = mediana de (1º frame alto depois do bipe − bipe). Limiar relativo ao ruído medido
 * antes do 1º bipe. Precisa ouvir ≥ 5 dos 8 bipes, senão devolve null (volume baixo ou fone).
 */
export function estimateLatency(clicks: number[], frames: HeardFrame[]): number | null {
  const before = frames
    .filter((f) => f.t < clicks[0]!)
    .map((f) => f.rms)
    .sort((a, b) => a - b);
  const noise = before[before.length >> 1] ?? 0;
  const threshold = Math.max(0.01, noise * 4);
  const lags: number[] = [];
  for (const c of clicks) {
    const hit = frames.find((f) => f.t >= c && f.t < c + 600 && f.rms > threshold);
    if (hit) lags.push(hit.t - c);
  }
  if (lags.length < 5) return null;
  lags.sort((a, b) => a - b);
  return Math.round(lags[lags.length >> 1]!);
}

export type FrameSink = ((mic: number, f: PitchFrame) => void) | null;

/**
 * Toca os bipes e mede o atraso de cada mic aberto. `setSink` desvia os frames dos mics para cá
 * enquanto mede (mic já precisa estar `on`). Devolve ms por mic, null onde não ouviu.
 */
export async function measureLatency(
  setSink: (sink: FrameSink) => void,
  mics: number,
  /** Quantos dos bipes já tocaram (progresso real da medição, 0..CLICKS_MS.length). */
  onProgress?: (played: number) => void,
): Promise<(number | null)[]> {
  const frames: HeardFrame[][] = Array.from({ length: mics }, () => []);
  const url = URL.createObjectURL(clickTrack());
  const audio = new Audio(url);
  const clock = new YouTubeClock();
  const src = mediaSource(audio);
  let raf = 0;
  let played = -1;
  const loop = () => {
    clock.tick(src, !audio.paused);
    const n = CLICKS_MS.filter((c) => c <= clock.current()).length;
    if (n !== played) {
      played = n;
      onProgress?.(n);
    }
    raf = requestAnimationFrame(loop);
  };
  loop();
  setSink((mic, f) => frames[mic]?.push({ t: clock.current(), rms: f.rms }));
  try {
    const ended = new Promise((r) => {
      audio.onended = r;
    });
    await audio.play();
    await ended;
  } finally {
    setSink(null);
    cancelAnimationFrame(raf);
    URL.revokeObjectURL(url);
  }
  return frames.map((f) => estimateLatency(CLICKS_MS, f));
}
