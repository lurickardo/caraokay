/**
 * Relógio da música a partir do player do YouTube. `getCurrentTime()` avança em degraus
 * irregulares; interpolamos com `performance.now()` e só ressincronizamos quando a
 * leitura bruta se afasta mais de 50 ms (evita tremedeira das barras).
 */
export interface YtLike {
  getCurrentTime(): number;
  getPlaybackRate(): number;
}

export class YouTubeClock {
  private anchorMs = 0;
  private anchorPerf = 0;
  private running = false;

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** Chame a cada frame (rAF). Devolve tempo do vídeo em ms. */
  tick(player: YtLike, playing: boolean): number {
    const raw = player.getCurrentTime() * 1000;
    const perf = this.now();
    if (!playing) {
      this.running = false;
      this.anchorMs = raw;
      this.anchorPerf = perf;
      return raw;
    }
    const predicted = this.anchorMs + (perf - this.anchorPerf) * player.getPlaybackRate();
    if (!this.running || Math.abs(predicted - raw) > 50) {
      this.running = true;
      this.anchorMs = raw;
      this.anchorPerf = perf;
      return raw;
    }
    return predicted;
  }

  /** Tempo interpolado agora, sem consultar o player (usado pelos frames do mic). */
  current(rate = 1): number {
    return this.running ? this.anchorMs + (this.now() - this.anchorPerf) * rate : this.anchorMs;
  }
}

/** Adaptador: `<audio>` como fonte do relógio (a trilha sem voz manda no tempo da música). */
export const mediaSource = (a: HTMLMediaElement): YtLike => ({
  getCurrentTime: () => a.currentTime,
  getPlaybackRate: () => a.playbackRate,
});
