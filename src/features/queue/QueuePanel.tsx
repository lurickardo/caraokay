import { ArrowUpToLine, ChevronDown, ChevronUp, GripVertical, Pencil, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { ensureInstrumental, useJobs } from '@/features/separation/jobs';
import { JobStatus } from '@/features/separation/JobStatus';
import { cn } from '@/lib/cn';
import { MODE_LABEL } from '@/lib/performance';
import { useQueue } from '@/stores/queueStore';
import { singerNames, useOrderedQueue } from './useOrderedQueue';

/**
 * Fila da festa na ordem de cantar. O rodízio só decide onde um pedido entra; daqui o operador
 * reorganiza: arrastar (mouse), setas (teclado/toque), passar para a frente, tirar, esvaziar.
 * Cada música separa a voz enquanto espera; a primeira pronta ganha o botão Cantar.
 */
export function QueuePanel() {
  const navigate = useNavigate();
  const ordered = useOrderedQueue();
  const { remove, move, clear, rename } = useQueue();
  const jobs = useJobs((s) => s.jobs);
  const songIds = ordered.map((e) => e.songId).join();
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const [clearArmed, setClearArmed] = useState(false);
  // Edição de nomes: uma linha por vez, rascunho até salvar.
  const [editing, setEditing] = useState<{ id: string; names: string[] } | null>(null);

  // Fila em ordem: a próxima a cantar separa primeiro.
  useEffect(() => {
    for (const id of songIds ? songIds.split(',') : []) ensureInstrumental(id).catch(() => {});
  }, [songIds]);

  useEffect(() => {
    if (!clearArmed) return;
    const t = setTimeout(() => setClearArmed(false), 3000);
    return () => clearTimeout(t);
  }, [clearArmed]);

  if (!ordered.length) return null;

  const moveTo = (id: string, to: number) => {
    const e = ordered.find((x) => x.id === id);
    move(id, to);
    // Leitor de tela: diz para onde foi (o foco fica no mesmo botão, que viaja com a linha).
    if (e) setSaid(`${singerNames(e)}, ${e.title}: agora em ${to + 1}º.`);
  };

  return (
    <section className="mt-6" aria-labelledby="fila-titulo">
      <div className="flex items-baseline gap-4">
        <h2 id="fila-titulo" className="mr-auto text-xl font-extrabold [font-stretch:85%]">
          Fila <span className="font-extralight text-muted">{ordered.length}</span>
        </h2>
        <span className="hidden text-[13px] text-muted md:inline">Arraste para mudar a ordem</span>
        <Button
          variant="ghost"
          className={cn(clearArmed && 'bg-miss text-bg [@media(hover:hover)]:hover:bg-miss')}
          onClick={() => {
            if (clearArmed) clear();
            setClearArmed(!clearArmed);
          }}
        >
          {clearArmed ? 'Esvaziar mesmo?' : 'Esvaziar fila'}
        </Button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {said}
      </p>
      <ol className="mt-2 border-t border-line">
        {ordered.map((e, i) => {
          const job = jobs[e.songId];
          const ready = job?.stage === 'done';
          const who = `${e.title} de ${singerNames(e)}`;
          return (
            <li
              key={e.id}
              draggable={editing?.id !== e.id}
              onDragStart={(ev) => {
                ev.dataTransfer.effectAllowed = 'move';
                setDragId(e.id);
              }}
              onDragOver={(ev) => {
                if (!dragId) return;
                ev.preventDefault();
                setOver(i);
              }}
              onDragLeave={() => setOver((o) => (o === i ? null : o))}
              onDrop={(ev) => {
                ev.preventDefault();
                if (dragId) moveTo(dragId, i);
                setDragId(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOver(null);
              }}
              className={cn(
                'grid grid-cols-[2rem_1fr] items-center gap-x-4 gap-y-1 border-b border-line py-3 md:grid-cols-[2rem_1fr_16rem_19rem] [@media(hover:hover)]:cursor-grab',
                i === 0 && 'bg-raise',
                dragId === e.id && 'opacity-50',
                over === i && dragId !== e.id && 'border-t-2 border-t-fg',
              )}
            >
              <span className="flex items-center gap-1 pl-1 text-lg font-extralight text-muted">
                <GripVertical
                  className="hidden h-4 w-4 shrink-0 [@media(hover:hover)]:block"
                  aria-hidden
                />
                {i + 1}
              </span>
              <span className="min-w-0">
                {editing?.id === e.id ? (
                  <form
                    className="flex flex-wrap items-end gap-2 py-1"
                    aria-label={`Nomes de quem canta ${e.title}`}
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      rename(e.id, editing.names);
                      setSaid(`Nomes atualizados: ${editing.names.join(' e ')}.`);
                      setEditing(null);
                    }}
                    onKeyDown={(ev) => {
                      if (ev.key === 'Escape') setEditing(null);
                    }}
                  >
                    {editing.names.map((n, k) => (
                      <input
                        // biome-ignore lint/suspicious/noArrayIndexKey: posição = cantor da entrada.
                        key={k}
                        // biome-ignore lint/a11y/noAutofocus: abriu a edição agora, foco no 1º nome.
                        autoFocus={k === 0}
                        value={n}
                        aria-label={`Nome do cantor ${k + 1}`}
                        onChange={(ev) =>
                          setEditing({
                            id: e.id,
                            names: editing.names.map((x, j) =>
                              j === k ? ev.target.value.slice(0, 40) : x,
                            ),
                          })
                        }
                        className="h-11 min-w-[8rem] flex-1 border-b border-line bg-transparent text-lg font-extrabold [font-stretch:85%] focus-visible:border-spot"
                      />
                    ))}
                    <Button type="submit" variant="outline">
                      Salvar
                    </Button>
                    <Button variant="ghost" onClick={() => setEditing(null)}>
                      Cancelar
                    </Button>
                  </form>
                ) : (
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-lg font-extrabold [font-stretch:85%]">
                      {singerNames(e)}
                    </span>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="shrink-0"
                      title="Mudar nome"
                      aria-label={`Mudar nome de quem canta ${e.title}`}
                      onClick={() => setEditing({ id: e.id, names: e.singers.map((x) => x.name) })}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                  </span>
                )}
                <span className="block truncate text-[15px] text-muted">
                  {e.title}, {e.artist}
                  {e.mode !== 'solo' && ` — ${MODE_LABEL[e.mode].toLowerCase()}`}
                </span>
              </span>
              <span className="col-start-2 md:col-start-3">
                {ready ? (
                  <span className="text-[13px] text-muted">Trilha sem voz pronta</span>
                ) : (
                  <JobStatus
                    job={job ?? { stage: 'queued' }}
                    onRetry={() => ensureInstrumental(e.songId).catch(() => {})}
                  />
                )}
              </span>
              <span className="col-start-2 flex flex-wrap items-center justify-end gap-1 md:col-start-4">
                {i === 0 && (
                  <Button
                    pending={!ready && !job?.error}
                    disabled={!ready}
                    onClick={() => navigate(`/cantar/${e.songId}?fila=${e.id}`)}
                  >
                    Cantar
                  </Button>
                )}
                {i > 1 && (
                  <Button
                    variant="ghost"
                    size="icon"
                    title="Passar para a frente"
                    aria-label={`Passar ${who} para a frente`}
                    onClick={() => moveTo(e.id, 0)}
                  >
                    <ArrowUpToLine className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  title="Subir"
                  aria-label={`Subir ${who}`}
                  disabled={i === 0}
                  onClick={() => moveTo(e.id, i - 1)}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Descer"
                  aria-label={`Descer ${who}`}
                  disabled={i === ordered.length - 1}
                  onClick={() => moveTo(e.id, i + 1)}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  title="Tirar da fila"
                  aria-label={`Tirar ${who} da fila`}
                  onClick={() => remove(e.id)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
