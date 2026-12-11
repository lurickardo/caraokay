import { expect, type Page } from '@playwright/test';

/**
 * Atraso do mic já "medido": o mic falso não ouve os bipes da calibração automática.
 * Também zera a fila e o formulário (sessão nova a cada teste).
 */
export async function seedSession(page: Page, extra: Record<string, unknown> = {}) {
  // Erro de página aparece no relatório (ajuda quando o canto trava).
  page.on('pageerror', (e) => console.log(`[pageerror] ${e.message}`));
  await page.addInitScript((state) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      'caraokay-session',
      JSON.stringify({ state: { latencyByDevice: { padrao: 150 }, ...state }, version: 2 }),
    );
    localStorage.removeItem('caraokay-fila');
  }, extra);
}

/** Monta a rodada pelo assistente: modo → pessoas (entram na turma pelo nome) → passo Música. */
export async function newRound(
  page: Page,
  names: string[],
  mode: 'Solo' | 'Duelo' | 'Dueto' | 'Passa o mic' = 'Solo',
) {
  await page.goto('/rodada?passo=modo');
  await page.getByRole('button', { name: new RegExp(`^${mode}`) }).click();
  const input = page.getByLabel('Nome de quem vai entrar na turma');
  for (const n of names) {
    await input.fill(n);
    await input.press('Enter');
  }
  await page.getByRole('button', { name: 'Escolher a música' }).click();
  return page.getByRole('combobox', { name: /Buscar música/ });
}

/** Acha a música de teste no passo Música e devolve a busca (Enter = fila, Ctrl+Enter = canta). */
export async function findTestSong(page: Page) {
  const search = page.getByRole('combobox', { name: /Buscar música/ });
  await search.fill('teste la');
  await expect(page.getByRole('option', { name: /Teste Lá/ })).toBeVisible();
  return search;
}

/** Rodada solo, ⌘/Ctrl+Enter canta agora, canta até o fim e devolve a nota. */
export async function singTestSong(page: Page, player: string) {
  await seedSession(page);
  await newRound(page, [player]);
  const search = await findTestSong(page);
  await search.press('Control+Enter');
  await page.waitForURL('**/cantar/e2e-la?fila=*');
  const start = page.getByRole('button', { name: 'Começar' });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();
  await page.waitForURL('**/resultado', { timeout: 60_000 });
  const label = await page.getByLabel(/Nota final/).getAttribute('aria-label');
  return Number(label?.replace(/\D/g, ''));
}
