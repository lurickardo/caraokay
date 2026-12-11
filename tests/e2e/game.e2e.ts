import { expect, test } from '@playwright/test';
import { findTestSong, newRound, seedSession } from './flow';

test('jogo: combo sobe com marco, resultado revela letra e "Foi teste" tira do ranking', async ({
  page,
}) => {
  await seedSession(page);
  await newRound(page, ['Combo Robô']);
  const search = await findTestSong(page);
  await search.press('Control+Enter');
  await page.getByRole('button', { name: 'Começar' }).click({ timeout: 30_000 });
  // Contagem 3-2-1 antes da música: "Já" some assim que o áudio toca (fração de segundo), então
  // não dá para esperar por ele sem falhar de vez em quando. "Pausar" só existe com a música
  // tocando, depois de mic calibrado + contagem.
  await expect(page.getByRole('button', { name: 'Pausar' })).toBeVisible({ timeout: 25_000 });
  // Senoide afinada: combo cresce e passa do marco de 25.
  await expect(page.getByText('25 seguidas')).toBeVisible({ timeout: 30_000 });

  await page.waitForURL('**/resultado', { timeout: 60_000 });
  await expect(page.getByLabel(/^Letra (SS|S)$/)).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Maior sequência')).toBeVisible();
  await page.getByRole('button', { name: 'Foi teste, não contar' }).click();
  await expect(page.getByText('Não contou no ranking.')).toBeVisible();
  await page.getByRole('button', { name: 'Ver ranking' }).click();
  await expect(page.getByText('Combo Robô')).toHaveCount(0);
});

test('passa o mic: sortear divide igual, tocar troca de time, botão explica o que falta', async ({
  page,
}) => {
  await seedSession(page);
  await page.goto('/rodada?passo=modo');
  await page.getByRole('button', { name: /^Passa o mic/ }).click();
  const cta = page.getByRole('button', { name: /Escolha mais 2 pessoas/ });
  await expect(cta).toBeDisabled();
  const input = page.getByLabel('Nome de quem vai entrar na turma');
  for (const n of ['Ana', 'Bia', 'Caio', 'Duda']) {
    await input.fill(n);
    await input.press('Enter');
  }
  await page.getByRole('button', { name: 'Sortear times' }).click();
  await expect(page.getByText('2 pessoas')).toHaveCount(2);
  await page.getByRole('button', { name: /^Passar Ana para o time/ }).click();
  await expect(page.getByText('3 pessoas')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Escolher a música' })).toBeEnabled();
});

test('turma: quem entra uma vez aparece no Início e na próxima rodada sem digitar', async ({
  page,
}) => {
  await seedSession(page);
  await newRound(page, ['Vó Lurdes']);
  await page.goto('/');
  await expect(page.getByRole('region', { name: /Turma/ }).getByText('Vó Lurdes')).toBeVisible();
  await page.goto('/rodada?passo=quem');
  await expect(page.getByRole('button', { name: 'Vó Lurdes', pressed: true })).toBeVisible();
  // Dificuldade por pessoa: toque troca e fica lembrada.
  await page.getByRole('button', { name: /Dificuldade de Vó Lurdes: Fácil/ }).click();
  await expect(page.getByRole('button', { name: /Dificuldade de Vó Lurdes: Médio/ })).toBeVisible();
});
