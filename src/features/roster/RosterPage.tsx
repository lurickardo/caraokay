import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Shape, SHAPE_LABEL } from '@/components/ui/Shape';
import { Sheet } from '@/components/ui/Sheet';
import { DIFFICULTY_HINT } from '@/features/round/PeopleStep';
import { cn } from '@/lib/cn';
import { SHAPES } from '@/lib/performance';
import type { Difficulty } from '@/lib/scoring';
import { NAME_MAX, useRoster } from '@/stores/rosterStore';
import { DIFFICULTY_LABEL, useSession } from '@/stores/sessionStore';

/** Turma da festa: entra uma vez, edita num painel (nome, forma, dificuldade, mic). */
export function RosterPage() {
  const { people, add, update, remove } = useRoster();
  const { mics, singers, set } = useSession();
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const person = people.find((p) => p.id === editing);

  const addPerson = () => {
    const name = draft.trim();
    if (!name) return;
    add(name);
    setDraft('');
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pb-16 pt-6 sm:px-6">
      <h1 className="text-[clamp(2rem,6vw,2.75rem)] font-extrabold leading-none [font-stretch:80%]">
        Turma
      </h1>
      <p className="text-[15px] text-muted">
        Quem está na festa. Cada um tem forma e nome; a cor vem da vaga na rodada.
      </p>
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value.slice(0, NAME_MAX))}
          onKeyDown={(e) => e.key === 'Enter' && addPerson()}
          autoCapitalize="words"
          enterKeyHint="done"
          placeholder="Nome de quem chegou"
          aria-label="Nome de quem chegou"
          className="h-14 min-w-0 flex-1 border-b border-line bg-transparent px-1 text-xl font-extrabold [font-stretch:85%] placeholder:font-light placeholder:text-muted/60"
        />
        <Button className="h-14" disabled={!draft.trim()} onClick={addPerson}>
          Adicionar
        </Button>
      </div>

      <ul className="flex flex-col border-t border-line">
        {people.map((p) => (
          <li key={p.id} className="flex min-h-14 items-center gap-3 border-b border-line py-2">
            <Shape id={p.shape} className="h-6 w-6 text-fg" />
            <span className="mr-auto truncate text-lg font-extrabold [font-stretch:85%]">
              {p.name}
            </span>
            <span className="hidden text-[13px] text-muted sm:inline">
              {DIFFICULTY_LABEL[p.difficulty]}
              {mics.length > 1 && `, ${mics[p.mic]?.name ?? 'Mic 1'}`}
            </span>
            <Button
              variant="outline"
              onClick={() => setEditing(p.id)}
              aria-label={`Editar ${p.name}`}
            >
              Editar
            </Button>
          </li>
        ))}
      </ul>

      <Sheet
        open={!!person}
        title={person ? `Editar ${person.name}` : ''}
        onClose={() => {
          setEditing(null);
          setArmed(false);
        }}
      >
        {person && (
          <div className="flex flex-col gap-6">
            <label className="flex flex-col gap-1 text-[13px]">
              <span className="text-muted">Nome</span>
              <input
                value={person.name}
                onChange={(e) => {
                  const name = e.target.value.slice(0, NAME_MAX);
                  // Quem já está na rodada continua nela com o nome novo.
                  set({
                    singers: singers.map((s) => (s.name === person.name ? { ...s, name } : s)),
                  });
                  update(person.id, { name });
                }}
                className="h-12 border-b border-line bg-transparent text-xl font-extrabold [font-stretch:85%]"
              />
            </label>
            <fieldset>
              <legend className="mb-2 text-[13px] text-muted">Forma</legend>
              <div className="grid grid-cols-4 gap-2">
                {SHAPES.map((s) => (
                  <Button
                    key={s}
                    variant="outline"
                    aria-pressed={person.shape === s}
                    aria-label={SHAPE_LABEL[s]}
                    title={SHAPE_LABEL[s]}
                    onClick={() => update(person.id, { shape: s })}
                    className={cn('h-14', person.shape === s && 'border-2 border-spot bg-raise')}
                  >
                    <Shape id={s} className="h-7 w-7" />
                  </Button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-[13px] text-muted">Dificuldade de sempre</legend>
              <div className="grid grid-cols-3 gap-2">
                {(['easy', 'medium', 'hard'] as Difficulty[]).map((d) => (
                  <Button
                    key={d}
                    variant="outline"
                    aria-pressed={person.difficulty === d}
                    onClick={() => update(person.id, { difficulty: d })}
                    className={cn(
                      'h-auto min-h-14 flex-col gap-0 py-2',
                      person.difficulty === d && 'border-2 border-spot bg-raise',
                    )}
                  >
                    {DIFFICULTY_LABEL[d]}
                    <span className="text-[13px] font-normal text-muted">{DIFFICULTY_HINT[d]}</span>
                  </Button>
                ))}
              </div>
            </fieldset>
            {mics.length > 1 && (
              <fieldset>
                <legend className="mb-2 text-[13px] text-muted">Microfone de sempre</legend>
                <div className="flex flex-wrap gap-2">
                  {mics.map((m, k) => (
                    <Button
                      // biome-ignore lint/suspicious/noArrayIndexKey: mic é identificado pela posição.
                      key={k}
                      variant="outline"
                      aria-pressed={person.mic === k}
                      onClick={() => update(person.id, { mic: k })}
                      className={cn(person.mic === k && 'border-2 border-spot bg-raise')}
                    >
                      {m.name}
                    </Button>
                  ))}
                </div>
              </fieldset>
            )}
            <Button
              variant="ghost"
              className={cn(
                'self-start',
                armed && 'bg-miss text-bg [@media(hover:hover)]:hover:bg-miss',
              )}
              onClick={() => {
                if (!armed) return setArmed(true);
                set({ singers: singers.filter((s) => s.name !== person.name) });
                remove(person.id);
                setEditing(null);
                setArmed(false);
              }}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              {armed ? 'Tirar mesmo? As notas dela ficam no ranking' : 'Tirar da turma'}
            </Button>
          </div>
        )}
      </Sheet>
    </main>
  );
}
