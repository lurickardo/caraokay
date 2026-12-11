import { useMemo } from 'react';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import { type QueueEntry, useQueue } from '@/stores/queueStore';

/** Fila na ordem de cantar (a ordem guardada; ver `useQueue`). */
export function useOrderedQueue(excludeId?: string | null): QueueEntry[] {
  const entries = useQueue((s) => s.entries);
  return useMemo(() => entries.filter((e) => e.id !== excludeId), [entries, excludeId]);
}

/** Adiciona na posição do rodízio, contando quem já cantou na noite. */
export function useAddToQueue() {
  const add = useQueue((s) => s.add);
  const night = useAsync(() => api.night(), []);
  return (e: Parameters<typeof add>[0]) =>
    add(e, Object.fromEntries((night.data?.players ?? []).map((p) => [p.player, p.songs])));
}

export const singerNames = (e: Pick<QueueEntry, 'singers'>) =>
  e.singers.map((s) => s.name).join(' e ');
