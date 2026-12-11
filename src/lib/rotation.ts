// Rodízio justo da fila: a próxima é de quem cantou menos na noite (contando o que já está
// na frente da fila); empate fica com quem chegou antes. Conta pelo 1º cantor da entrada.

export interface Queued {
  singers: { name: string }[];
  addedAt: number;
}

const key = (name: string) => name.trim().toLocaleLowerCase('pt-BR');

export function rotate<T extends Queued>(entries: T[], sungTonight: Record<string, number>): T[] {
  const count = new Map(Object.entries(sungTonight).map(([k, v]) => [key(k), v]));
  const left = [...entries].sort((a, b) => a.addedAt - b.addedAt);
  const out: T[] = [];
  // ponytail: O(n²) — fila de festa tem dezenas de entradas, não milhares.
  while (left.length) {
    let best = 0;
    for (let i = 1; i < left.length; i++) {
      const c = count.get(key(left[i]!.singers[0]?.name ?? '')) ?? 0;
      if (c < (count.get(key(left[best]!.singers[0]?.name ?? '')) ?? 0)) best = i;
    }
    const [e] = left.splice(best, 1);
    const k = key(e!.singers[0]?.name ?? '');
    count.set(k, (count.get(k) ?? 0) + 1);
    out.push(e!);
  }
  return out;
}
