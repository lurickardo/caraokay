import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, type Board } from '@/lib/api';

// Guardar o ranking para o ano que vem: escolher qual ver, filtrar por período, baixar cópia,
// trazer um antigo de volta e zerar (o atual vira arquivado; nada é apagado).

const day = (s: string | null) =>
  s ? new Date(`${s.slice(0, 10)}T12:00`).toLocaleDateString('pt-BR') : '';

export function boardSummary(b: Board) {
  if (!b.scores) return 'nenhuma nota';
  const span = b.first && b.last ? `, de ${day(b.first)} a ${day(b.last)}` : '';
  return `${b.scores} ${b.scores === 1 ? 'nota' : 'notas'}${span}`;
}

interface Props {
  boards: Board[];
  selected: Board | undefined;
  onSelect: (id: number) => void;
  from: string;
  to: string;
  onPeriod: (from: string, to: string) => void;
  /** Lista de rankings ainda chegando. */
  loading?: boolean;
  /** Depois de importar/zerar: recarrega e mostra o board indicado (ou o atual). */
  onChanged: (show: number | null) => void;
}

type Busy = 'download' | 'import' | 'rotate' | null;

export function BoardBar({
  boards,
  selected,
  onSelect,
  from,
  to,
  onPeriod,
  onChanged,
  loading = false,
}: Props) {
  const [busy, setBusy] = useState<Busy>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [arming, setArming] = useState(false);
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const isActive = selected && !selected.archivedAt;

  /** `label` é o que está acontecendo; fica na região viva até o fim da ação. */
  const run = async (kind: Exclude<Busy, null>, label: string, fn: () => Promise<string>) => {
    setBusy(kind);
    setMsg({ text: label });
    try {
      setMsg({ text: await fn() });
    } catch (e) {
      setMsg({ text: (e as Error).message, error: true });
    } finally {
      setBusy(null);
    }
  };

  const download = () =>
    selected &&
    run(
      'download',
      'Baixando o ranking…',
      async () => `Cópia salva em Downloads: ${await api.downloadBoard(selected.id)}`,
    );

  const upload = (file: File) =>
    run('import', 'Enviando o ranking…', async () => {
      const r = await api.importBoard(await file.text());
      onChanged(r.id);
      return `“${r.name}” recebido com ${r.scores} ${r.scores === 1 ? 'nota' : 'notas'}, guardado à parte.`;
    });

  const rotate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    void run('rotate', 'Baixando a cópia…', async () => {
      // Cópia primeiro: se o download falhar, não zera.
      await api.downloadBoard(selected.id);
      setMsg({ text: 'Zerando o ranking…' });
      const r = await api.rotateBoard(name.trim());
      setArming(false);
      onChanged(null);
      return `Arquivado como “${r.name}” (cópia em Downloads). O ranking atual começou do zero.`;
    });
  };

  return (
    <section
      aria-label="Escolher e guardar ranking"
      aria-busy={loading || !!busy}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <label className="flex min-w-[16rem] flex-1 flex-col gap-1 text-[13px]">
          <span className="font-semibold text-muted">Ranking</span>
          <select
            aria-describedby="board-summary"
            value={selected?.id ?? ''}
            disabled={loading || !!busy}
            onChange={(e) => onSelect(Number(e.target.value))}
            className="h-11 rounded-ctl border border-line bg-surface px-3 text-[15px] disabled:opacity-50"
          >
            {loading && boards.length === 0 && <option value="">Carregando rankings…</option>}
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.archivedAt ? b.name : `${b.name} (em uso)`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="font-semibold text-muted">De</span>
          <input
            type="date"
            value={from}
            max={to || undefined}
            disabled={!!busy}
            onChange={(e) => onPeriod(e.target.value, to)}
            className="h-11 rounded-ctl border border-line bg-surface px-3 text-[15px] tabular-nums [color-scheme:dark] disabled:opacity-50"
          />
        </label>
        <label className="flex flex-col gap-1 text-[13px]">
          <span className="font-semibold text-muted">Até</span>
          <input
            type="date"
            value={to}
            min={from || undefined}
            disabled={!!busy}
            onChange={(e) => onPeriod(from, e.target.value)}
            className="h-11 rounded-ctl border border-line bg-surface px-3 text-[15px] tabular-nums [color-scheme:dark] disabled:opacity-50"
          />
        </label>
        {(from || to) && (
          <Button variant="ghost" disabled={!!busy} onClick={() => onPeriod('', '')}>
            Ver tudo
          </Button>
        )}
      </div>

      {selected && (
        <p id="board-summary" className="-mt-2 text-[13px] text-muted">
          {boardSummary(selected)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          pending={busy === 'download'}
          disabled={!selected || !!busy}
          onClick={download}
        >
          Baixar ranking
        </Button>
        <Button
          variant="ghost"
          pending={busy === 'import'}
          disabled={!!busy}
          onClick={() => fileRef.current?.click()}
        >
          Enviar ranking antigo
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) void upload(f);
          }}
        />
        {isActive && !arming && (
          <Button
            variant="ghost"
            disabled={!!busy || !selected?.scores}
            onClick={() => {
              setName(`Ranking até ${new Date().toLocaleDateString('pt-BR')}`);
              setArming(true);
            }}
          >
            Zerar e arquivar
          </Button>
        )}
      </div>

      {arming && selected && (
        <form
          onSubmit={rotate}
          className="flex flex-col gap-3 rounded-ctl bg-surface p-4 md:max-w-2xl"
          aria-label="Zerar e arquivar o ranking atual"
        >
          <p className="text-[15px] [text-wrap:pretty]">
            {selected.scores === 1
              ? 'A nota atual fica guardada'
              : `As ${selected.scores} notas atuais ficam guardadas`}{' '}
            com o nome abaixo e o ranking em uso volta a zero. Antes, uma cópia em JSON vai para
            Downloads. Nada é apagado.
          </p>
          <label className="flex flex-col gap-1 text-[13px]">
            <span className="font-semibold text-muted">Nome do ranking arquivado</span>
            <input
              value={name}
              onChange={(e) => setName(e.target.value.slice(0, 80))}
              required
              disabled={!!busy}
              className="h-11 border-b border-line bg-transparent text-lg font-extrabold [font-stretch:85%]"
            />
          </label>
          <div className="flex gap-2">
            <Button type="submit" variant="outline" pending={busy === 'rotate'} disabled={!!busy}>
              Baixar cópia e zerar
            </Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => setArming(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      )}

      {msg && (
        <p
          role={msg.error ? 'alert' : 'status'}
          className={msg.error ? 'text-[15px] text-miss' : 'text-[15px] text-muted'}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
