import { expect, type Page, test } from '@playwright/test';
import { findTestSong, newRound, seedSession } from './flow';

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

test('celular 390 px: início, rodada e música cabem sem rolagem lateral', async ({ page }) => {
  await seedSession(page);
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Cantar agora' })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole('button', { name: 'Montar rodada' }).click();
  await expect(page.getByRole('button', { name: /^Duelo/ })).toBeVisible();
  await noSideScroll(page);

  await page.getByRole('button', { name: /^Duelo/ }).click();
  // CTA fixo embaixo, visível sem rolar, dizendo o que falta.
  await expect(page.getByRole('button', { name: /Escolha mais 2 pessoas/ })).toBeInViewport();
  await noSideScroll(page);

  await newRound(page, ['Ana', 'Bia'], 'Duelo');
  await findTestSong(page);
  await expect(page.getByRole('button', { name: 'Cantar agora: Teste Lá' })).toBeInViewport();
  await noSideScroll(page);
});
