// Tipos mínimos do pacote (JS puro, sem .d.ts): só o que o worker usa.
declare module 'demucs-web' {
  type Stereo = { left: Float32Array; right: Float32Array };
  export class DemucsProcessor {
    constructor(options: {
      ort: unknown;
      sessionOptions?: Record<string, unknown>;
      onProgress?: (info: { progress: number }) => void;
      onDownloadProgress?: (loaded: number, total: number) => void;
    });
    loadModel(pathOrBuffer?: string | ArrayBuffer): Promise<unknown>;
    separate(
      left: Float32Array,
      right: Float32Array,
    ): Promise<{ drums: Stereo; bass: Stereo; other: Stereo; vocals: Stereo }>;
  }
}
