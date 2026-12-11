// Sons de jogo sintetizados (Web Audio, sem arquivos). Regra da festa: **nada toca durante a
// música** — a caixa vaza no microfone e viraria "voz" para o medidor. A tela de canto liga o
// portão com `setSinging(true)`; contagem 3-2-1 e resultado tocam com ele desligado.

type Wave = OscillatorType;
let ctx: AudioContext | null = null;
let singing = false;
let volume = 0.6;
let muted = false;
let lastHover = 0;

export const sfxConfig = (v: { volume?: number; muted?: boolean }) => {
  if (v.volume !== undefined) volume = v.volume;
  if (v.muted !== undefined) muted = v.muted;
};
export const setSinging = (on: boolean) => {
  singing = on;
};

function audio() {
  if (muted || singing || volume <= 0 || typeof AudioContext === 'undefined') return null;
  ctx ??= new AudioContext({ latencyHint: 'interactive' });
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Um tom com envelope curto: ataque 5 ms, decaimento exponencial. */
function tone(
  freq: number,
  dur: number,
  opts: { wave?: Wave; gain?: number; at?: number; to?: number; jitter?: number } = {},
) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + (opts.at ?? 0);
  const osc = a.createOscillator();
  const g = a.createGain();
  const j = 1 + (Math.random() * 2 - 1) * (opts.jitter ?? 0);
  osc.type = opts.wave ?? 'sine';
  osc.frequency.setValueAtTime(freq * j, t);
  if (opts.to) osc.frequency.exponentialRampToValueAtTime(opts.to * j, t + dur);
  const peak = (opts.gain ?? 0.15) * volume;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export const sfx = {
  /** Debounce global de 50 ms, pitch ±2% (osu! HoverSounds). */
  hover() {
    const now = performance.now();
    if (now - lastHover < 50) return;
    lastHover = now;
    tone(1200, 0.03, { gain: 0.04, jitter: 0.02 });
  },
  click: () => tone(600, 0.06, { wave: 'triangle', to: 300, gain: 0.12, jitter: 0.01 }),
  disabled: () => tone(150, 0.08, { wave: 'square', gain: 0.03 }),
  /** Contagem 3-2-1: grave nos números, agudo no "já". */
  count: (last: boolean) => tone(last ? 1047 : 523, last ? 0.35 : 0.15, { gain: 0.14 }),
  /** Tick da contagem do resultado; `p` 0..1 sobe o tom junto com a nota. */
  tick: (p: number) => tone(2000 * (1 + p * 0.5), 0.015, { gain: 0.05 }),
  /** Selo de faixa cruzado na contagem (+5% por selo). */
  dink: (step: number) => tone(880 * 1.05 ** step, 0.25, { gain: 0.1 }),
  /** Impacto da letra do resultado: grave + estalo. */
  impact(good: boolean) {
    tone(60, 0.4, { gain: 0.3 });
    if (good) {
      tone(880, 0.25, { gain: 0.08 });
      tone(1320, 0.25, { gain: 0.06 });
    }
  },
  /** Arpejo de vitória (marco, recorde). */
  fanfare() {
    [523, 659, 784, 1047].forEach((f, i) => {
      tone(f, 0.18, { at: i * 0.06, gain: 0.1 });
    });
  },
};
