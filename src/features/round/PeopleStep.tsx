import { ArrowLeftRight, Check, Shuffle } from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Shape } from '@/components/ui/Shape';
import { SINGER_TONES, type SingerTone } from '@/features/sing/highway';
import { cn } from '@/lib/cn';
import { SPRING } from '@/lib/motion';
import {
  LIMITS,
  MODE_INFO,
  MODE_LABEL,
  type Mode,
  type Singer,
  shuffleTeams,
} from '@/lib/performance';
import type { Difficulty } from '@/lib/scoring';
import { NAME_MAX, type Person, useRoster } from '@/stores/rosterStore';
import { DIFFICULTY_LABEL, useSession } from '@/stores/sessionStore';

export const TEXT_TONE: Record<SingerTone, string> = {
  p1: 'text-p1',
  p2: 'text-p2',
  p3: 'text-p3',
  p4: 'text-p4',
};
const BORDER_TONE: Record<SingerTone, string> = {
  p1: 'border-p1',
  p2: 'border-p2',
  p3: 'border-p3',
  p4: 'border-p4',
};
/** Cor de quem canta: vaga na rodada (até 4) ou time no passa o mic. */
export const toneOf = (mode: Mode, s: Singer, i: number): SingerTone =>
  SINGER_TONES[(mode === 'passa' ? (s.team ?? 0) : i) % 4]!;

const LEVELS: Difficulty[] = ['easy', 'medium', 'hard'];
/** Dificuldade explicada pelo efeito (pesquisa: SingStar, Rock Band). */
export const DIFFICULTY_HINT: Record<Difficulty, string> = {
  easy: 'chegar perto da nota já vale',
  medium: 'precisa acertar o tom',
  hard: 'cada nota conta',
};
/** Largura da faixa de tolerância (semitons de crédito cheio em scoring.TOLERANCE) para a prévia. */
const BAND: Record<Difficulty, string> = { easy: 'w-6', medium: 'w-4', hard: 'w-2' };

const asSinger = (p: Person, team?: 0 | 1): Singer => ({
  name: p.name,
  mic: p.mic,
  difficulty: p.difficulty,
  shape: p.shape,
  team,
});

/**
 * Passo 2: quem canta. Toca nas pessoas da turma (sem digitar de novo); quem chegou agora entra
 * com um nome. Dificuldade e mic por pessoa num chip; times com sorteio e toque para trocar.
 */
