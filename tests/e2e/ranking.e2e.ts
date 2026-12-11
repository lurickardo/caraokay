import { expect, test } from '@playwright/test';

test('ranking: zerar baixa a cópia antes de arquivar; reenviar a mesma cópia é recusado', async ({
  page,
}) => {
  await page.request.post('/api/scores', {
    data: { player: 'Guarda Ranking', songId: 'e2e-la', score: 7777, difficulty: 'easy' },
  });
  await page.goto('/ranking');
  await page.getByRole('tab', { name: 'Período' }).click();
  await expect(page.getByText('Guarda Ranking')).toBeVisible();

  await page.getByRole('button', { name: 'Zerar e arquivar' }).click();
  await page.getByLabel('Nome do ranking arquivado').fill('Festa E2E');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar cópia e zerar' }).click();
  const file = await (await download).path();
  expect((await download).suggestedFilename()).toMatch(/^caraokay-ranking-.*\.json$/);
  await expect(
    page.getByRole('status').filter({ hasText: 'Arquivado como “Festa E2E”' }),
  ).toBeVisible();
  // Em uso agora está vazio; o arquivado mantém a nota.
  await expect(page.getByText('Guarda Ranking')).toHaveCount(0);
  await page.locator('select').first().selectOption({ label: 'Festa E2E' });
  await expect(page.getByText('Guarda Ranking')).toBeVisible();

  await page.locator('input[type=file]').setInputFiles(file);
  await expect(page.getByRole('alert')).toContainText('já está aqui, como “Festa E2E”');
});
