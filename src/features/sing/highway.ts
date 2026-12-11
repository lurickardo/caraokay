import { type Difficulty, octaveFold, TOLERANCE } from '@/lib/scoring';
import { easeInQuint, easeOutQuad, easeOutQuint } from '@/lib/motion';
import type { Line, Note, Song } from '@/lib/ultrastar';

// Medidor de retorno: x = tempo (notas chegam da direita), y = altura (semitom).
// Tudo é desenhado a partir do relógio da música; nada se mexe por conta própria.

export interface TrailPoint {
  t: number;
  midi: number | null;
  /** Crédito 0..1 do frame, null fora de nota. */
  credit: number | null;
  /** Nota alvo no instante (para dobrar a oitava e pintar a barra). */
  target: number | null;
  golden: boolean;
}

/** Estilhaço de nota dourada concluída (posição em tempo/altura, idade em ms). */
export interface Spark {
  t: number;
  midi: number;
  angle: number;
  speed: number;
  born: number;
}

/**
 * Julgamento da linha, preso ao fim dela: rola junto com as notas. Animação por nível, com os
 * tempos do osu!lazer: 0 Perfeito / 1 Boa = pop (300 ms) e cresce até 1.2 (1800 ms OutQuint) com
 * anéis de explosão; 2 Quase = inclina e encolhe (400 ms); 3 Fora do tom = cai girando (800 ms
 * InQuint).
 */
export interface Stamp {
  t: number;
  midi: number;
  text: string;
  tone: 'hit' | 'spot' | 'muted';
  born: number;
  rank: 0 | 1 | 2 | 3;
  /** Anéis de explosão: ângulo e distância sorteados na criação (desenho determinístico). */
  rings: { angle: number; dist: number; big: boolean }[];
}

/** Anéis por nível (Argon: 300 = 4+4 a 52 px; 100 = 4 a 60%; 50 = 3 a 30%). */
export function makeRings(rank: Stamp['rank']): Stamp['rings'] {
  const spec = [
    { n: 8, travel: 52 },
    { n: 4, travel: 31 },
    { n: 3, travel: 16 },
    { n: 0, travel: 0 },
  ][rank]!;
  return Array.from({ length: spec.n }, (_, i) => ({
    angle: Math.random() * Math.PI * 2,
    dist: spec.travel * (0.5 + Math.random() * 0.5),
    big: rank === 0 && i >= 4,
  }));
}

/** Nota cantada certa (≥ 60% afinada): flash curto sobre a barra (osu! hit circle). */
export interface Flash {
  start: number;
  end: number;
  midi: number;
  born: number;
  golden: boolean;
}

const AHEAD_MS = 4000;
const GUTTER = 52;
const PLAYHEAD = 0.2;
const SPARK_LIFE = 520;
const NOTE_NAMES = ['Dó', 'Dó♯', 'Ré', 'Ré♯', 'Mi', 'Fá', 'Fá♯', 'Sol', 'Sol♯', 'Lá', 'Lá♯', 'Si'];
const NATURAL = new Set([0, 2, 4, 5, 7, 9, 11]);
const SPARSE = new Set([0, 4, 7]);

/** Cor de cantor (tokens --p1..--p4). */
export type SingerTone = 'p1' | 'p2' | 'p3' | 'p4';
export const SINGER_TONES: SingerTone[] = ['p1', 'p2', 'p3', 'p4'];

