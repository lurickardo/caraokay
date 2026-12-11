import { expect, test } from '@playwright/test';
import { findTestSong, newRound, seedSession } from './flow';

test('medidor começa baixo, alça ajusta e salva; legenda do YouTube fica desligada', async ({
  page,
}) => {
  await seedSession(page);
  await newRound(page, ['Robô']);
  const search = await findTestSong(page);
  await search.press('Control+Enter');
  await page.getByRole('button', { name: 'Começar' }).click({ timeout: 30_000 });
  await page.getByRole('button', { name: 'Pausar' }).waitFor({ timeout: 20_000 });

  const canvas = page.locator('canvas');
  const vh = page.viewportSize()!.height / 100;
  expect((await canvas.boundingBox())!.height).toBeCloseTo(20 * vh, 0);

  const handle = page.getByRole('separator', { name: /Altura do medidor/ });
  const bb = (await handle.boundingBox())!;
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 5);
  await page.mouse.down();
  await page.mouse.move(bb.x + bb.width / 2, bb.y + 5 + 15 * vh, { steps: 6 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute('aria-valuenow', '35');

  await handle.focus();
  await page.keyboard.press('ArrowUp');
  await expect(handle).toHaveAttribute('aria-valuenow', '33');

  // Vídeo de teste tem legenda própria ("♪ Last Christmas…"): não pode aparecer.
  await page.waitForTimeout(12_000);
  const yt = page.frames().find((f) => f.url().includes('youtube'))!;
  expect(await yt.$$eval('.ytp-caption-segment', (els) => els.length)).toBe(0);

  await page.reload();
  await expect(page.getByRole('separator', { name: /Altura do medidor/ })).toHaveAttribute(
    'aria-valuenow',
    '33',
  );
});
