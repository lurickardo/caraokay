import { expect, test } from '@playwright/test';
import { singTestSong } from './flow';

test('desafinado (3 semitons acima): nota baixa', async ({ page }) => {
  const score = await singTestSong(page, 'Robô Desafinado');
  expect(score).toBeLessThan(1000);
  await expect(page.getByRole('heading', { name: 'Desafinou geral' })).toBeVisible();
});
