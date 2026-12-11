import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Mode, Singer } from '@/lib/performance';
import type { Difficulty } from '@/lib/scoring';

// Antes do `create()`: ele roda na carga do módulo e usa o padrão.
export const METER_VH_DEFAULT = 20;
export const METER_VH_MIN = 12;
export const METER_VH_MAX = 55;
export const MAX_MICS = 4;

export interface Mic {
  /** null = padrão do sistema. */
  deviceId: string | null;
  /** Apelido mostrado na festa ("Mic vermelho"). */
  name: string;
}

interface Session {
  difficulty: Difficulty;
  /** Microfones da festa, na ordem; cantor aponta para o índice. */
  mics: Mic[];
  /** Atraso medido (ms) por aparelho; ausente = ainda não medido (a tela de canto mede). */
  latencyByDevice: Record<string, number>;
  /** Último formulário da tela inicial. */
  mode: Mode;
  singers: Singer[];
  /** Altura do medidor de afinação em % da altura da tela (ajustável arrastando). */
  meterVh: number;
  /** Efeitos sonoros de menu/resultado (nunca tocam durante a música). */
  sfxVolume: number;
  sfxMuted: boolean;
  /** Menos movimento forçado no jogo (além do `prefers-reduced-motion` do sistema). */
  lessMotion: boolean;
  set: (patch: Partial<Omit<Session, 'set'>>) => void;
}

export const latencyKey = (deviceId: string | null) => deviceId ?? 'padrao';
/** Atraso usado quando o aparelho nunca foi medido (só para não travar). */
export const LATENCY_FALLBACK = 150;

export const useSession = create<Session>()(
  persist(
    (set) => ({
      difficulty: 'easy',
      mics: [{ deviceId: null, name: 'Mic 1' }],
      latencyByDevice: {},
      mode: 'solo',
      // Rodada começa vazia: quem canta vem da turma (assistente de rodada).
      singers: [],
      meterVh: METER_VH_DEFAULT,
      sfxVolume: 0.6,
      sfxMuted: false,
      lessMotion: false,
      set: (patch) => set(patch),
    }),
    {
      name: 'caraokay-session',
      version: 2,
      // v0 tinha um mic só (deviceId/latencyMs) e um nome (player); v1 guardava cantor sem nome.
      migrate: (old, version) => {
        const o = old as Record<string, unknown>;
        const named = (list: unknown) =>
          ((list as { name: string }[] | undefined) ?? []).filter((s) => s.name?.trim());
        if (version > 0) return { ...o, singers: named(o.singers) };
        const deviceId = (o.deviceId as string | null) ?? null;
        const latency = o.latencyMs as number | undefined;
        return {
          ...o,
          mics: [{ deviceId, name: 'Mic 1' }],
          // 150 era o chute padrão, não medição: deixa a calibração automática rodar.
          latencyByDevice: latency && latency !== 150 ? { [latencyKey(deviceId)]: latency } : {},
          mode: 'solo',
          singers: named([{ name: (o.player as string) ?? '', mic: 0 }]),
        };
      },
    },
  ),
);

export const DIFFICULTY_LABEL: Record<Difficulty, string> = {
  easy: 'Fácil',
  medium: 'Médio',
  hard: 'Difícil',
};
