import { expect, test } from '@playwright/test';
import { newRound, seedSession } from './flow';

// Regra 3 (CLAUDE.md): nada carrega em silêncio. Cada espera aparece com aria-busy + role=status.

const later = (ms: number) => async (route: { continue: () => Promise<void> }) => {
  await new Promise((r) => setTimeout(r, ms));
  await route.continue();
};

test('ranking da noite: skeleton anunciado enquanto carrega', async ({ page }) => {
  await page.route('**/api/night', later(1200));
  await page.goto('/ranking');
  const wait = page.getByRole('status').filter({ hasText: 'Carregando o ranking da noite' });
  await expect(wait).toBeVisible();
  await expect(wait).toHaveAttribute('aria-busy', 'true');
  await expect(wait).toHaveCount(0, { timeout: 10_000 });
});

test('canto: skeleton da música enquanto abre', async ({ page }) => {
  await seedSession(page);
  await page.route('**/api/songs/e2e-la', later(1200));
  await page.goto('/cantar/e2e-la');
  await expect(page.getByRole('status').filter({ hasText: 'Carregando música' })).toHaveAttribute(
    'aria-busy',
    'true',
  );
  await expect(page.getByRole('heading', { name: /./ }).first()).toBeVisible({ timeout: 10_000 });
});

test('busca de músicas com servidor fora: erro com saída, sem skeleton eterno', async ({
  page,
}) => {
  await seedSession(page);
  await page.route('**/api/catalog**', (r) => r.abort());
  const search = await newRound(page, ['Robô']);
  await expect(search).toBeVisible();
  const alert = page.getByRole('alert').filter({ hasText: 'Não deu para buscar' });
  await expect(alert).toBeVisible();
  await expect(page.locator('#song-list')).toHaveAttribute('aria-busy', 'false');
  await page.unroute('**/api/catalog**');
  await alert.getByRole('button', { name: 'Tentar de novo' }).click();
  await expect(alert).toHaveCount(0);
});

test('rota que não existe mostra a página de erro com saída', async ({ page }) => {
  await page.goto('/nada-aqui');
  await expect(page.getByRole('heading', { name: 'Essa página não existe' })).toBeVisible();
  await page.getByRole('link', { name: 'Voltar ao início' }).click();
  await expect(page).toHaveURL(/\/$/);
});
