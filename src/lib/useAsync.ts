import { useCallback, useEffect, useState } from 'react';

const same = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i]);

/**
 * Busca simples com estados explícitos (nada carrega em silêncio). `loading` já é verdadeiro no
 * render em que as dependências mudam (sem um render de "vazio" antes), e `reload` refaz a busca
 * mantendo o dado anterior até a resposta chegar.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [tick, setTick] = useState(0);
  const [done, setDone] = useState<{ deps: unknown[]; tick: number; data?: T; error?: Error }>();
  const settled = !!done && done.tick === tick && same(done.deps, deps);
  // biome-ignore lint/correctness/useExhaustiveDependencies: deps repassadas pelo chamador.
  useEffect(() => {
    let alive = true;
    fn().then(
      (data) => alive && setDone({ deps, tick, data }),
      (error: Error) => alive && setDone({ deps, tick, error }),
    );
    return () => {
      alive = false;
    };
  }, [...deps, tick]);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data: done?.data, error: settled ? done.error : undefined, loading: !settled, reload };
}
