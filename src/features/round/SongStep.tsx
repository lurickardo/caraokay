import { type ReactNode, useEffect, useRef, useState } from 'react';
import { create } from 'zustand';
import { Button } from '@/components/ui/button';
import { Skeleton, Spinner } from '@/components/ui/loading';
import {
  DownloadFill,
  DownloadPercent,
  type DownloadState,
  DownloadStatus,
  downloadProgress,
} from '@/features/library/DownloadBar';
import {
  api,
  type CatalogHit,
  type CatalogResponse,
  fmtDuration,
  type GenerateOptions,
  type LyricsReview,
  langLabel,
  thumb,
} from '@/lib/api';
import { cn } from '@/lib/cn';
import { youtubeId } from '@/lib/ultrastar';
import { useAsync } from '@/lib/useAsync';

/** Tecla do atalho "cantar agora" como está no teclado desta máquina. */
const MOD = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl';

type Opening = {
  id: string;
  title: string;
  /** Letra esperando decisão (gerador): a linha volta ao normal e o painel aparece embaixo. */
  review?: LyricsReview;
  /** Pedido que gerou a conferência (letra colada, `redo`): a decisão continua dele. */
  base?: GenerateOptions;
  /** Cantar agora (true) / fila (false) depois de pronta; ausente = só preparar (Refazer letra). */
  now?: boolean;
} & DownloadState;

// Fora do componente: trocar de página não apaga a barra. O trabalho é do servidor; ao voltar,
// `choose`/a retomada só reanexam ao job em andamento (POST /api/generate/:id).
const useOpening = create<{ open: Record<string, Opening> }>(() => ({ open: {} }));
const setOpening = (id: string, o: Opening | null | ((cur?: Opening) => Opening)) =>
  useOpening.setState((s) => {
    const { [id]: cur, ...rest } = s.open;
    const next = typeof o === 'function' ? o(cur) : o;
    return { open: next ? { ...rest, [id]: next } : rest };
  });

export interface PickedSong {
  id: string;
  title: string;
  artist: string;
  videoId: string;
}

/** Busca no catálogo enquanto digita (debounce 120 ms, cancela a anterior). */
function useCatalog(query: string) {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<{ data?: CatalogResponse; error?: string; loading: boolean }>({
    loading: true,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: `tick` só pede a busca de novo (Tentar de novo).
  useEffect(() => {
    const ctrl = new AbortController();
    setState((s) => ({ ...s, error: undefined, loading: true }));
    const t = setTimeout(() => {
      api.catalog(query, ctrl.signal).then(
        (data) => setState({ data, loading: false }),
        (e: Error) => !ctrl.signal.aborted && setState({ error: e.message, loading: false }),
      );
    }, 120);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query, tick]);
  return { ...state, retry: () => setTick((t) => t + 1) };
}

/** USDB em paralelo: chega depois e entra no fim da lista (rede de fora, mais lenta). */
function useUsdb(query: string) {
  const [state, setState] = useState<{ results: CatalogHit[]; loading: boolean; error?: string }>({
    results: [],
    loading: false,
  });
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3) {
      setState({ results: [], loading: false });
      return;
    }
    const ctrl = new AbortController();
    setState({ results: [], loading: true });
    const t = setTimeout(() => {
      api.usdb(q, ctrl.signal).then(
        (r) => setState({ results: r.results, loading: false }),
        (e: Error) =>
          !ctrl.signal.aborted && setState({ results: [], loading: false, error: e.message }),
      );
    }, 400);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [query]);
  return state;
}

/** Linha de um vídeo colado na busca: escolher gera o karaokê dele. */
const linkHit = (videoId: string, title?: string, author?: string): CatalogHit => ({
  id: `yt-${videoId}`,
  title: title ?? 'Vídeo do YouTube',
  artist: author?.replace(/\s*-\s*Topic$/i, '') ?? '',
  videoId,
  language: [],
  year: '',
  code: 0,
  durationSec: 0,
  local: false,
  source: 'youtube',
});

/** Linha de um job retomado: só id e título são conhecidos (o resto vem pronto ao terminar). */
const resumedHit = (id: string, title?: string): CatalogHit =>
  id.startsWith('yt-')
    ? linkHit(id.slice(3), title)
    : {
        id,
        title: title ?? id,
        artist: '',
        videoId: '',
        language: [],
        year: '',
        code: 0,
        durationSec: 0,
        local: false,
        source: id.startsWith('usdb-') ? 'usdb' : undefined,
      };
const jobHit = (o: Opening) => resumedHit(o.id, o.title);