export const noteName = (midi: number) => {
  const m = Math.round(midi);
  return `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
};

export function pitchRange(song: Song): [number, number] {
  const midis = song.lines
    .flatMap((l) => l.notes.filter((n) => n.type !== 'freestyle').map((n) => n.midi))
    .sort((a, b) => a - b);
  // Percentis 3–97: uma nota fora da curva não achata o medidor inteiro.
  const at = (q: number) => midis[Math.min(midis.length - 1, Math.floor(q * midis.length))] ?? 60;
  let lo = at(0.03) - 2;
  let hi = at(0.97) + 2;
  if (hi - lo < 12) {
    const mid = (hi + lo) / 2;
    lo = mid - 6;
    hi = mid + 6;
  }
  return [Math.floor(lo), Math.ceil(hi)];
}

let tokens: Record<string, string> | null = null;
const col = (name: string, alpha = 1) => {
  tokens ??= Object.fromEntries(
    ['fg', 'muted', 'spot', 'hit', 'gel', 'miss', 'line', 'p1', 'p2', 'p3', 'p4'].map((n) => [
      n,
      getComputedStyle(document.documentElement).getPropertyValue(`--${n}`).trim(),
    ]),
  );
  return `hsl(${tokens[name]} / ${alpha})`;
};

const glows = new Map<string, HTMLCanvasElement>();
/** Halo 64×64 desenhado uma vez por cor e reaproveitado (canvas: shadowBlur custa caro). */
function glow(tone: 'hit' | 'gel') {
  let c = glows.get(tone);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, col(tone, 0.55));
    r.addColorStop(1, col(tone, 0));
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    glows.set(tone, c);
  }
  return c;
}

const isGolden = (n: Note) => n.type === 'golden' || n.type === 'goldenRap';

export interface HighwayFrame {
  now: number;
  latencyMs: number;
  song: Song;
  range: [number, number];
  trail: TrailPoint[];
  difficulty: Difficulty;
  sparks: Spark[];
  stamps: Stamp[];
  flashes?: Flash[];
  /** Com 2+ cantores na faixa: contorno da nota na cor de quem canta aquela linha. */
  owner?: Map<Line, SingerTone>;
  /** Nome de quem canta nesta faixa (várias faixas = vários mics). */
  label?: { text: string; tone: SingerTone | 'muted' };
}

export function drawHighway(ctx: CanvasRenderingContext2D, w: number, h: number, f: HighwayFrame) {
  const [lo, hi] = f.range;
  const pad = 14;
  const rowH = (h - 2 * pad) / (hi - lo);
  const playX = GUTTER + (w - GUTTER) * PLAYHEAD;
  const pxPerMs = (w - playX) / AHEAD_MS;
  const x = (t: number) => playX + (t - f.now) * pxPerMs;
  const y = (midi: number) => h - pad - (midi - lo) * rowH;
  const barH = Math.min(22, Math.max(8, rowH * 0.9));
  const heard = f.now - f.latencyMs;
  const minT = f.now - (playX - GUTTER) / pxPerMs;
  const maxT = f.now + AHEAD_MS;

  ctx.clearRect(0, 0, w, h);
  ctx.font = '500 11px "Bricolage Grotesque Variable", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';

  // Régua: linha por semitom, nome nas notas naturais (Dó mais marcado).
  for (let m = lo; m <= hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    const yy = Math.round(y(m)) + 0.5;
    ctx.strokeStyle = col('fg', pc === 0 ? 0.14 : 0.05);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(GUTTER, yy);
    ctx.lineTo(w, yy);
    ctx.stroke();
    // Medidor baixo: só Dó/Mi/Sol (≥ 3 semitons entre rótulos, não encavalam).
    const labeled = rowH >= 12 ? NATURAL.has(pc) : rowH >= 5 ? SPARSE.has(pc) : pc === 0;
    if (labeled) {
      ctx.fillStyle = col('muted', pc === 0 ? 1 : 0.7);
      ctx.fillText(noteName(m), GUTTER - 10, yy);
    }
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(GUTTER, 0, w - GUTTER, h);
  ctx.clip();

  // Notas alvo; a que está soando ganha a banda de tolerância da dificuldade.
  const [full] = TOLERANCE[f.difficulty];
  for (const line of f.song.lines) {
    if (line.endMs < minT || line.startMs > maxT) continue;
    const tone = f.owner?.get(line);
    for (const n of line.notes) {
      const x0 = x(n.startMs);
      const wBar = Math.max(3, x(n.endMs) - x0 - 2);
      const top = y(n.midi) - barH / 2;
      if (n.type === 'freestyle') {
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = col('fg', 0.35);
        ctx.strokeRect(x0, top, wBar, barH);
        ctx.setLineDash([]);
        continue;
      }
      if (heard >= n.startMs && heard < n.endMs) {
        ctx.fillStyle = col('fg', 0.07);
        const band = Math.max(barH, 2 * full * rowH + barH * 0.4);
        ctx.fillRect(x0, y(n.midi) - band / 2, wBar, band);
      }
      const past = n.endMs < heard;
      ctx.beginPath();
      ctx.roundRect(x0, top, wBar, barH, 2);
      ctx.fillStyle = isGolden(n) ? col('gel', past ? 0.08 : 0.16) : col('fg', past ? 0.04 : 0.09);
      ctx.fill();
      ctx.strokeStyle = isGolden(n)
        ? col('gel', past ? 0.45 : 0.95)
        : tone
          ? col(tone, past ? 0.35 : 0.9)
          : col('fg', past ? 0.2 : 0.5);
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  // Barras enchem com a cor do acerto, frame a frame (≈ 11 ms cada).
  const step = Math.max(1.5, 12 * pxPerMs);
  for (const p of f.trail) {
    if (p.credit === null || p.target === null || p.t < minT) continue;
    ctx.fillStyle =
      p.credit >= 0.75
        ? p.golden
          ? col('gel')
          : col('hit')
        : p.credit >= 0.35
          ? col('spot', 0.9)
          : col('miss', 0.35);
    ctx.fillRect(x(p.t), y(p.target) - barH / 2 + 2, step, barH - 4);
  }

  // Voz: linha contínua, dobrada para a oitava da nota alvo.
  ctx.strokeStyle = col('fg', 0.9);
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  let last: TrailPoint | null = null;
  let lastShown = 0;
  for (const p of f.trail) {
    if (p.t < minT || p.midi === null) {
      last = null;
      continue;
    }
    const ref = p.target ?? (last ? lastShown : p.midi);
    const shown = ref + octaveFold(p.midi, ref);
    if (last && p.t - last.t < 45) ctx.lineTo(x(p.t), y(shown));
    else ctx.moveTo(x(p.t), y(shown));
    last = p;
    lastShown = shown;
  }
  ctx.stroke();

  // Flash da nota acertada: sobe a 0.8 em 40 ms, some em 100; a barra cresce 1.5× e some em 400.
  for (const fl of f.flashes ?? []) {
    const age = f.now - fl.born;
    if (age > 400) continue;
    const x0 = x(fl.start);
    const wBar = Math.max(3, x(fl.end) - x0 - 2);
    const cy = y(fl.midi);
    const flash = age < 40 ? (age / 40) * 0.8 : Math.max(0, 0.8 * (1 - (age - 40) / 100));
    const grow = 1 + 0.5 * easeOutQuad(age / 400);
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = col(fl.golden ? 'gel' : 'hit', 0.35 * (1 - age / 400));
    ctx.fillRect(x0 - (wBar * (grow - 1)) / 2, cy - (barH * grow) / 2, wBar * grow, barH * grow);
    if (flash > 0) {
      ctx.fillStyle = col('fg', flash);
      ctx.fillRect(x0, cy - barH / 2, wBar, barH);
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // Julgamento de cada linha, preso ao fim dela (tempos do osu!lazer, ver Stamp).
  ctx.textAlign = 'left';
  ctx.font = '800 17px "Bricolage Grotesque Variable", sans-serif';
  ctx.fontStretch = 'condensed';
  for (const s of f.stamps) {
    const age = f.now - s.born;
    const ox = x(s.t);
    const oy = y(s.midi);
    const tx = ox + 10;
    const ty = oy - barH - 6;
    // Anéis de explosão: saem de 30% do caminho até o fim em 600 ms, somem em 1000 (aditivo).
    if (s.rings.length && age < 1000) {
      const k = easeOutQuint(Math.min(1, age / 600));
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = col(s.rank === 0 ? 'hit' : 'spot', 1 - easeOutQuint(age / 1000));
      ctx.lineWidth = 2;
      for (const r of s.rings) {
        const d = r.dist * (0.3 + 0.7 * k);
        ctx.beginPath();
        ctx.arc(
          ox + Math.cos(r.angle) * d,
          oy + Math.sin(r.angle) * d,
          r.big ? 7 : 4.5,
          0,
          Math.PI * 2,
        );
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    let alpha = 1;
    let scale = 1;
    let rot = 0;
    let dy = 0;
    if (s.rank <= 1) {
      alpha =
        Math.min(1, easeOutQuint(age / 300)) *
        (age > 1000 ? Math.max(0, 1 - (age - 1000) / 800) : 1);
      scale = 1 + 0.2 * easeOutQuint(Math.min(1, age / 1800));
    } else if (s.rank === 2) {
      const k = Math.min(1, age / 400);
      scale = 1.2 - 0.2 * easeOutQuint(k);
      rot = (-8 * Math.PI) / 180;
      alpha = age < 1200 ? 1 : Math.max(0, 1 - (age - 1200) / 400);
    } else {
      scale = age < 100 ? 1.6 - 0.6 * (age / 100) : 1;
      const k = Math.min(1, Math.max(0, (age - 100) / 800));
      dy = 100 * easeInQuint(k);
      rot = ((40 * Math.PI) / 180) * easeInQuint(k);
      alpha = 1 - k;
    }
    if (alpha <= 0) continue;
    ctx.save();
    ctx.translate(tx, ty + dy);
    ctx.rotate(rot);
    ctx.scale(scale, scale);
    ctx.fillStyle = col(s.tone, alpha);
    ctx.fillText(s.text, 0, 0);
    ctx.restore();
  }
  ctx.fontStretch = 'normal';

  // Estilhaços da dourada concluída: curtos, com gravidade, somem em ~0,5 s.
  for (const s of f.sparks) {
    const age = (f.now - s.born) / 1000;
    const life = 1 - (f.now - s.born) / SPARK_LIFE;
    if (life <= 0) continue;
    const sx = x(s.t) + Math.cos(s.angle) * s.speed * age;
    const sy = y(s.midi) + Math.sin(s.angle) * s.speed * age + 420 * age * age;
    ctx.fillStyle = col(s.speed > 160 ? 'gel' : 'spot', life);
    ctx.fillRect(sx - 1.5, sy - 1.5, 3, 3);
  }
  ctx.restore();

  if (f.label) {
    ctx.font = '700 13px "Bricolage Grotesque Variable", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = col(f.label.tone);
    ctx.fillText(f.label.text, GUTTER + 8, 6);
    ctx.textBaseline = 'middle';
  }

  // Cursor + agulha: onde a voz está agora e quantos cents do alvo.
  ctx.strokeStyle = col('spot', 0.85);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playX, 4);
  ctx.lineTo(playX, h - 4);
  ctx.stroke();

  const tip = f.trail.at(-1);
  if (tip && tip.midi !== null && heard - tip.t < 150) {
    const ref = tip.target ?? tip.midi;
    const yy = y(ref + octaveFold(tip.midi, ref));
    // Brilho sustentado enquanto a voz está afinada (sprite pré-renderizado, sem shadowBlur).
    if (tip.credit !== null && tip.credit >= 0.75) {
      const g = glow(tip.golden ? 'gel' : 'hit');
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.5 + 0.5 * tip.credit;
      ctx.drawImage(g, playX - 32, yy - 32);
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    ctx.beginPath();
    ctx.arc(playX, yy, 6, 0, Math.PI * 2);
    ctx.fillStyle = col('fg');
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = col('spot');
    ctx.stroke();

    ctx.font = '600 13px "Bricolage Grotesque Variable", sans-serif';
    ctx.textAlign = 'left';
    if (tip.target !== null) {
      const cents = Math.round(octaveFold(tip.midi, tip.target) * 100);
      ctx.fillStyle = Math.abs(cents) <= full * 100 ? col('hit') : col('spot');
      ctx.fillText(
        `${cents > 0 ? '+' : cents < 0 ? '−' : '±'}${Math.abs(cents)} ¢`,
        playX + 12,
        yy,
      );
    } else {
      ctx.fillStyle = col('muted');
      ctx.fillText(noteName(tip.midi), playX + 12, yy);
    }
  }
}
