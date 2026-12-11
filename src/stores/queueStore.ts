import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Mode, Singer } from '@/lib/performance';
import { rotate } from '@/lib/rotation';
import type { Difficulty } from '@/lib/scoring';

export interface QueueEntry {
  id: string;
  songId: string;
  title: string;
  artist: string;
  videoId: string;
  mode: Mode;
  singers: Singer[];
  difficulty: Difficulty;
  addedAt: number;
}

const people = (names: string[]) =>
  names
    .map((n) => n.trim().toLowerCase())
    .sort()
    .join('|');

/**
 * Vez cumprida: tira a entrada que tocou e qualquer outra da mesma música com as mesmas
 * pessoas (enfileirada duas vezes, ou cantada por fora da fila com Ctrl+Enter).
 */
export const withoutSung = (
  entries: QueueEntry[],
  id: string | null,
  songId: string,
  names: string[],
) => {
  const who = people(names);
  return entries.filter(
    (e) => e.id !== id && !(e.songId === songId && people(e.singers.map((s) => s.name)) === who),
  );
};

/**
 * Onde um pedido novo entra: na posição que o rodízio daria (quem cantou menos vai antes),
 * sem mexer na ordem dos que já estão na fila (o operador pode ter reorganizado).
 */
export function insertFair(
  entries: QueueEntry[],
  entry: QueueEntry,
  sungTonight: Record<string, number>,
): QueueEntry[] {
  const fair = rotate([...entries, entry], sungTonight);
  const ahead = new Set(fair.slice(0, fair.indexOf(entry)).map((e) => e.id));
  // Logo depois do último da fila atual que o rodízio põe na frente dele.
  let at = 0;
  entries.forEach((e, i) => {
    if (ahead.has(e.id)) at = i + 1;
  });
  return [...entries.slice(0, at), entry, ...entries.slice(at)];
}

/** Move `id` para a posição `to` (0 = próxima). */
export function moveTo(entries: QueueEntry[], id: string, to: number): QueueEntry[] {
  const from = entries.findIndex((e) => e.id === id);
  if (from < 0) return entries;
  const out = entries.filter((e) => e.id !== id);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, entries[from]!);
  return out;
}

interface Queue {
  /** Na ordem em que vão cantar. */
  entries: QueueEntry[];
  add: (e: Omit<QueueEntry, 'id' | 'addedAt'>, sungTonight?: Record<string, number>) => QueueEntry;
  remove: (id: string) => void;
  move: (id: string, to: number) => void;
  /** Troca os nomes de quem canta (mesma ordem dos cantores; vazio mantém o antigo). */
  rename: (id: string, names: string[]) => void;
  clear: () => void;
  sung: (id: string | null, songId: string, names: string[]) => void;
}

/**
 * Fila da festa, já na ordem de cantar: o rodízio decide onde cada pedido entra e o operador
 * pode reordenar à vontade. Persistida no navegador: sobrevive a recarregar a página.
 */
export const useQueue = create<Queue>()(
  persist(
    (set) => ({
      entries: [],
      add: (e, sungTonight = {}) => {
        const entry = { ...e, id: crypto.randomUUID(), addedAt: Date.now() };
        set((s) => ({ entries: insertFair(s.entries, entry, sungTonight) }));
        return entry;
      },
      remove: (id) => set((s) => ({ entries: s.entries.filter((x) => x.id !== id) })),
      move: (id, to) => set((s) => ({ entries: moveTo(s.entries, id, to) })),
      rename: (id, names) =>
        set((s) => ({
          entries: s.entries.map((e) =>
            e.id === id
              ? {
                  ...e,
                  singers: e.singers.map((x, k) => ({
                    ...x,
                    name: names[k]?.trim().slice(0, 40) || x.name,
                  })),
                }
              : e,
          ),
        })),
      clear: () => set({ entries: [] }),
      sung: (id, songId, names) =>
        set((s) => ({ entries: withoutSung(s.entries, id, songId, names) })),
    }),
    { name: 'caraokay-fila' },
  ),
);
