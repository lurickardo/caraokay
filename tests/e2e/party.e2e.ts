import { expect, test } from '@playwright/test';
import { findTestSong, newRound, seedSession } from './flow';

test('fila: Enter enfileira, rodízio intercala cantores, × tira da fila', async ({ page }) => {
  await seedSession(page);
  for (const who of ['Ana', 'Ana', 'Bia']) {
    await newRound(page, [who]);
    const search = await findTestSong(page);
    await search.press('Enter');
    await expect(page.getByText(`Na fila: ${who}, Teste Lá.`)).toBeVisible();
  }
  const queue = page.getByRole('region', { name: /Fila/ });
  const rows = queue.getByRole('listitem');
  // Rodízio: Bia passa na frente do segundo pedido da Ana.
  await expect(rows.nth(0)).toContainText('Ana');
  await expect(rows.nth(1)).toContainText('Bia');
  await expect(rows.nth(2)).toContainText('Ana');
  await expect(queue.getByText('Trilha sem voz pronta').first()).toBeVisible();
  // Operador reorganiza: Bia desce, a última passa para a frente; a ordem sobrevive ao F5.
  await queue.getByRole('button', { name: 'Descer Teste Lá de Bia' }).click();
  await expect(rows.nth(2)).toContainText('Bia');
  await queue.getByRole('button', { name: 'Passar Teste Lá de Bia para a frente' }).click();
  await expect(rows.nth(0)).toContainText('Bia');
  await page.reload();
  await expect(rows.nth(0)).toContainText('Bia');
  await expect(rows).toHaveCount(3);
  await queue.getByRole('button', { name: /Tirar Teste Lá de Bia da fila/ }).click();
  await expect(rows).toHaveCount(2);
  await queue.getByRole('button', { name: 'Esvaziar fila' }).click();
  await queue.getByRole('button', { name: 'Esvaziar mesmo?' }).click();
  await expect(queue).toHaveCount(0);
});

test('duelo no mesmo mic: revezam, os dois pontuam, remover nota no ranking', async ({ page }) => {
  await seedSession(page);
  await newRound(page, ['Ana Duelo', 'Bia Duelo'], 'Duelo');
  const search = await findTestSong(page);
  await search.press('Control+Enter');
  await page.getByRole('button', { name: 'Começar' }).click({ timeout: 30_000 });
  await expect(page.getByText(/^Vez de (Ana|Bia) Duelo$/)).toBeVisible({ timeout: 15_000 });
  await page.waitForURL('**/resultado', { timeout: 60_000 });
  await expect(page.getByText(/(venceu o duelo|Empate no duelo)/)).toBeVisible();
  for (const who of ['Ana Duelo', 'Bia Duelo']) {
    await expect(page.getByRole('listitem').filter({ hasText: who })).toBeVisible();
  }
  await expect(page.getByText('Notas de cada um salvas no ranking da noite')).toBeVisible();

  await page.getByRole('button', { name: 'Ver ranking' }).click();
  await expect(page.getByRole('heading', { name: /Nota da noite/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Prêmios da noite' })).toBeVisible();
  const perf = page.getByRole('region', { name: 'Todas as apresentações' });
  await perf.getByRole('button', { name: /Remover nota \d+ de Bia Duelo/ }).click();
  await perf.getByRole('button', { name: 'Remover?' }).click();
  await expect(perf.getByText('Bia Duelo')).toHaveCount(0);
  await expect(perf.getByText('Ana Duelo')).toBeVisible();
});

test('música sem trilha sem voz fica bloqueada, com erro e tentar de novo', async ({ page }) => {
  await seedSession(page);
  await page.goto('/cantar/e2e-sem-trilha');
  await expect(page.getByText(/Não deu para tirar a voz/)).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Começar' })).toHaveCount(0);
});

test('quem começou a cantar sai da fila, mesmo saindo no meio; pedido repetido some junto', async ({
  page,
}) => {
  await seedSession(page);
  await newRound(page, ['Cris']);
  const search = await findTestSong(page);
  await search.press('Enter');
  await expect(page.getByText('Na fila: Cris, Teste Lá.')).toBeVisible();
  await search.press('Enter');
  const queue = page.getByRole('region', { name: /Fila/ });
  await expect(queue.getByRole('listitem')).toHaveCount(2);
  const start = page.getByRole('button', { name: 'Começar' });

  // Voltar antes de começar: a vez continua guardada.
  await queue.getByRole('button', { name: 'Cantar' }).click({ timeout: 30_000 });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await page.keyboard.press('Escape');
  await expect(queue.getByRole('listitem')).toHaveCount(2);

  // Começou a tocar e saiu no meio: a vez foi usada, e o pedido repetido some junto.
  await queue.getByRole('button', { name: 'Cantar' }).click({ timeout: 30_000 });
  await expect(start).toBeEnabled({ timeout: 30_000 });
  await start.click();
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 20_000 });
  // Esc no meio pede confirmação; sair sem nota volta ao Início.
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Sair sem nota' }).click();
  await expect(page.getByRole('heading', { name: 'Quem pega o mic?' })).toBeVisible();
  await expect(page.getByRole('region', { name: /Fila/ })).toHaveCount(0);
});
