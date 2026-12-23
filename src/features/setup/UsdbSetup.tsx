import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, type UsdbLogin } from '@/lib/api';

const REGISTER = 'https://usdb.animux.de/index.php?link=register';

/** Usuário e senha do USDB. O servidor confere no site antes de guardar. */
export function UsdbLoginForm({
  onSaved,
  submitLabel = 'Entrar',
  initialUser = '',
}: {
  onSaved: (login: UsdbLogin) => void;
  submitLabel?: string;
  initialUser?: string;
}) {
  const id = useId();
  const [user, setUser] = useState(initialUser);
  const [pass, setPass] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user.trim() || !pass) return setError('Preencha usuário e senha.');
    setPending(true);
    setError(null);
    try {
      onSaved(await api.saveUsdbLogin(user.trim(), pass));
      setPass('');
    } catch (err) {
      const msg = (err as Error).message; // servidor manda em minúscula, começo de frase aqui
      setError(`${msg.charAt(0).toUpperCase()}${msg.slice(1)}.`);
    } finally {
      setPending(false);
    }
  };

  const field = 'h-11 rounded-ctl border border-line bg-surface px-3 text-[15px] text-fg';
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" aria-busy={pending || undefined}>
      <div className="grid gap-4 sm:grid-cols-2">
        <label htmlFor={`${id}-user`} className="flex flex-col gap-1 text-[13px]">
          <span className="text-muted">Usuário do USDB</span>
          <input
            id={`${id}-user`}
            className={field}
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={64}
            value={user}
            onChange={(e) => setUser(e.target.value)}
          />
        </label>
        <label htmlFor={`${id}-pass`} className="flex flex-col gap-1 text-[13px]">
          <span className="text-muted">Senha</span>
          <input
            id={`${id}-pass`}
            type="password"
            className={field}
            autoComplete="current-password"
            maxLength={128}
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
        </label>
      </div>
      {error && (
        <p role="alert" className="text-[15px] text-miss">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" pending={pending}>
          {pending ? 'Conferindo no USDB…' : submitLabel}
        </Button>
        <span className="text-[13px] text-muted">Fica guardado só neste computador.</span>
      </div>
    </form>
  );
}

/**
 * Antes do 1º uso: conta do USDB obrigatória (decisão do dono). Tela de passos, sem enfeite: quem
 * abre é alguém sem familiaridade com o site, então diz por que, como criar e onde digitar.
 */
export function UsdbSetup({ onDone }: { onDone: () => void }) {
  const section = 'grid gap-4 border-t border-line pt-6 md:grid-cols-[14rem_1fr]';
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-col gap-12 px-6 pb-16 pt-10">
      <div className="flex flex-col gap-4">
        <img
          src="/brand/logo.svg"
          alt="caraOkay"
          width={213}
          height={36}
          className="h-9 w-auto self-start"
        />
        <h1 className="text-hero font-extrabold [font-stretch:80%] [text-wrap:balance]">
          Falta um passo antes da festa
        </h1>
        <p className="max-w-2xl text-lg text-muted [text-wrap:pretty]">
          Entre com uma conta do USDB. Leva uns 3 minutos e é só desta vez.
        </p>
      </div>

      <section className={section}>
        <h2 className="text-xl font-extrabold [font-stretch:85%]">Por quê</h2>
        <p className="max-w-2xl text-[15px] [text-wrap:pretty]">
          O USDB (usdb.animux.de) é o maior acervo de karaokê no formato que o caraOkay usa: dezenas
          de milhares de músicas com letra e notas prontas, feitas por fãs. A conta é grátis, mas o
          site só entrega as músicas para quem está logado. Sem ela, a busca encontra bem menos
          músicas.
        </p>
      </section>

      <section className={section}>
        <h2 className="text-xl font-extrabold [font-stretch:85%]">Como criar a conta</h2>
        <ol className="flex max-w-2xl flex-col border-t border-line text-[15px]">
          <li className="grid grid-cols-[2rem_1fr] border-b border-line py-4">
            <span className="font-extralight tabular-nums text-muted">1</span>
            <span>
              <a
                href={REGISTER}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-fg underline underline-offset-4"
              >
                Abra o cadastro do USDB
              </a>{' '}
              (abre em outra aba; o site é em inglês).
            </span>
          </li>
          <li className="grid grid-cols-[2rem_1fr] border-b border-line py-4">
            <span className="font-extralight tabular-nums text-muted">2</span>
            <span>
              Escolha um nome de usuário e uma senha, informe seu e-mail e envie o formulário. Se
              chegar um e-mail de confirmação, abra o link dele.
            </span>
          </li>
          <li className="grid grid-cols-[2rem_1fr] border-b border-line py-4">
            <span className="font-extralight tabular-nums text-muted">3</span>
            <span>Volte para esta aba e entre com o mesmo usuário e senha.</span>
          </li>
        </ol>
      </section>

      <section className={section}>
        <h2 className="text-xl font-extrabold [font-stretch:85%]">Sua conta</h2>
        <div className="max-w-2xl">
          <UsdbLoginForm onSaved={onDone} />
        </div>
      </section>
    </main>
  );
}
