import { create } from 'zustand';
import { api } from '@/lib/api';
import type { FromWorker } from './separator.worker';
import { encodeWav } from './wav';

// Trilha sem voz é obrigatória: cada música passa por aqui antes de poder ser cantada.
// Um job por vez (a GPU é uma só); a fila da festa enfileira a próxima enquanto a atual toca.

export type JobStage =
  | 'queued'
  | 'audio'
  | 'load'
  | 'decode'
  | 'prepare'
  | 'model'
  | 'separate'
  | 'store'
  | 'encode'
  | 'done';
export interface Job {
  stage: JobStage;
  /** Progresso medido da etapa (0..1); ausente = etapa sem medida (barra indeterminada). */
  p?: number;
  error?: string;
}

export const useJobs = create<{ jobs: Record<string, Job> }>(() => ({ jobs: {} }));
const put = (id: string, job: Job) => useJobs.setState((s) => ({ jobs: { ...s.jobs, [id]: job } }));

let worker: Worker | null = null;
let chain: Promise<unknown> = Promise.resolve();
const pending = new Map<string, Promise<void>>();

/** Garante a trilha sem voz da música. Repetir a chamada devolve o mesmo job. */
export function ensureInstrumental(id: string): Promise<void> {
  const running = pending.get(id);
  if (running) return running;
  if (useJobs.getState().jobs[id]?.stage !== 'done') put(id, { stage: 'queued' });
  const job = chain.then(() => run(id));
  chain = job.catch(() => {});
  pending.set(id, job);
  job.then(
    () => pending.delete(id),
    (e: Error) => {
      pending.delete(id);
      put(id, { ...(useJobs.getState().jobs[id] ?? { stage: 'queued' }), error: e.message });
    },
  );
  return job;
}

/** Lê o corpo da resposta contando bytes; `p` só existe se o servidor mandou Content-Length. */
async function readBody(res: Response, onP: (p?: number) => void): Promise<ArrayBuffer> {
  const total = Number(res.headers.get('content-length'));
  if (!res.body || !total) return res.arrayBuffer();
  const chunks: Uint8Array[] = [];
  let got = 0;
  const reader = res.body.getReader();
  for (let c = await reader.read(); !c.done; c = await reader.read()) {
    chunks.push(c.value);
    got += c.value.length;
    onP(Math.min(1, got / total));
  }
  const all = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.length;
  }
  return all.buffer;
}

/** PUT com progresso real do envio (fetch não mede upload). */
function putWithProgress(url: string, body: ArrayBuffer, onP: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.upload.onprogress = (e) => e.lengthComputable && onP(e.loaded / e.total);
    x.onload = () =>
      x.status >= 200 && x.status < 300
        ? resolve()
        : reject(new Error(`servidor não guardou a trilha (${x.status})`));
    x.onerror = () => reject(new Error('sem resposta do servidor'));
    x.send(body);
  });
}

async function run(id: string) {
  if ((await api.song(id)).instrumental) return put(id, { stage: 'done' });
  put(id, { stage: 'audio' });
  await api.fetchAudio(id, (p) => put(id, { stage: 'audio', p }));
  put(id, { stage: 'load' });
  const res = await fetch(`/api/songs/${id}/original`);
  if (!res.ok) throw new Error('áudio original sumiu do servidor');
  const bytes = await readBody(res, (p) => put(id, { stage: 'load', p }));
  put(id, { stage: 'decode' });
  // Decodifica já em 44,1 kHz estéreo, o formato do modelo.
  const audio = await new OfflineAudioContext(2, 1, 44100).decodeAudioData(bytes);
  const left = audio.getChannelData(0).slice();
  const right = (audio.numberOfChannels > 1 ? audio.getChannelData(1) : left).slice();
  put(id, { stage: 'prepare' });
  const out = await separate(id, left, right);
  put(id, { stage: 'store', p: 0 });
  await putWithProgress(
    `/api/songs/${id}/instrumental`,
    encodeWav(out.left, out.right, 44100),
    // Enviado tudo: falta o servidor converter (ffmpeg), sem medida.
    (p) => put(id, p >= 1 ? { stage: 'encode' } : { stage: 'store', p }),
  );
  put(id, { stage: 'done' });
}

function separate(id: string, left: Float32Array, right: Float32Array) {
  worker ??= new Worker(new URL('./separator.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise<{ left: Float32Array; right: Float32Array }>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'prepare') put(id, { stage: 'prepare' });
      else if (m.type === 'model') put(id, { stage: 'model', p: m.p });
      else if (m.type === 'progress') put(id, { stage: 'separate', p: m.p });
      else if (m.type === 'done') resolve(m);
      else reject(new Error(`separação falhou: ${m.message}`));
    };
    w.onerror = (e) => reject(new Error(`separação falhou: ${e.message}`));
    w.postMessage({ left, right }, [left.buffer, right.buffer]);
  });
}

/** Progresso total 0..1 do job: início do trecho da etapa + o que foi medido dentro dela. */
export function jobProgress(job: Job): number {
  const span: Record<JobStage, [number, number]> = {
    queued: [0, 0],
    audio: [0, 0.1],
    load: [0.1, 0.14],
    decode: [0.14, 0.16],
    prepare: [0.16, 0.2],
    model: [0.2, 0.3],
    separate: [0.3, 0.9],
    store: [0.9, 0.96],
    encode: [0.96, 0.99],
    done: [1, 1],
  };
  const [from, to] = span[job.stage];
  return from + (to - from) * (job.p ?? 0);
}

export const JOB_LABEL: Record<JobStage, string> = {
  queued: 'Esperando a vez para tirar a voz',
  audio: 'Baixando o áudio do vídeo',
  load: 'Trazendo o áudio para o navegador',
  decode: 'Lendo o áudio',
  prepare: 'Preparando a placa de vídeo',
  model: 'Baixando o separador de voz (só na 1ª vez, 180 MB)',
  separate: 'Tirando a voz da música',
  store: 'Enviando a trilha sem voz',
  encode: 'Convertendo a trilha sem voz',
  done: 'Trilha sem voz pronta',
};
