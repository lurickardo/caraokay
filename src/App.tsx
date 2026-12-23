import { motion } from 'motion/react';
import { Component, lazy, type ReactNode, Suspense } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useOutlet } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Busy, Skeleton } from '@/components/ui/loading';
import { QueuePanel } from '@/features/queue/QueuePanel';
import { RosterPage } from '@/features/roster/RosterPage';
import { RoundPage } from '@/features/round/RoundPage';
import { UsdbSetup } from '@/features/setup/UsdbSetup';
import { StartPage } from '@/features/start/StartPage';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { EASE } from '@/lib/motion';
import { useAsync } from '@/lib/useAsync';

// Telas fora do caminho da rodada (canto, resultado, ranking, ajustes) vêm em pacote à parte:
// o notebook da festa abre mais rápido. Enquanto o pacote chega, `PageSkeleton`.
const RankingPage = lazy(() =>
  import('@/features/ranking/RankingPage').then((m) => ({ default: m.RankingPage })),
);
const ResultPage = lazy(() =>
  import('@/features/result/ResultPage').then((m) => ({ default: m.ResultPage })),
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })),
);
const SingPage = lazy(() =>
  import('@/features/sing/SingPage').then((m) => ({ default: m.SingPage })),
);

/** Espera de uma tela inteira: título e linhas no ritmo das listas do app. */
function PageSkeleton() {
  return (
    <Busy label="Carregando a tela…" className="mx-auto w-full max-w-5xl px-4 pt-10 sm:px-6">
      <div aria-hidden className="flex flex-col">
        <Skeleton className="h-12 w-2/3 rounded-ctl md:w-1/3" />
        {Array.from({ length: 4 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: placeholders sem identidade.
          <div key={i} className="flex items-center gap-6 border-b border-line py-5">
            <Skeleton className="h-8 w-8 rounded-ctl" />
            <Skeleton className="h-6 w-40 rounded-ctl" />
            <Skeleton className="ml-auto h-8 w-20 rounded-ctl" />
          </div>
        ))}
      </div>
    </Busy>
  );
}

const later = (node: ReactNode) => <Suspense fallback={<PageSkeleton />}>{node}</Suspense>;

/** Erro de render ou pacote que não veio (rede): diz o que houve e dá a saída. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 pt-10">
        <h1 className="text-hero font-extrabold [font-stretch:80%]">
          Não deu para abrir esta tela
        </h1>
        <p className="text-lg text-muted">Confira se o servidor segue rodando e tente de novo.</p>
        <div>
          <Button onClick={() => window.location.reload()}>Recarregar</Button>
        </div>
      </main>
    );
  }
}

/** Sem conta do USDB o app não abre: a tela de passos vem antes de tudo (só na 1ª vez). */
function UsdbGate({ children }: { children: ReactNode }) {
  const { data, error, loading, reload } = useAsync(api.usdbLogin, []);
  if (error) {
    return (
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 pt-10">
        <h1 className="text-hero font-extrabold [font-stretch:80%]">O caraOkay não respondeu</h1>
        <p role="alert" className="text-lg text-muted">
          Confira se a janela preta do caraOkay continua aberta e tente de novo.
        </p>
        <div>
          <Button onClick={reload}>Tentar de novo</Button>
        </div>
      </main>
    );
  }
  if (loading && !data) return <PageSkeleton />;
  if (!data?.configured) return <UsdbSetup onDone={reload} />;
  return children;
}

function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 pt-10">
      <h1 className="text-hero font-extrabold [font-stretch:80%]">Essa página não existe</h1>
      <p>
        <Link to="/" className="text-lg font-semibold underline underline-offset-4">
          Voltar ao início
        </Link>
      </p>
    </main>
  );
}

/**
 * Troca de tela: a nova entra assentando (300 ms OutQuint). Sem esperar a saída da anterior:
 * com a aba em segundo plano o navegador congela animações e a troca ficava presa.
 */
function Screen() {
  const outlet = useOutlet();
  const { pathname } = useLocation();
  return (
    <motion.div
      key={pathname}
      className="flex flex-1 flex-col"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.3, ease: EASE.outQuint } }}
    >
      {later(outlet)}
    </motion.div>
  );
}

function Shell() {
  const link = ({ isActive }: { isActive: boolean }) =>
    cn(
      'relative flex h-11 items-center px-2 text-[15px] font-semibold transition-colors duration-150 sm:px-3',
      isActive
        ? 'text-fg after:absolute after:inset-x-2 sm:after:inset-x-3 after:bottom-1 after:h-[2px] after:bg-spot'
        : 'text-muted [@media(hover:hover)]:hover:text-fg',
    );
  return (
    <div className="flex min-h-full flex-col">
      <nav className="mx-auto flex w-full max-w-5xl items-center px-4 pt-5 sm:px-6">
        <NavLink to="/" className="mr-auto flex h-11 items-center" aria-label="caraOkay, início">
          {/* Logo de public/brand (DESIGN.md § Marca). Celular: só o símbolo, para caber o menu. */}
          <picture>
            <source media="(max-width: 639px)" srcSet="/brand/mark.svg" width={36} height={36} />
            <img
              src="/brand/logo.svg"
              alt=""
              width={213}
              height={36}
              className="block h-9 w-auto"
            />
          </picture>
        </NavLink>
        <NavLink to="/" end className={link}>
          Início
        </NavLink>
        <NavLink to="/turma" className={link}>
          Turma
        </NavLink>
        <NavLink to="/ranking" className={link}>
          Ranking
        </NavLink>
        <NavLink to="/ajustes" className={link}>
          Ajustes
        </NavLink>
      </nav>
      <Screen />
    </div>
  );
}

export function App() {
  return (
    <Guard>
      <UsdbGate>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<StartPage />} />
            <Route path="turma" element={<RosterPage />} />
            <Route path="rodada" element={<RoundPage />} />
            <Route
              path="fila"
              element={
                <main className="mx-auto w-full max-w-5xl px-4 pb-16 sm:px-6">
                  <QueuePanel />
                </main>
              }
            />
            <Route path="ranking" element={<RankingPage />} />
            <Route path="ajustes" element={<SettingsPage />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="cantar/:id" element={later(<SingPage />)} />
          <Route path="resultado" element={later(<ResultPage />)} />
        </Routes>
      </UsdbGate>
    </Guard>
  );
}
