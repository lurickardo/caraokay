import { expect, test } from '@playwright/test';
import { newRound, seedSession, singTestSong } from './flow';

test('afinado: busca + Ctrl+Enter abre, nota alta, faixa máxima e entra no ranking', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const score = await singTestSong(page, 'Robô Afinado');
  expect(score).toBeGreaterThan(8500);
  await expect(page.getByRole('heading', { name: 'Lenda do Réveillon' })).toBeVisible();
  await expect(page.getByText(/º lugar na noite/)).toBeVisible();

  await page.getByRole('button', { name: 'Ver ranking' }).click();
  await expect(page.getByRole('cell', { name: /Robô Afinado/ }).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('busca sem resultado orienta o usuário', async ({ page }) => {
  await seedSession(page);
  const search = await newRound(page, ['Robô']);
  await search.fill('zzzz inexistente');
  await expect(page.getByText(/Nada com “zzzz inexistente”/)).toBeVisible();
});