export function PeopleStep({ mode }: { mode: Mode }) {
  const { singers, mics, set } = useSession();
  const { people, add, update } = useRoster();
  const [draft, setDraft] = useState('');
  const [min, max] = LIMITS[mode];
  const chosen = (p: Person) => singers.findIndex((s) => s.name === p.name);
  const setSingers = (next: Singer[]) => set({ singers: next });

  const toggle = (p: Person) => {
    const at = chosen(p);
    if (at >= 0) return setSingers(singers.filter((_, i) => i !== at));
    // Solo troca a pessoa; nos outros modos, cheio = troca o primeiro escolhido.
    const base = mode === 'solo' ? [] : singers.length >= max ? singers.slice(1) : singers;
    const team = mode === 'passa' ? ((base.length % 2) as 0 | 1) : undefined;
    setSingers([...base, asSinger(p, team)]);
  };

  const addPerson = () => {
    const name = draft.trim();
    if (!name) return;
    const existing = people.find(
      (p) => p.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'),
    );
    const p = existing ?? add(name);
    setDraft('');
    if (chosen(p) < 0) toggle(p);
  };

  const patch = (i: number, change: Partial<Singer>) => {
    const s = singers[i]!;
    setSingers(singers.map((x, k) => (k === i ? { ...x, ...change } : x)));
    // Dificuldade e mic ficam lembrados na pessoa para a próxima rodada.
    const p = people.find((x) => x.name === s.name);
    if (p && (change.difficulty || change.mic !== undefined))
      update(p.id, {
        ...(change.difficulty && { difficulty: change.difficulty }),
        ...(change.mic !== undefined && { mic: change.mic }),
      });
  };
  const cycle = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length]!;

  return (
    <div className="flex flex-col gap-8">
      <p className="text-[15px] text-muted">
        {MODE_LABEL[mode]}, {MODE_INFO[mode].people}. Toque em quem vai cantar
        {mode === 'solo' ? '.' : `, na ordem. Mínimo ${min}${max > min ? `, máximo ${max}` : ''}.`}
      </p>

      <section aria-labelledby="turma-titulo">
        <h2 id="turma-titulo" className="mb-2 text-[13px] font-semibold text-muted">
          Turma
        </h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {people.map((p) => {
            const at = chosen(p);
            const tone = at >= 0 ? toneOf(mode, singers[at]!, at) : null;
            return (
              <li key={p.id}>
                <Button
                  variant="outline"
                  aria-pressed={at >= 0}
                  onClick={() => toggle(p)}
                  className={cn(
                    'h-14 w-full justify-start gap-3 px-3 text-lg font-extrabold [font-stretch:85%]',
                    tone && ['border-2 bg-raise', BORDER_TONE[tone]],
                  )}
                >
                  <Shape
                    id={p.shape}
                    className={cn('h-6 w-6', tone ? TEXT_TONE[tone] : 'text-muted')}
                  />
                  <span className="truncate">{p.name}</span>
                  {at >= 0 && <Check className="ml-auto h-5 w-5 text-fg" aria-hidden />}
                </Button>
              </li>
            );
          })}
          <li className="col-span-2 flex gap-2 sm:col-span-3 lg:col-span-4">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value.slice(0, NAME_MAX))}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addPerson();
                }
              }}
              autoCapitalize="words"
              enterKeyHint="done"
              placeholder={people.length ? 'Chegou alguém? Nome' : 'nome no ranking'}
              aria-label="Nome de quem vai entrar na turma"
              className="h-14 min-w-0 flex-1 border-b border-line bg-transparent px-1 text-xl font-extrabold [font-stretch:85%] placeholder:font-light placeholder:text-muted/60"
            />
            <Button variant="outline" className="h-14" disabled={!draft.trim()} onClick={addPerson}>
              Adicionar
            </Button>
          </li>
        </ul>
      </section>

      {singers.length > 0 && (
        <section aria-labelledby="rodada-titulo" className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <h2 id="rodada-titulo" className="mr-auto text-[13px] font-semibold text-muted">
              Na rodada
            </h2>
            {mode === 'passa' && singers.length >= 2 && (
              <Button variant="primary" onClick={() => setSingers(shuffleTeams(singers))}>
                <Shuffle className="h-4 w-4" aria-hidden />
                Sortear times
              </Button>
            )}
          </div>
          <LayoutGroup>
            <div className={cn(mode === 'passa' && 'grid gap-4 sm:grid-cols-2')}>
              {(mode === 'passa' ? ([0, 1] as const) : [null]).map((team) => {
                const rows = singers
                  .map((s, i) => ({ s, i }))
                  .filter(({ s }) => team === null || (s.team ?? 0) === team);
                return (
                  <div key={team ?? 'all'} className="flex flex-col">
                    {team !== null && (
                      <h3
                        className={cn(
                          'mb-1 flex items-center gap-2 text-lg font-extrabold',
                          TEXT_TONE[SINGER_TONES[team]!],
                        )}
                      >
                        <Shape id={team ? 'triangle' : 'circle'} className="h-4 w-4" />
                        Time {team + 1}
                        <span className="text-[13px] font-semibold text-muted">
                          {rows.length} {rows.length === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                      </h3>
                    )}
                    <ol className="flex flex-col border-t border-line">
                      {rows.map(({ s, i }) => {
                        const tone = toneOf(mode, s, i);
                        const d = s.difficulty ?? 'easy';
                        return (
                          <motion.li
                            key={s.name}
                            // Trocar de time: a pessoa desliza para a outra coluna (mesmo layoutId).
                            layoutId={`na-rodada-${s.name}`}
                            initial={{ opacity: 0, scale: 0.95 }}
                            animate={{ opacity: 1, scale: 1 }}
                            transition={SPRING.snappy}
                            className="flex min-h-14 flex-wrap items-center gap-2 border-b border-line py-2"
                          >
                            <Shape
                              id={s.shape ?? 'circle'}
                              className={cn('h-6 w-6', TEXT_TONE[tone])}
                            />
                            <span
                              className={cn(
                                'mr-auto truncate text-lg font-extrabold [font-stretch:85%]',
                                TEXT_TONE[tone],
                              )}
                            >
                              {s.name}
                            </span>
                            <Button
                              variant="ghost"
                              title="Tocar troca a dificuldade"
                              aria-label={`Dificuldade de ${s.name}: ${DIFFICULTY_LABEL[d]}. Trocar`}
                              onClick={() => patch(i, { difficulty: cycle(LEVELS, d) })}
                              className="gap-2 text-fg"
                            >
                              <span
                                aria-hidden
                                className="flex h-3 w-8 items-center justify-center bg-surface"
                              >
                                <span className={cn('h-full bg-hit', BAND[d])} />
                              </span>
                              {DIFFICULTY_LABEL[d]}
                            </Button>
                            {mics.length > 1 && (
                              <Button
                                variant="ghost"
                                title="Tocar troca o microfone"
                                aria-label={`Microfone de ${s.name}: ${mics[s.mic]?.name}. Trocar`}
                                onClick={() => patch(i, { mic: (s.mic + 1) % mics.length })}
                                className="text-fg"
                              >
                                {mics[s.mic]?.name ?? `Mic ${s.mic + 1}`}
                              </Button>
                            )}
                            {mode === 'passa' && (
                              <Button
                                variant="ghost"
                                size="icon"
                                title="Trocar de time"
                                aria-label={`Passar ${s.name} para o time ${(s.team ?? 0) === 0 ? 2 : 1}`}
                                onClick={() => patch(i, { team: (s.team ?? 0) === 0 ? 1 : 0 })}
                              >
                                <ArrowLeftRight className="h-5 w-5" />
                              </Button>
                            )}
                          </motion.li>
                        );
                      })}
                    </ol>
                  </div>
                );
              })}
            </div>
          </LayoutGroup>
          <p className="text-[13px] text-muted">
            {LEVELS.map((l) => `${DIFFICULTY_LABEL[l]}: ${DIFFICULTY_HINT[l]}`).join('. ')}.
          </p>
        </section>
      )}
    </div>
  );
}
