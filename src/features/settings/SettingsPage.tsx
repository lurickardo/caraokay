import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Bar, Busy, Skeleton, Spinner } from '@/components/ui/loading';
import { CLICKS_MS, type FrameSink, measureLatency } from '@/features/audio/calibrate';
import { useMics } from '@/features/audio/useMic';
import { UsdbLoginForm } from '@/features/setup/UsdbSetup';
import { noteName } from '@/features/sing/highway';
import { api } from '@/lib/api';
import { useAsync } from '@/lib/useAsync';
import {
  LATENCY_FALLBACK,
  latencyKey,
  MAX_MICS,
  type Mic,
  useSession,
} from '@/stores/sessionStore';

export function SettingsPage() {
  const { mics, latencyByDevice, set, sfxVolume, sfxMuted, lessMotion } = useSession();
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [live, setLive] = useState<{ level: number; midi: number | null }[]>([]);
  const [measuring, setMeasuring] = useState(false);
  const [clicks, setClicks] = useState(0);
  // Lista de entradas ainda sendo lida (os nomes só vêm depois da permissão).
  const [listing, setListing] = useState(true);
  const [report, setReport] = useState<string | null>(null);
  const sink = useRef<FrameSink>(null);
  const mic = useMics((k, f) => {
    sink.current?.(k, f);
    setLive((l) => {
      const n = [...l];
      n[k] = { level: f.rms, midi: f.midi };
      return n;
    });
  });

  // Rótulos dos dispositivos só aparecem após permissão do mic.
  useEffect(() => {
    if (mic.status !== 'on' && mic.status !== 'idle') return;
    setListing(true);
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((d) => setDevices(d.filter((x) => x.kind === 'audioinput')))
      .catch(() => setDevices([]))
      .finally(() => setListing(false));
  }, [mic.status]);

  const patchMic = (k: number, patch: Partial<Mic>) => {
    mic.stop();
    set({ mics: mics.map((m, i) => (i === k ? { ...m, ...patch } : m)) });
  };
  const setLatency = (deviceId: string | null, ms: number) =>
    set({ latencyByDevice: { ...latencyByDevice, [latencyKey(deviceId)]: ms } });

  const measure = async () => {
    setMeasuring(true);
    setClicks(0);
    setReport(null);
    try {
      const got = await measureLatency(
        (s) => {
          sink.current = s;
        },
        mics.length,
        setClicks,
      );
      const patch = { ...useSession.getState().latencyByDevice };
      got.forEach((ms, k) => {
        if (ms !== null) patch[latencyKey(mics[k]!.deviceId)] = ms;
      });
      set({ latencyByDevice: patch });
      const deaf = got.flatMap((ms, k) => (ms === null ? [mics[k]!.name] : []));
      setReport(
        deaf.length
          ? `${deaf.join(', ')} não ouviu os bipes. Aumente o volume da caixa (sem fone) e meça de novo.`
          : 'Atraso medido em todos os microfones.',
      );
    } catch (e) {
      setReport(`Não deu para medir: ${(e as Error).message}`);
    } finally {
      setMeasuring(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-6 pb-16 pt-10">
      <h1 className="text-hero font-extrabold [font-stretch:80%]">Ajustes</h1>

      <section className="grid gap-4 border-t border-line pt-6 md:grid-cols-[14rem_1fr]">
        <div>
          <h2 className="text-xl font-extrabold [font-stretch:85%]">Microfones da festa</h2>
          <p className="mt-2 text-[13px] text-muted">
            Na tela inicial, cada cantor escolhe um destes. Mesmo mic para duas pessoas: elas
            revezam por trecho.
          </p>
        </div>
        <div className="flex flex-col gap-6">
          <ol className="flex flex-col border-t border-line">
            {mics.map((m, k) => {
              const measured = latencyByDevice[latencyKey(m.deviceId)];
              const l = live[k];
              return (
                <li
                  // biome-ignore lint/suspicious/noArrayIndexKey: mic é identificado pela posição.
                  key={k}
                  className="grid gap-3 border-b border-line py-4 md:grid-cols-[1fr_1fr_auto]"
                >
                  <label className="flex flex-col gap-1 text-[13px]">
                    <span className="text-muted">Apelido</span>
                    <input
                      value={m.name}
                      disabled={measuring}
                      onChange={(e) => patchMic(k, { name: e.target.value.slice(0, 24) })}
                      className="h-11 border-b border-line bg-transparent text-lg font-extrabold [font-stretch:85%]"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[13px]">
                    <span className="text-muted">Entrada</span>
                    <select
                      value={m.deviceId ?? ''}
                      disabled={measuring}
                      onChange={(e) => patchMic(k, { deviceId: e.target.value || null })}
                      className="h-11 rounded-ctl border border-line bg-surface px-3 text-[15px] disabled:opacity-50"
                    >
                      <option value="">
                        {listing ? 'Procurando entradas…' : 'Padrão do sistema'}
                      </option>
                      {devices.map((d, i) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label || `Microfone ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex items-end justify-end">
                    {mics.length > 1 && (
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Tirar microfone"
                        aria-label={`Tirar ${m.name}`}
                        disabled={measuring}
                        onClick={() => {
                          mic.stop();
                          set({ mics: mics.filter((_, i) => i !== k) });
                        }}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-4 md:col-span-3">
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-bg" aria-hidden>
                      <div
                        className="h-full origin-left bg-hit transition-transform duration-75 ease-out"
                        style={{ transform: `scaleX(${Math.min(1, (l?.level ?? 0) * 8)})` }}
                      />
                    </div>
                    <output className="w-20 text-right text-[1.75rem] font-extralight">
                      {mic.status === 'on' && l?.midi != null ? noteName(l.midi) : '—'}
                    </output>
                  </div>
                  <label className="flex flex-col gap-2 text-[13px] md:col-span-3">
                    <span className="text-muted">
                      Atraso: <strong className="text-fg">{measured ?? LATENCY_FALLBACK} ms</strong>
                      {measured === undefined && ' (ainda não medido: mede sozinho na 1ª música)'}
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={400}
                      step={10}
                      value={measured ?? LATENCY_FALLBACK}
                      onChange={(e) => setLatency(m.deviceId, Number(e.target.value))}
                      aria-label={`Atraso de ${m.name}`}
                      className="accent-[hsl(var(--spot))]"
                    />
                  </label>
                </li>
              );
            })}
          </ol>

          <div className="flex flex-wrap items-center gap-3">
            {mic.status === 'on' ? (
              <Button variant="outline" onClick={mic.stop} disabled={measuring}>
                Parar teste
              </Button>
            ) : (
              <Button
                pending={mic.status === 'starting' || mic.status === 'calibrating'}
                onClick={() => mic.start(mics.map((m) => m.deviceId))}
              >
                Testar microfones
              </Button>
            )}
            <Button
              variant="outline"
              disabled={mic.status !== 'on'}
              pending={measuring}
              onClick={measure}
            >
              Medir atraso (8 bipes)
            </Button>
            {mics.length < MAX_MICS && (
              <Button
                variant="ghost"
                disabled={measuring}
                onClick={() => {
                  mic.stop();
                  set({ mics: [...mics, { deviceId: null, name: `Mic ${mics.length + 1}` }] });
                }}
              >
                Adicionar microfone
              </Button>
            )}
          </div>
          {(mic.status === 'starting' || mic.status === 'calibrating' || measuring) && (
            <div role="status" aria-busy="true" className="flex flex-col gap-2 text-sm text-muted">
              <span className="flex items-center gap-2">
                <Spinner className="h-3.5 w-3.5" />
                {measuring
                  ? `Medindo o atraso: bipe ${Math.min(clicks, CLICKS_MS.length)} de ${CLICKS_MS.length}…`
                  : mic.status === 'starting'
                    ? 'Aguardando a permissão do microfone…'
                    : 'Silêncio por um segundo: medindo o ruído da sala…'}
              </span>
              {measuring && <Bar p={Math.min(clicks, CLICKS_MS.length) / CLICKS_MS.length} />}
            </div>
          )}
          {mic.error && (
            <p role="alert" className="text-sm text-miss">
              {mic.error}
            </p>
          )}
          {report && (
            <p role="status" className="text-sm text-fg">
              {report}
            </p>
          )}
          <p className="text-sm text-muted">
            Cante uma nota firme: o nome da nota deve ficar estável. Se ficar pulando, aproxime o
            mic da boca ou abaixe o som da caixa. A medição toca 8 bipes pela caixa: com fone o mic
            não ouve e não dá para medir. Bluetooth costuma ter atraso grande; prefira mic com fio
            ou USB. Para letra fora de sincronia com o vídeo use ← → durante a música.
          </p>
        </div>
      </section>

      <section className="grid gap-4 border-t border-line pt-6 md:grid-cols-[14rem_1fr]">
        <div>
          <h2 className="text-xl font-extrabold [font-stretch:85%]">Jogo</h2>
          <p className="mt-2 text-[13px] text-muted">
            Sons tocam em menus, na contagem e no resultado. Durante a música, nunca: a caixa vaza
            no microfone.
          </p>
        </div>
        <div className="flex flex-col gap-5">
          <label className="flex flex-col gap-2 text-[13px]">
            <span className="text-muted">
              Volume dos efeitos:{' '}
              <strong className="text-fg">
                {sfxMuted ? 'mudo' : `${Math.round(sfxVolume * 100)}%`}
              </strong>
            </span>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={sfxVolume}
                disabled={sfxMuted}
                onChange={(e) => set({ sfxVolume: Number(e.target.value) })}
                aria-label="Volume dos efeitos sonoros"
                className="h-11 flex-1 accent-[hsl(var(--spot))]"
              />
              <Button
                variant="outline"
                aria-pressed={sfxMuted}
                onClick={() => set({ sfxMuted: !sfxMuted })}
              >
                {sfxMuted ? 'Ligar sons' : 'Silenciar'}
              </Button>
            </div>
          </label>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-[15px]">
            <input
              type="checkbox"
              checked={lessMotion}
              onChange={(e) => set({ lessMotion: e.target.checked })}
              className="h-5 w-5 accent-[hsl(var(--spot))]"
            />
            <span>
              Menos movimento
              <span className="block text-[13px] text-muted">
                Tira tremores, quiques e partículas; mantém cores e números. O sistema já pode pedir
                isso sozinho.
              </span>
            </span>
          </label>
        </div>
      </section>

      <UsdbSection />
    </main>
  );
}

/** Trocar a conta do USDB (a 1ª vez é pedida antes de abrir o app, `UsdbGate`). */
function UsdbSection() {
  const { data, error, loading, reload } = useAsync(api.usdbLogin, []);
  return (
    <section className="grid gap-4 border-t border-line pt-6 md:grid-cols-[14rem_1fr]">
      <div>
        <h2 className="text-xl font-extrabold [font-stretch:85%]">Conta do USDB</h2>
        <p className="mt-2 text-[13px] text-muted">
          Acervo grande de músicas na busca. A senha nova só é guardada se o USDB aceitar.
        </p>
      </div>
      <div className="flex flex-col gap-4">
        {error ? (
          <p role="alert" className="text-[15px] text-miss">
            Não deu para ler a conta.{' '}
            <button type="button" className="font-semibold underline" onClick={reload}>
              Tentar de novo
            </button>
          </p>
        ) : loading && !data ? (
          <Busy label="Lendo a conta do USDB…">
            <Skeleton className="h-6 w-56 rounded-ctl" />
          </Busy>
        ) : (
          <p className="text-[15px]">
            Entrando como <strong className="font-semibold">{data?.user}</strong>.
          </p>
        )}
        <UsdbLoginForm onSaved={reload} submitLabel="Trocar conta" />
      </div>
    </section>
  );
}
