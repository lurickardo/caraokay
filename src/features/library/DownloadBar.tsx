import type { GenerateStage, ImportStage } from '@/lib/api';
import { cn } from '@/lib/cn';

// Cada etapa real ocupa um trecho da barra. Dentro do trecho a barra só anda com progresso
// MEDIDO (`p` do servidor: bytes do yt-dlp, barras do UltraSinger). Etapa sem medida fica no
// começo do trecho e mostra o trecho indeterminado (DESIGN.md § Loading): nada sobe por tempo.
type Stage = ImportStage | GenerateStage | 'start';
type Track = {
  span: Partial<Record<Stage, [number, number, string]>>;
  steps: { label: string; until: number }[];
};

const SPAN: Track['span'] = {
  start: [0, 0.06, 'Pedindo ao catálogo'],
  download: [0.06, 0.72, 'Baixando a partitura'],
  fallback: [0.3, 0.72, 'Catálogo lento, buscando direto no GitHub'],
  validate: [0.78, 0.9, 'Conferindo notas e vídeo'],
  save: [0.9, 0.97, 'Guardando no aparelho'],
  done: [1, 1, 'Pronto, abrindo a música'],
};
const STEPS: Track['steps'] = [
  { label: 'catálogo', until: 0.06 },
  { label: 'partitura', until: 0.78 },
  { label: 'conferência', until: 1 },
];

// Gerar com o UltraSinger: encaixar a letra no áudio (Whisper + alinhamento) é a etapa mais longa.
const GENERATE: Track = {
  span: {
    start: [0, 0.03, 'Chamando o gerador'],
    download: [0.03, 0.1, 'Baixando o áudio do vídeo'],
    lyrics: [0.1, 0.12, 'Procurando a letra'],
    separate: [0.12, 0.3, 'Separando a voz da música'],
    transcribe: [0.3, 0.78, 'Encaixando a letra no áudio, leva alguns minutos'],
    pitch: [0.78, 0.93, 'Medindo as notas cantadas'],
    write: [0.93, 0.96, 'Montando a partitura'],
    save: [0.96, 0.99, 'Guardando no aparelho'],
    done: [1, 1, 'Pronto, abrindo a música'],
  },
  steps: [
    { label: 'áudio', until: 0.12 },
    { label: 'voz', until: 0.3 },
    { label: 'letra', until: 0.78 },
    { label: 'notas', until: 1 },
  ],
};
// 1ª geração instala o gerador (server/ultrasinger.ts): barra própria antes da do GENERATE.
// Downloads medidos; instalar as bibliotecas (uv) não dá medida, fica indeterminado.
const SETUP: Track = {
  span: {
    'setup-uv': [0, 0.04, 'Baixando o instalador do gerador'],
    'setup-code': [0.04, 0.12, 'Baixando o gerador (só na 1ª vez)'],
    'setup-deps': [
      0.12,
      0.12,
      'Instalando o gerador: Python e bibliotecas, ~1,3 GB, vários minutos',
    ],
  },
  steps: [
    { label: 'baixar', until: 0.12 },
    { label: 'instalar', until: 1 },
  ],
};
const IMPORT: Track = { span: SPAN, steps: STEPS };
const trackOf = (s: DownloadState) =>
  s.kind !== 'generate' ? IMPORT : s.stage.startsWith('setup-') ? SETUP : GENERATE;
const spanOf = (s: DownloadState) => trackOf(s).span[s.stage] ?? [0, 0, ''];

export interface DownloadState {
  stage: Stage;
  /** Progresso medido dentro da etapa (0..1); ausente = etapa sem medida. */
  p?: number;
  error?: string;
  kind?: 'import' | 'generate';
}

/** Camada de progresso por cima da linha da música: a linha inteira enche como uma nota cantada. */
export function DownloadFill({ state, p }: { state: DownloadState; p: number }) {
  return (
    <>
      <span
        aria-hidden
        className={cn(
          'pointer-events-none absolute inset-0 origin-left transition-transform duration-200 ease-out',
          state.error ? 'bg-miss/10' : 'bg-spot/[.13]',
        )}
        style={{ transform: `scaleX(${state.error ? 1 : p})` }}
      />
      <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-line">
        <span
          className={cn(
            'absolute inset-0 origin-left transition-transform duration-200 ease-out',
            state.error ? 'bg-miss' : 'bg-spot',
          )}
          style={{ transform: `scaleX(${state.error ? 1 : p})` }}
        />
        {state.p === undefined && !state.error && state.stage !== 'done' && (
          <span className="absolute inset-0 overflow-hidden">
            <span className="absolute inset-y-0 left-0 w-[28%] animate-[indeterminate_1.4s_var(--ease-out)_infinite] bg-fg/60" />
          </span>
        )}
        {trackOf(state)
          .steps.slice(0, -1)
          .map((s) => (
            <span
              key={s.label}
              className="absolute -top-1 h-[11px] w-px bg-fg/50"
              style={{ left: `${s.until * 100}%` }}
            />
          ))}
      </span>
    </>
  );
}

/** Texto da etapa + etapas + porcentagem, no lugar dos metadados da linha. */
export function DownloadStatus({ state, p }: { state: DownloadState; p: number }) {
  const { steps } = trackOf(state);
  if (state.error) {
    return (
      <span role="alert" className="block text-[15px] text-miss">
        {state.error}. Enter tenta de novo.
      </span>
    );
  }
  return (
    <span className="block" role="status" aria-live="polite">
      <span className="block text-[15px] text-fg">{spanOf(state)[2]}…</span>
      <span className="mt-0.5 flex gap-4 text-[13px]">
        {steps.map((s, i) => {
          const from = steps[i - 1]?.until ?? 0;
          return (
            <span
              key={s.label}
              className={cn(
                'transition-colors duration-200',
                p >= s.until ? 'text-spot' : p >= from ? 'font-semibold text-fg' : 'text-muted',
              )}
            >
              {s.label}
            </span>
          );
        })}
      </span>
    </span>
  );
}

export function DownloadPercent({ state, p }: { state: DownloadState; p: number }) {
  if (state.error) return null;
  return (
    <span className="text-[2rem] font-extralight leading-none text-fg">{Math.round(p * 100)}%</span>
  );
}

/** Progresso 0..1: início do trecho da etapa + o que o servidor mediu dentro dela. */
export function downloadProgress(state: DownloadState) {
  if (state.error) return spanOf(state)[0];
  const [from, to] = spanOf(state);
  return from + (to - from) * Math.min(1, Math.max(0, state.p ?? 0));
}
