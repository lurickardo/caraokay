import { DemucsProcessor } from 'demucs-web';
import * as ort from 'onnxruntime-web/webgpu';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url';

// Separação de voz (HTDemucs) no próprio navegador, via WebGPU. Sem COOP/COEP: o iframe do
// YouTube quebraria com isolamento, então WASM fica em 1 thread e o trabalho pesado vai na GPU.
// Medido num M3: música de 3:53 em ~57 s.

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm };

export type ToWorker = { left: Float32Array; right: Float32Array };
export type FromWorker =
  | { type: 'prepare' }
  | { type: 'model'; p: number }
  | { type: 'progress'; p: number }
  | { type: 'done'; left: Float32Array; right: Float32Array }
  | { type: 'error'; message: string };

const post = (m: FromWorker, transfer: Transferable[] = []) => postMessage(m, { transfer });
let ready: Promise<DemucsProcessor> | null = null;

function processor() {
  ready ??= (async () => {
    if (!('gpu' in navigator))
      throw new Error('este navegador não tem WebGPU: use o Chrome atualizado');
    const p = new DemucsProcessor({
      ort,
      sessionOptions: { executionProviders: ['webgpu'] },
      onDownloadProgress: (loaded: number, total: number) =>
        post({ type: 'model', p: total ? loaded / total : 0 }),
      onProgress: ({ progress }: { progress: number }) => post({ type: 'progress', p: progress }),
    });
    await p.loadModel('/api/model');
    return p;
  })();
  // Falhou ao carregar → próxima tentativa recomeça do zero.
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  try {
    const { left, right } = e.data;
    post({ type: 'prepare' }); // compilar WebGPU/ONNX antes do 1º evento do modelo não tem medida
    const r = await (await processor()).separate(left, right);
    // Instrumental = mistura − voz: mantém tudo que o modelo não reconheceu como voz.
    for (let i = 0; i < left.length; i++) {
      left[i]! -= r.vocals.left[i]!;
      right[i]! -= r.vocals.right[i]!;
    }
    post({ type: 'done', left, right }, [left.buffer, right.buffer]);
  } catch (err) {
    post({ type: 'error', message: (err as Error)?.message ?? String(err) });
  }
};
