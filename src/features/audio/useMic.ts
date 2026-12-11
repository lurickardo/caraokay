import { useCallback, useEffect, useRef, useState } from 'react';
import { type PitchFrame, PitchTracker, rms } from './pitch';
import workletUrl from './pitch-worklet.ts?worker&url';

export type MicStatus = 'idle' | 'starting' | 'calibrating' | 'on' | 'error';

/** Frames (~11 ms cada) usados para medir o ruído ambiente antes de liberar o pitch. */
const CALIBRATION_FRAMES = 45;

/**
 * N microfones → um AudioContext, um AudioWorklet + pitchy por mic. Processamento do navegador
 * (eco, ruído, ganho) desligado: distorce o pitch e adiciona latência. Os primeiros ~0,5 s de
 * cada mic medem o ruído da sala e definem o noise gate dele (≈ +10 dB acima do piso).
 * `onFrame(mic, frame)`: `mic` é o índice na lista passada a `start`.
 */
export function useMics(onFrame: (mic: number, f: PitchFrame) => void) {
  const [status, setStatus] = useState<MicStatus>('idle');
  const [error, setError] = useState<string | null>(null);
  const cbRef = useRef(onFrame);
  cbRef.current = onFrame;
  const cleanup = useRef<(() => void) | null>(null);

  const stop = useCallback(() => {
    cleanup.current?.();
    cleanup.current = null;
    setStatus('idle');
  }, []);

  const start = useCallback(
    async (deviceIds: (string | null)[]) => {
      stop();
      setStatus('starting');
      setError(null);
      const streams: MediaStream[] = [];
      let ctx: AudioContext | null = null;
      try {
        for (const id of deviceIds) {
          streams.push(
            await navigator.mediaDevices.getUserMedia({
              audio: {
                deviceId: id ? { exact: id } : undefined,
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
              },
            }),
          );
        }
        ctx = new AudioContext({ latencyHint: 'interactive' });
        await ctx.audioWorklet.addModule(workletUrl);
        // Saída muda até o destination: garante que o grafo seja processado.
        const mute = ctx.createGain();
        mute.gain.value = 0;
        mute.connect(ctx.destination);
        let pending = streams.length;
        setStatus('calibrating');
        const nodes = streams.map((stream, mic) => {
          const node = new AudioWorkletNode(ctx!, 'pitch-collector', {
            channelCount: 1,
            channelCountMode: 'explicit',
          });
          ctx!.createMediaStreamSource(stream).connect(node).connect(mute);
          const tracker = new PitchTracker(ctx!.sampleRate);
          const floor: number[] = [];
          node.port.onmessage = (e: MessageEvent<Float32Array>) => {
            if (floor.length < CALIBRATION_FRAMES) {
              floor.push(rms(e.data));
              if (floor.length === CALIBRATION_FRAMES) {
                floor.sort((a, b) => a - b);
                tracker.gate = Math.min(0.05, Math.max(0.004, floor[floor.length >> 1]! * 3.2));
                if (--pending === 0) setStatus('on');
              }
              return;
            }
            cbRef.current(mic, tracker.analyze(e.data));
          };
          return node;
        });

        const c = ctx;
        cleanup.current = () => {
          for (const n of nodes) n.port.onmessage = null;
          for (const s of streams) for (const t of s.getTracks()) t.stop();
          void c.close();
        };
      } catch (e) {
        for (const s of streams) for (const t of s.getTracks()) t.stop();
        void ctx?.close();
        const err = e as DOMException;
        setError(
          err.name === 'NotAllowedError'
            ? 'Permissão do microfone negada. Libere no cadeado da barra de endereço.'
            : err.name === 'NotFoundError' || err.name === 'OverconstrainedError'
              ? 'Microfone não encontrado. Confira a conexão ou escolha outro em Ajustes.'
              : `Falha ao abrir microfone: ${err.message}`,
        );
        setStatus('error');
      }
    },
    [stop],
  );

  useEffect(() => stop, [stop]);

  return { status, error, start, stop };
}
