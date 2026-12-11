import { motion } from 'motion/react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Shape } from '@/components/ui/Shape';
import { QueuePanel } from '@/features/queue/QueuePanel';
import { EASE } from '@/lib/motion';
import { MODE_LABEL, roundProblem } from '@/lib/performance';
import { useRoster } from '@/stores/rosterStore';
import { DIFFICULTY_LABEL, useSession } from '@/stores/sessionStore';

/**
 * Início: um botão gigante para cantar já (repete a última rodada) e um para montar outra.
 * Turma e fila logo abaixo. Nada de formulário aqui (pesquisa: "quick play", padrões lembrados).
 */
export function StartPage() {
  const navigate = useNavigate();
  const { mode, singers } = useSession();
  const people = useRoster((s) => s.people);
  const ready = !roundProblem(mode, singers);
  const last = ready
    ? `${MODE_LABEL[mode]}: ${singers
        .map((s) => `${s.name} (${DIFFICULTY_LABEL[s.difficulty ?? 'easy'].toLowerCase()})`)
        .join(', ')}`
    : 'Primeiro, diga quem vai cantar.';

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 pb-16 pt-6 sm:px-6">
      <motion.section
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.4, ease: EASE.outQuint }}
        className="flex flex-col gap-4"
      >
        <h1 className="text-[clamp(2.5rem,9vw,6rem)] font-extrabold leading-[0.9] [font-stretch:78%]">
          Quem pega o mic?
        </h1>
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button
            autoFocus
            size="lg"
            className="h-16 text-xl sm:min-w-[16rem]"
            onClick={() => navigate(ready ? '/rodada?passo=musica' : '/rodada?passo=quem')}
          >
            Cantar agora
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="h-16 text-xl"
            onClick={() => navigate('/rodada?passo=modo')}
          >
            Montar rodada
          </Button>
        </div>
        <p className="text-[15px] text-muted">{last}</p>
      </motion.section>

      <section aria-labelledby="turma-inicio" className="flex flex-col gap-2">
        <div className="flex items-baseline gap-3">
          <h2 id="turma-inicio" className="mr-auto text-xl font-extrabold [font-stretch:85%]">
            Turma <span className="font-extralight text-muted">{people.length}</span>
          </h2>
          <Link
            to="/turma"
            className="flex h-11 items-center text-[15px] font-semibold text-muted underline-offset-4 [@media(hover:hover)]:hover:text-fg [@media(hover:hover)]:hover:underline"
          >
            Editar turma
          </Link>
        </div>
        {people.length ? (
          <ul className="flex flex-wrap gap-x-5 gap-y-2">
            {people.map((p) => (
              <li
                key={p.id}
                className="flex items-center gap-2 text-lg font-extrabold [font-stretch:85%]"
              >
                <Shape id={p.shape} className="text-muted" />
                {p.name}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[15px] text-muted">
            Ninguém ainda. Cada pessoa entra uma vez, com nome e forma, e depois é só tocar nela.
          </p>
        )}
      </section>

      <QueuePanel />
    </main>
  );
}
