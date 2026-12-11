// Combo de karaokê (Fase C do plano; modelo Rock Band + Beat Saber + osu!).
// Unidade = nota (sílaba). Voz é contínua: existe zona que mantém sem somar, e errar desce um
// degrau do multiplicador em vez de zerar — uma sílaba engolida não apaga 2 minutos de canto.
// O multiplicador só pesa nos 1000 pontos de bônus de linha (Scorer.score); notas valem igual.

/** Fração de frames afinados na nota: ≥ HIT soma, ≥ HOLD mantém, abaixo quebra. */
export const HIT = 0.6;
export const HOLD = 0.3;
/** Notas certas para subir cada degrau: 1×→2× (10), 2×→3× (+15 = 25), 3×→4× (+25 = 50). */
export const STEPS = [10, 15, 25];
export const MILESTONES = [25, 50, 100, 200];
/** Holofote: cada linha com dourada bem cantada enche 25%; cheio liga por 2 linhas (×2). */
export const SPOT_FILL = 0.25;
export const SPOT_LINES = 2;
export const SPOT_GOLD = 0.8;

export type NoteEvent =
  | { kind: 'hit'; combo: number; tierUp: boolean; milestone: number | null }
  | { kind: 'hold'; combo: number }
  | { kind: 'break'; lost: number; tierDown: boolean };

export interface LineEvent {
  /** Multiplicador que valeu nesta linha (degrau no início × Holofote). */
  mult: number;
  spotOn: boolean;
  /** Holofote acabou de encher: liga na próxima linha. */
  spotReady: boolean;
}

export const isMilestone = (n: number) => MILESTONES.includes(n) || (n > 200 && n % 100 === 0);

export class Combo {
  combo = 0;
  maxCombo = 0;
  /** 0..3 → multiplicador 1×..4×. */
  tier = 0;
  /** Notas certas desde o último degrau. */
  private progress = 0;
  spotMeter = 0;
  /** Linhas restantes de Holofote ligado. */
  spotLeft = 0;
  private lineTier = 0;
  private pendingSpot = false;
  readonly lineMult: number[] = [];

  get mult() {
    return this.tier + 1;
  }

  lineStart() {
    this.lineTier = this.tier;
    if (this.pendingSpot) {
      this.pendingSpot = false;
      this.spotLeft = SPOT_LINES;
    }
  }

  /** Nota terminou com `ratio` (0..1) de frames afinados. */
  note(ratio: number): NoteEvent {
    if (ratio >= HIT) {
      this.combo++;
      this.maxCombo = Math.max(this.maxCombo, this.combo);
      let tierUp = false;
      if (this.tier < STEPS.length && ++this.progress >= STEPS[this.tier]!) {
        this.tier++;
        this.progress = 0;
        tierUp = true;
      }
      return {
        kind: 'hit',
        combo: this.combo,
        tierUp,
        milestone: isMilestone(this.combo) ? this.combo : null,
      };
    }
    if (ratio >= HOLD) return { kind: 'hold', combo: this.combo };
    const lost = this.combo;
    const tierDown = this.tier > 0;
    this.combo = 0;
    this.progress = 0;
    if (tierDown) this.tier--;
    return { kind: 'break', lost, tierDown };
  }

  /**
   * Linha terminou. `gold` = crédito médio das douradas da linha (null se não tem dourada).
   * Devolve o multiplicador que valeu nela e grava em `lineMult[line]`.
   */
  lineEnd(line: number, gold: number | null): LineEvent {
    const spotOn = this.spotLeft > 0;
    const mult = (this.lineTier + 1) * (spotOn ? 2 : 1);
    this.lineMult[line] = mult;
    if (spotOn) this.spotLeft--;
    let spotReady = false;
    if (!spotOn && !this.pendingSpot && gold !== null && gold >= SPOT_GOLD) {
      this.spotMeter = Math.min(1, this.spotMeter + SPOT_FILL);
      if (this.spotMeter >= 1) {
        this.spotMeter = 0;
        this.pendingSpot = true;
        spotReady = true;
      }
    }
    return { mult, spotOn, spotReady };
  }
}

/**
 * Multiplicador de cada linha numa execução perfeita: o teto que normaliza o bônus (cantar tudo
 * certo continua dando 10000). `lines[i]` = [nº de notas pontuáveis, tem dourada].
 */
export function idealMultipliers(lines: [notes: number, golden: boolean][]): number[] {
  const c = new Combo();
  lines.forEach(([notes, golden], i) => {
    c.lineStart();
    for (let k = 0; k < notes; k++) c.note(1);
    c.lineEnd(i, golden ? 1 : null);
  });
  return c.lineMult;
}
