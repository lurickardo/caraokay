import { expect, test } from 'bun:test';
import { roundProblem, type Singer, shuffleTeams } from '../src/lib/performance';

const s = (name: string, team?: 0 | 1): Singer => ({ name, mic: 0, team });

test('rodada diz o que falta em frase de botão', () => {
  expect(roundProblem('solo', [])).toBe('Escolha mais 1 pessoa');
  expect(roundProblem('duelo', [s('Ana')])).toBe('Escolha mais 1 pessoa');
  expect(roundProblem('passa', [])).toBe('Escolha mais 2 pessoas');
  expect(roundProblem('passa', [s('Ana', 0), s('Bia', 0)])).toBe(
    'Cada time precisa de pelo menos uma pessoa',
  );
  expect(roundProblem('dueto', [s('Ana'), s('Bia'), s('Caio')])).toBe('Dueto é para até 2');
  expect(roundProblem('duelo', [s('Ana'), s('Bia')])).toBeNull();
});

test('sorteio de times é equilibrado e mantém todo mundo', () => {
  for (let n = 2; n <= 8; n++) {
    const people = Array.from({ length: n }, (_, i) => s(`P${i}`));
    const out = shuffleTeams(people);
    const a = out.filter((x) => x.team === 0).length;
    expect(Math.abs(a - (n - a))).toBeLessThanOrEqual(1);
    expect(out.map((x) => x.name)).toEqual(people.map((x) => x.name));
  }
});
