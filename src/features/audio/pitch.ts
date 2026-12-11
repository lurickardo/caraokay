import { PitchDetector } from 'pitchy';

// Pipeline de pitch para voz (McLeod Pitch Method via pitchy):
// janela 2048 (~43 ms a 48 kHz, cobre ~2 períodos de 65 Hz), descarta frames
// abaixo do noise gate, com clarity baixa ou fora da faixa vocal, suaviza com mediana.

export const WINDOW = 2048;
export const HOP = 512;
export const MIN_HZ = 65;
export const MAX_HZ = 1100;
export const MIN_CLARITY = 0.9;

export interface PitchFrame {
  /** MIDI suavizado (fracionário) ou null se sem voz confiável. */
  midi: number | null;
  /** Há energia acima do gate (usado em notas de rap). */
  voiced: boolean;
  rms: number;
}

export const hzToMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

export function rms(buf: Float32Array): number {
  let s = 0;
  for (let i = 0; i < buf.length; i++) s += buf[i]! * buf[i]!;
  return Math.sqrt(s / buf.length);
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[s.length >> 1]!;
};

export class PitchTracker {
  private readonly detector = PitchDetector.forFloat32Array(WINDOW);
  private readonly history: number[] = [];

  constructor(
    private readonly sampleRate: number,
    /** RMS mínimo para considerar voz. */
    public gate = 0.01,
  ) {
    this.detector.minVolumeAbsolute = 0;
  }

  analyze(buf: Float32Array): PitchFrame {
    const level = rms(buf);
    const voiced = level >= this.gate;
    let midi: number | null = null;
    if (voiced) {
      const [hz, clarity] = this.detector.findPitch(buf, this.sampleRate);
      if (clarity >= MIN_CLARITY && hz >= MIN_HZ && hz <= MAX_HZ) midi = hzToMidi(hz);
    }
    if (midi === null) {
      this.history.length = 0;
      return { midi: null, voiced, rms: level };
    }
    this.history.push(midi);
    if (this.history.length > 5) this.history.shift();
    return { midi: median(this.history), voiced, rms: level };
  }
}
