import { expect, test } from '@playwright/test';
import { newRound, seedSession } from './flow';

test('baixar do catálogo: barra mostra etapas e porcentagem, depois entra na fila', async ({
  page,
}) => {
  await seedSession(page);
  const search = await newRound(page, ['Robô']);
  await search.fill('9001');
  await expect(page.getByRole('option', { name: /Teste Download/ })).toBeVisible();
  await search.press('Enter');

  // .txt demora 2,5 s no catálogo falso: a linha precisa mostrar o progresso nesse meio tempo.
  const row = page.getByRole('option', { name: /Teste Download/ });
  await expect(row.getByText('Baixando a partitura…')).toBeVisible();
  await expect(row.getByText(/^\d+%$/)).toBeVisible();
  await expect(row).toHaveAttribute('aria-busy', 'true');

  // Enter põe na fila; trilha sem voz já existe (fixture) → item fica pronto para cantar.
  const queue = page.getByRole('region', { name: /Fila/ });
  await expect(queue.getByText('Teste Download, E2E')).toBeVisible({ timeout: 15_000 });
  await expect(queue.getByText('Trilha sem voz pronta')).toBeVisible();
  await queue.getByRole('button', { name: 'Cantar' }).click();
  await page.waitForURL('**/cantar/e2e-baixar?fila=*');
  await expect(page.getByRole('heading', { name: 'Teste Download' }).first()).toBeVisible();
});