/**
 * Passo 3 da rodada: achar a música e decidir **Cantar agora** ou **+ Fila** (dois botões em
 * cada linha; no teclado, Enter põe na fila e ⌘ (Mac) / Ctrl + Enter canta agora — sempre igual).
 * Baixa do catálogo/USDB, gera de um link do YouTube ou recebe um .txt quando preciso.
 */
export function SongStep({ onPick }: { onPick: (song: PickedSong, now: boolean) => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const open = useOpening((s) => s.open);
  const mounted = useRef(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [upload, setUpload] = useState<{ pending?: boolean; error?: string }>({});
  const fileRef = useRef<HTMLInputElement>(null);
  const linkId = youtubeId(query);
  const { data, error, loading, retry } = useCatalog(linkId ? '' : query);
  const usdb = useUsdb(linkId ? '' : query);
  const video = useAsync(() => (linkId ? api.video(linkId) : Promise.resolve(null)), [linkId]);
  const catalogHits = data?.results ?? [];
  const known = new Set(catalogHits.map((h) => h.id));
  const results = linkId
    ? [
        catalogHits.find((h) => h.id === `up-${linkId}` || h.id === `yt-${linkId}`) ??
          linkHit(linkId, video.loading ? 'Lendo o vídeo…' : video.data?.title, video.data?.author),
      ]
    : [...catalogHits, ...usdb.results.filter((h) => !known.has(h.id))];
  // Baixando/gerando sempre aparece, mesmo sem busca ou com outra busca na tela.
  for (const o of Object.values(open)) {
    if (!results.some((h) => h.id === o.id)) results.unshift(jobHit(o));
  }
  const searching = query.trim().length > 0;

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: volta ao 1º quando chegam resultados.
  useEffect(() => setActive(0), [data]);
  useEffect(() => {
    document.getElementById(`hit-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(t);
  }, [notice]);

  /** Baixa/gera e devolve a música pronta; null se falhou (erro fica na linha). Reanexa se já roda. */
  const download = async (
    hit: CatalogHit,
    opts: GenerateOptions = {},
    now?: boolean,
  ): Promise<PickedSong | null> => {
    const kind = hit.source === 'youtube' ? 'generate' : 'import';
    const base = { id: hit.id, title: hit.title, kind, base: opts, now } as const;
    setOpening(hit.id, { ...base, stage: 'start' });
    try {
      // `p` só avança dentro da mesma etapa (barras do gerador às vezes recomeçam em 0).
      const onStage = (stage: DownloadState['stage'], p?: number) =>
        setOpening(hit.id, (o) => ({
          ...base,
          stage,
          p: o?.stage === stage && o.p !== undefined && p !== undefined ? Math.max(o.p, p) : p,
        }));
      if (kind === 'generate') {
        const { review } = await api.generate(hit.videoId, onStage, opts);
        if (review) {
          setOpening(hit.id, { ...base, stage: 'start', review });
          return null;
        }
      } else await api.importSong(hit.id, hit.title, onStage);
      // USDB/gerado: título e vídeo finais vêm do arquivo salvo.
      const song = hit.source ? (await api.songs()).find((s) => s.id === hit.id) : undefined;
      await new Promise((r) => setTimeout(r, 380));
      setOpening(hit.id, null);
      return song ?? hit;
    } catch (e) {
      setOpening(hit.id, (o) => ({
        ...base,
        stage: o?.stage ?? 'start',
        error: (e as Error).message,
      }));
      return null;
    }
  };

  // Voltou à página (ou recarregou) com download/geração rodando no servidor: retoma as barras.
  // Só segue; não põe na fila sozinho, a pessoa escolhe quando a música aparecer pronta.
  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez ao abrir o passo.
  useEffect(() => {
    api.jobs().then(
      (jobs) => {
        for (const j of jobs) {
          if (j.kind === 'audio' || useOpening.getState().open[j.id]) continue; // já acompanhado
          void download(resumedHit(j.kind === 'generate' ? `yt-${j.id}` : j.id, j.title));
        }
      },
      () => {},
    );
  }, []);

  const choose = async (hit: CatalogHit | undefined, now: boolean) => {
    if (!hit) return;
    const going = open[hit.id];
    if (going && !going.error && !going.review) {
      setNotice(`“${hit.title}” já está baixando.`);
      return;
    }
    let song: PickedSong = {
      id: hit.id,
      title: hit.title,
      artist: hit.artist,
      videoId: hit.videoId,
    };
    if (!hit.local) {
      const done = await download(hit, {}, now);
      if (!done) return;
      song = done;
    }
    // Saiu da página no meio: a música já está salva, mas não decide a fila por ela.
    if (mounted.current) onPick(song, now);
  };

  /** Decisão no painel da letra: gera de novo com ela e segue o que a pessoa tinha pedido. */
  const resolve = async (o: Opening, opts: GenerateOptions) => {
    const done = await download(jobHit(o), { ...o.base, ...opts }, o.now);
    if (!done) return;
    if (o.now === undefined) setNotice(`Letra de “${o.title}” refeita.`);
    else if (mounted.current) onPick(done, o.now);
  };

  /** Música gerada antes com letra ruim: gera de novo (o arquivo antigo fica até o novo sair). */
  const redo = async (hit: CatalogHit) => {
    if (open[hit.id] && !open[hit.id]?.error && !open[hit.id]?.review) return;
    const done = await download({ ...hit, source: 'youtube' }, { redo: true });
    if (done) setNotice(`Letra de “${hit.title}” refeita.`);
  };

  /** .txt baixado à mão + o vídeo colado na busca. */
  const sendTxt = async (file: File) => {
    if (!linkId) return;
    setUpload({ pending: true });
    try {
      onPick(await api.uploadSong(file, linkId), false);
      setUpload({});
      setQuery('');
    } catch (e) {
      setUpload({ error: (e as Error).message });
    }
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => Math.min(results.length - 1, Math.max(0, a + step)));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      void choose(results[active], e.metaKey || e.ctrlKey);
    }
  };

  return (
    <section className="flex flex-col">
      <input
        // biome-ignore lint/a11y/noAutofocus: passo da música é a busca; foco direto (teclado na festa).
        autoFocus
        role="combobox"
        aria-expanded={results.length > 0}
        aria-controls="song-list"
        aria-activedescendant={results.length ? `hit-${active}` : undefined}
        aria-label="Buscar música por nome, artista, código ou link do YouTube"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={onKey}
        placeholder="Que música vai ser?"
        className="w-full border-b-2 border-fg/80 bg-transparent pb-3 text-[clamp(1.75rem,7vw,3.5rem)] font-extralight placeholder:text-muted/50 focus-visible:border-spot focus-visible:ring-0 focus-visible:ring-offset-0"
      />
      <p
        className="mt-3 flex min-h-5 items-center gap-2 text-[13px] text-muted"
        role="status"
        aria-busy={loading || usdb.loading || video.loading}
      >
        {(loading || usdb.loading || video.loading) && <Spinner className="h-3.5 w-3.5" />}
        {notice ??
          (error
            ? 'Servidor fora do ar. Rode make (macOS) ou start.cmd (Windows) no computador da festa.'
            : linkId
              ? video.error
                ? 'Não achei esse vídeo (privado ou removido). Gerar aqui pode falhar.'
                : 'Link do YouTube: escolher gera o karaokê deste vídeo. Leva alguns minutos; a letra vem de uma base de letras e é conferida com o áudio.'
              : usdb.error && !usdb.loading
                ? `USDB indisponível (${usdb.error}). Só o catálogo e o aparelho.`
                : usdb.loading
                  ? 'Procurando também no USDB…'
                  : data?.source === 'none'
                    ? 'Catálogo online indisponível: buscando só no aparelho.'
                    : data
                      ? `${data.total.toLocaleString('pt-BR')} músicas. Nome, artista, número ou link do YouTube. Enter põe na fila, ${MOD} + Enter canta agora.`
                      : 'Abrindo catálogo…')}
      </p>

      <h2 className="mt-8 text-[13px] font-semibold text-muted">
        {linkId
          ? 'Vídeo colado'
          : searching
            ? results.length
              ? `${results.length} para “${query.trim()}”`
              : ''
            : 'No aparelho: abrem na hora'}
      </h2>

      {!loading && !usdb.loading && searching && results.length === 0 && !error && (
        <p className="mt-4 text-lg text-muted">
          Nada com “{query.trim()}”. Tente só o artista, só o título ou cole o link do YouTube.
        </p>
      )}

      {error && !loading && (
        <div role="alert" className="mt-4 flex flex-wrap items-center gap-4">
          <p className="text-lg">Não deu para buscar: {error}.</p>
          <Button variant="outline" onClick={retry}>
            Tentar de novo
          </Button>
        </div>
      )}

      <div
        id="song-list"
        role="listbox"
        aria-label="Músicas"
        aria-busy={loading}
        // Busca nova com lista antiga na tela: esmaece até chegar (nada some nem pula).
        className={cn('mt-2 transition-opacity duration-150', loading && data && 'opacity-60')}
      >
        {loading && !data && !error && <SongSkeleton rows={5} />}
        {results.map((hit, i) => (
          <SongRow
            key={hit.id}
            hit={hit}
            index={i}
            active={i === active}
            searching={searching}
            download={open[hit.id]?.review ? null : (open[hit.id] ?? null)}
            onHover={() => setActive(i)}
            onChoose={(now) => choose(hit, now)}
            onRedo={hit.local && hit.id.startsWith('yt-') ? () => redo(hit) : undefined}
          />
        ))}
        {usdb.loading && !linkId && <SongSkeleton rows={2} />}
      </div>

      {Object.values(open).map(
        (o) =>
          o.review && (
            <LyricsPanel
              key={o.id}
              title={o.title}
              review={o.review}
              onResolve={(opts) => resolve(o, opts)}
            />
          ),
      )}

      {linkId && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-[15px] text-muted">
            Já tem a partitura UltraStar (.txt) desta música? Envie e ela usa este vídeo.
          </p>
          <Button
            variant="outline"
            pending={upload.pending}
            onClick={() => fileRef.current?.click()}
          >
            Enviar .txt
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,text/plain"
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            disabled={upload.pending}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) void sendTxt(f);
            }}
          />
          {upload.error && (
            <p role="alert" className="w-full text-[15px] text-miss">
              {upload.error}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** Linhas de espera com a grade da linha real (capa, título, artista, botões). */
function SongSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders sem identidade.
          key={i}
          className="grid min-h-[72px] grid-cols-[4.5rem_1fr] items-center gap-x-4 border-b border-line py-3 pl-3 pr-2 md:grid-cols-[6rem_1fr_auto_auto]"
        >
          <Skeleton className="aspect-video w-full rounded-media" />
          <span className="flex flex-col gap-2">
            <Skeleton className="h-5 w-1/2 rounded-ctl" />
            <Skeleton className="h-4 w-1/3 rounded-ctl" />
          </span>
          <Skeleton className="hidden h-4 w-12 rounded-ctl md:block" />
          <Skeleton className="hidden h-11 w-40 rounded-ctl md:block" />
        </div>
      ))}
    </div>
  );
}

interface RowProps {
  hit: CatalogHit;
  index: number;
  active: boolean;
  searching: boolean;
  download: DownloadState | null;
  onHover: () => void;
  onChoose: (now: boolean) => void;
  /** Só em música gerada do YouTube que já está no aparelho. */
  onRedo?: () => void;
}

function SongRow(props: RowProps) {
  return props.download ? (
    <DownloadingRow {...props} download={props.download} />
  ) : (
    <RowFrame {...props} />
  );
}

/** Linha baixando: a própria linha vira a barra de progresso (enche como nota cantada). */
function DownloadingRow(props: RowProps & { download: DownloadState }) {
  const p = downloadProgress(props.download);
  return (
    <RowFrame
      {...props}
      layer={<DownloadFill state={props.download} p={p} />}
      meta={<DownloadStatus state={props.download} p={p} />}
      aside={<DownloadPercent state={props.download} p={p} />}
    />
  );
}

function RowFrame({
  hit,
  index,
  active,
  searching,
  download,
  onHover,
  onChoose,
  onRedo,
  layer,
  meta,
  aside,
}: RowProps & { layer?: ReactNode; meta?: ReactNode; aside?: ReactNode }) {
  const label = download?.error ? 'Tentar de novo' : 'Cantar agora';
  return (
    <div
      id={`hit-${index}`}
      role="option"
      tabIndex={-1}
      aria-selected={active}
      aria-busy={download ? !download.error : undefined}
      onMouseEnter={onHover}
      className={cn(
        'relative grid min-h-[72px] grid-cols-[4.5rem_1fr] items-center gap-x-4 gap-y-2 overflow-hidden border-b border-line py-3 pl-3 pr-2 md:grid-cols-[6rem_1fr_auto_auto]',
        active && 'bg-raise',
      )}
    >
      {layer}
      {active && <span className="absolute inset-y-0 left-0 w-[3px] bg-spot" aria-hidden />}
      <img
        src={hit.videoId ? thumb(hit.videoId) : hit.cover}
        alt=""
        loading="lazy"
        onError={(e) => {
          // Capa que não veio: some a imagem quebrada e fica o fundo da faixa.
          e.currentTarget.style.visibility = 'hidden';
        }}
        className={cn(
          'relative row-span-2 aspect-video w-full rounded-media bg-surface object-cover transition-opacity duration-200 md:row-span-1',
          download && !download.error && 'opacity-60',
        )}
      />
      <span className="relative min-w-0">
        <span className="block truncate text-lg font-extrabold [font-stretch:85%]">
          {hit.title}
        </span>
        {meta ?? (
          <span className="block truncate text-[15px] text-muted">
            {hit.artist}
            {hit.year && `, ${hit.year}`}
            {hit.language.length > 0 && ` — ${langLabel(hit.language)}`}
            {hit.durationSec > 0 && ` · ${fmtDuration(hit.durationSec * 1000)}`}
            {hit.source === 'usdb' && !hit.local && ' · USDB'}
            {hit.local && searching && ' · no aparelho'}
          </span>
        )}
      </span>
      <span className="relative hidden flex-col items-end text-[13px] text-muted md:flex">
        {aside ?? (hit.code > 0 && <span>nº {hit.code}</span>)}
      </span>
      <span className="relative col-start-2 flex gap-2 md:col-start-4">
        <Button
          tabIndex={-1}
          variant="primary"
          disabled={!!download && !download.error}
          aria-label={`${label}: ${hit.title}`}
          onClick={() => onChoose(true)}
        >
          {label}
        </Button>
        <Button
          tabIndex={-1}
          variant="outline"
          disabled={!!download && !download.error}
          aria-label={`Pôr na fila: ${hit.title}`}
          onClick={() => onChoose(false)}
        >
          + Fila
        </Button>
        {onRedo && !download && (
          <Button
            tabIndex={-1}
            variant="ghost"
            aria-label={`Refazer letra: ${hit.title}`}
            title="Gerar de novo com a letra de uma base de letras"
            onClick={onRedo}
          >
            Refazer letra
          </Button>
        )}
      </span>
    </div>
  );
}

const SOURCE = { lrclib: 'LRCLIB', lyricsovh: 'lyrics.ovh', colada: 'colada' } as const;

/**
 * Letra não achada ou que não bate com o áudio: a pessoa decide. Colar outra (que também é
 * conferida), usar o reconhecimento de voz, ou, depois de colar, usar a colada mesmo assim.
 */
function LyricsPanel({
  title,
  review,
  onResolve,
}: {
  title: string;
  review: LyricsReview;
  onResolve: (opts: GenerateOptions) => void;
}) {
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const pct = Math.round((review.ratio ?? 0) * 100);
  const why = !review.found
    ? `Não achei a letra de “${title}” no LRCLIB nem no lyrics.ovh.`
    : review.source === 'colada'
      ? `A letra colada não bate com o que se ouve no vídeo: ${pct}% igual.`
      : `A letra do ${SOURCE[review.source ?? 'lrclib']} não bate com o que se ouve no vídeo: ${pct}% igual. Pode ser outra versão ou outra música.`;
  return (
    <section
      aria-label={`Conferir a letra de ${title}`}
      className="mt-4 border-y border-line bg-surface px-3 py-4"
    >
      <h3 className="text-lg font-extrabold [font-stretch:85%] [text-wrap:balance]">
        Conferir a letra de “{title}”
      </h3>
      <p role="alert" className="mt-1 text-[15px] [text-wrap:pretty]">
        {why}
      </p>
      {review.heard && (
        <p className="mt-1 text-[13px] text-muted">Ouvido no vídeo: “{review.heard}…”</p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" aria-expanded={pasting} onClick={() => setPasting((p) => !p)}>
          Colar a letra
        </Button>
        <Button variant="outline" onClick={() => onResolve({ mode: 'whisper' })}>
          Usar reconhecimento de voz
        </Button>
        {review.source === 'colada' && (
          <Button variant="outline" onClick={() => onResolve({ mode: 'force' })}>
            Usar mesmo assim
          </Button>
        )}
      </div>
      {pasting && (
        <div className="mt-4">
          <label className="block">
            <span className="text-[13px] font-semibold text-muted">
              Letra da música (copie do Letras.mus.br ou de outro site)
            </span>
            <textarea
              // biome-ignore lint/a11y/noAutofocus: abriu o campo para colar; foco nele.
              autoFocus
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={8}
              maxLength={20_000}
              className="mt-1 block w-full rounded-ctl border border-line bg-bg p-3 text-[15px] focus-visible:border-spot"
            />
          </label>
          <Button
            className="mt-2"
            disabled={!text.trim()}
            onClick={() => onResolve({ lyrics: text, mode: 'auto' })}
          >
            Gerar com esta letra
          </Button>
        </div>
      )}
    </section>
  );
}
