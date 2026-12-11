import { Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Busy, Skeleton } from '@/components/ui/loading';
import { api, type ScoreRow } from '@/lib/api';
import { cn } from '@/lib/cn';
import { awards } from '@/lib/night';
import { MODE_LABEL } from '@/lib/performance';
import { tierFor } from '@/lib/scoring';
import { useAsync } from '@/lib/useAsync';
import { DIFFICULTY_LABEL } from '@/stores/sessionStore';
import { BoardBar } from './BoardBar';

type Scope = 'night' | 'all';

export function RankingPage() {
  const [scope, setScope] = useState<Scope>('night');
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);
  const night = useAsync(() => api.night(), [version]);
  const [board, setBoard] = useState<number | null>(null);
  const [period, setPeriod] = useState({ from: '', to: '' });
  const boards = useAsync(() => api.boards(), [version]);
  const selected =
    boards.data?.find((b) => b.id === board) ?? boards.data?.find((b) => !b.archivedAt);
  const all = useAsync(
    () =>
      scope === 'all' && selected
        ? api.ranking({ board: selected.id, ...period })
        : Promise.resolve([]),
    [scope, selected?.id, period.from, period.to, version],
  );
  const listing = all.loading || boards.loading;
  const local = useAsync(() => api.catalog(''), []);
  const titles = useMemo(
    () => new Map((local.data?.results ?? []).map((s) => [s.id, s])),
    [local.data],
  );
  const prizes = useMemo(() => awards(night.data?.players ?? []), [night.data]);
  const failed = night.error || all.error || boards.error;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 pb-16 pt-10">
      <div className="flex flex-wrap items-end gap-4">
        <h1 className="mr-auto text-hero font-extrabold [font-stretch:80%]">
          {scope === 'night' ? 'Ranking da noite' : (selected?.name ?? 'Ranking')}
        </h1>
        <div className="flex border border-line" role="tablist" aria-label="Período">
          {(['night', 'all'] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={scope === s}
              onClick={() => setScope(s)}
              className={cn(
                'h-11 px-4 text-[15px] font-semibold transition-colors duration-150',
                scope === s ? 'bg-fg text-bg' : 'text-muted [@media(hover:hover)]:hover:text-fg',
              )}
            >
              {s === 'night' ? 'Noite' : 'Período'}
            </button>
          ))}
        </div>
      </div>

      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-4">
          <p className="text-lg">
            Não deu para abrir o ranking{failed.message ? `: ${failed.message}` : ''}.
          </p>
          <Button variant="outline" onClick={reload}>
            Tentar de novo
          </Button>
        </div>
      )}

      {scope === 'night' ? (
        <>
          {night.loading && !night.data && !night.error && <NightSkeleton />}

          {!night.loading && night.data?.players.length === 0 && (
            <p className="text-lg text-muted">
              Ninguém cantou nesta noite ainda. O primeiro nome desta lista pode ser o seu.
            </p>
          )}

          {!!night.data?.players.length && (
            <section aria-labelledby="nota-noite">
              <h2 id="nota-noite" className="text-xl font-extrabold [font-stretch:85%]">
                Nota da noite{' '}
                <span className="text-[15px] font-normal text-muted">melhor música de cada um</span>
              </h2>
              <table className="mt-2 w-full border-collapse text-left">
                <thead className="text-[13px] text-muted">
                  <tr className="border-b border-line">
                    <th scope="col" className="w-16 py-2 font-semibold">
                      Pos.
                    </th>
                    <th scope="col" className="py-2 font-semibold">
                      Cantor
                    </th>
                    <th scope="col" className="py-2 text-right font-semibold">
                      Nota
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {night.data.players.map((p, i) => (
                    <tr key={p.player} className="border-b border-line align-baseline">
                      <td
                        className={cn(
                          'py-4 text-[2rem] leading-none',
                          i === 0 ? 'font-extrabold text-spot' : 'font-extralight text-muted',
                        )}
                      >
                        {i + 1}
                      </td>
                      <td className="py-4">
                        <span className="block text-xl font-extrabold [font-stretch:85%]">
                          {p.player}
                        </span>
                        <span className="text-[13px] text-muted">
                          {p.songs} {p.songs === 1 ? 'música' : 'músicas'}
                        </span>
                      </td>
                      <td className="py-4 text-right">
                        <span className="block text-[2rem] font-extralight leading-none">
                          {p.best.toLocaleString('pt-BR')}
                        </span>
                        <span className="text-[13px] text-muted">{tierFor(p.best).title}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}

          {prizes.length > 0 && (
            <section aria-labelledby="premios">
              <h2 id="premios" className="text-xl font-extrabold [font-stretch:85%]">
                Prêmios da noite
              </h2>
              <dl className="mt-2 grid border-t border-line md:grid-cols-2 md:gap-x-10">
                {prizes.map((a) => (
                  <div key={a.key} className="flex items-baseline gap-4 border-b border-line py-3">
                    <dt className="w-44 shrink-0 text-[15px] text-muted">{a.title}</dt>
                    <dd className="min-w-0">
                      <span className="block truncate text-xl font-extrabold [font-stretch:85%]">
                        {a.player}
                      </span>
                      <span className="text-[13px] text-muted">{a.detail}</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          {!!night.data?.performances.length && (
            <section aria-labelledby="apresentacoes">
              <h2 id="apresentacoes" className="text-xl font-extrabold [font-stretch:85%]">
                Todas as apresentações
              </h2>
              <Performances
                rows={night.data.performances}
                titles={titles}
                titlesLoading={local.loading}
                onRemoved={reload}
              />
            </section>
          )}
        </>
      ) : (
        <>
          <BoardBar
            boards={boards.data ?? []}
            loading={boards.loading}
            selected={selected}
            onSelect={setBoard}
            from={period.from}
            to={period.to}
            onPeriod={(from, to) => setPeriod({ from, to })}
            onChanged={(show) => {
              setBoard(show);
              reload();
            }}
          />
          {!listing && !failed && all.data?.length === 0 && (
            <p className="text-lg text-muted">
              {period.from || period.to ? 'Ninguém cantou nesse período.' : 'Ninguém cantou ainda.'}
            </p>
          )}
          <Performances
            rows={listing ? [] : (all.data ?? [])}
            titles={titles}
            titlesLoading={local.loading}
            onRemoved={reload}
            loading={listing}
          />
        </>
      )}
    </main>
  );
}

function Performances({
  rows,
  titles,
  titlesLoading,
  onRemoved,
  loading = false,
}: {
  rows: ScoreRow[];
  titles: Map<string, { title: string; artist: string }>;
  /** Títulos ainda chegando: a célula mostra skeleton em vez do id cru. */
  titlesLoading: boolean;
  onRemoved: () => void;
  loading?: boolean;
}) {
  return (
    <table className="mt-2 w-full border-collapse text-left" aria-busy={loading}>
      <thead className="text-[13px] text-muted">
        <tr className="border-b border-line">
          <th scope="col" className="w-16 py-2 font-semibold">
            Pos.
          </th>
          <th scope="col" className="py-2 font-semibold">
            Cantor
          </th>
          <th scope="col" className="hidden py-2 font-semibold md:table-cell">
            Música
          </th>
          <th scope="col" className="py-2 text-right font-semibold">
            Nota
          </th>
          <th scope="col" className="w-14 py-2">
            <span className="sr-only">Remover</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {loading &&
          Array.from({ length: 4 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: placeholders sem identidade.
            <tr key={i} aria-hidden className="border-b border-line">
              <td className="py-4">
                <Skeleton className="h-8 w-6 rounded-ctl" />
              </td>
              <td className="py-4">
                <Skeleton className="h-6 w-32 rounded-ctl" />
              </td>
              <td className="hidden py-4 md:table-cell">
                <Skeleton className="h-5 w-48 rounded-ctl" />
              </td>
              <td className="py-4">
                <Skeleton className="ml-auto h-8 w-20 rounded-ctl" />
              </td>
              <td />
            </tr>
          ))}
        {rows.map((r, i) => {
          const song = titles.get(r.songId);
          return (
            <tr key={r.id} className="border-b border-line align-baseline">
              <td className="py-4 text-[2rem] font-extralight leading-none text-muted">{i + 1}</td>
              <td className="py-4">
                <span className="block text-xl font-extrabold [font-stretch:85%]">{r.player}</span>
                <span className="block text-[13px] text-muted md:hidden">
                  {song?.title ?? (titlesLoading ? '…' : r.songId)}
                </span>
              </td>
              <td className="hidden py-4 text-[15px] md:table-cell">
                {song?.title ??
                  (titlesLoading ? <Skeleton className="h-5 w-48 rounded-ctl" /> : r.songId)}
                <span className="block text-[13px] text-muted">
                  {song?.artist}
                  {song && ', '}
                  {DIFFICULTY_LABEL[r.difficulty].toLowerCase()}
                  {r.mode !== 'solo' && `, ${MODE_LABEL[r.mode].toLowerCase()}`}
                  {r.team && ` (${r.team})`}
                </span>
              </td>
              <td className="py-4 text-right">
                <span className="block text-[2rem] font-extralight leading-none">
                  {r.score.toLocaleString('pt-BR')}
                </span>
                <span className="text-[13px] text-muted">{tierFor(r.score).title}</span>
              </td>
              <td className="py-4 text-right">
                <RemoveButton row={r} onRemoved={onRemoved} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Remover nota de teste: primeiro clique pede confirmação, segundo apaga. Sem desfazer. */
function RemoveButton({ row, onRemoved }: { row: ScoreRow; onRemoved: () => void }) {
  const [armed, setArmed] = useState(false);
  const [state, setState] = useState<{ pending?: boolean; error?: string }>({});
  useEffect(() => {
    if (!armed || state.pending) return;
    const t = setTimeout(() => {
      setArmed(false);
      setState({});
    }, 3000);
    return () => clearTimeout(t);
  }, [armed, state.pending]);

  if (armed) {
    return (
      <span className="inline-flex flex-col items-end gap-1">
        <Button
          pending={state.pending}
          onClick={async () => {
            setState({ pending: true });
            try {
              await api.deleteScore(row.id);
              onRemoved();
            } catch (e) {
              setState({ error: (e as Error).message });
            }
          }}
          className="bg-miss px-3 text-[13px] text-bg [@media(hover:hover)]:hover:bg-miss/85"
        >
          {state.pending ? 'Removendo…' : state.error ? 'Tentar de novo' : 'Remover?'}
        </Button>
        {state.error && (
          <span role="alert" className="text-[13px] text-miss">
            Não removeu: {state.error}
          </span>
        )}
      </span>
    );
  }
  return (
    <button
      type="button"
      title="Remover esta nota"
      aria-label={`Remover nota ${row.score} de ${row.player}`}
      onClick={() => setArmed(true)}
      className="inline-grid h-11 w-11 place-items-center rounded-ctl text-muted [@media(hover:hover)]:hover:bg-raise [@media(hover:hover)]:hover:text-fg"
    >
      <Trash2 className="h-4 w-4" />
    </button>
  );
}

/** Esqueleto da aba Noite com o layout real: tabela da nota, prêmios e lista de apresentações. */
function NightSkeleton() {
  return (
    <Busy label="Carregando o ranking da noite…" className="flex flex-col gap-10">
      <div aria-hidden className="flex flex-col">
        <Skeleton className="h-7 w-52 rounded-ctl" />
        {Array.from({ length: 3 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders sem identidade.
          <div key={i} className="flex items-center gap-6 border-b border-line py-4">
            <Skeleton className="h-8 w-6 rounded-ctl" />
            <Skeleton className="h-6 w-40 rounded-ctl" />
            <Skeleton className="ml-auto h-8 w-20 rounded-ctl" />
          </div>
        ))}
      </div>
      <div aria-hidden className="grid gap-x-10 md:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders sem identidade.
          <div key={i} className="flex items-center gap-4 border-b border-line py-3">
            <Skeleton className="h-5 w-32 rounded-ctl" />
            <Skeleton className="h-6 w-28 rounded-ctl" />
          </div>
        ))}
      </div>
    </Busy>
  );
}
