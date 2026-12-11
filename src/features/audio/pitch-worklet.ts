// AudioWorklet: junta amostras mono num ring buffer e posta uma janela de WINDOW
// amostras a cada HOP novas (espaçamento exato, independente do main thread).
// Mantido sem imports: worklets rodam em escopo isolado.

declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, ctor: unknown): void;

const WINDOW = 2048;
const HOP = 512;

class PitchCollector extends AudioWorkletProcessor {
  private readonly ring = new Float32Array(WINDOW);
  private write = 0;
  private sinceHop = 0;

  process(inputs: Float32Array[][]) {
    const ch = inputs[0]?.[0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      this.ring[this.write] = ch[i]!;
      this.write = (this.write + 1) % WINDOW;
      if (++this.sinceHop === HOP) {
        this.sinceHop = 0;
        const frame = new Float32Array(WINDOW);
        frame.set(this.ring.subarray(this.write));
        frame.set(this.ring.subarray(0, this.write), WINDOW - this.write);
        this.port.postMessage(frame, [frame.buffer]);
      }
    }
    return true;
  }
}

registerProcessor('pitch-collector', PitchCollector);
