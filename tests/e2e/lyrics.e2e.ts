import { expect, type Route, test } from '@playwright/test';
import { newRound, seedSession } from './flow';

// Gerador do YouTube com letra que não confere: painel "Conferir a letra" com as três saídas, e
// o pedido seguinte leva a escolha (letra colada / reconhecimento de voz). Gerador simulado.

const ID = 'AAAAAAAAAAA';
const ndjson = (route: Route, events: object[]) =>
  route.fulfill({
    contentType: 'application/x-ndjson',
    body: `${events.map((e) => JSON.stringify(e)).join('\n')}\n`,
  });

test('letra que não bate: painel pergunta, colar e reconhecimento de voz seguem no pedido', async ({
  page,
}) => {
  await seedSession(page);
  const bodies: unknown[] = [];
  await page.route(`**/api/youtube/${ID}`, (r) =>
    r.fulfill({ json: { videoId: ID, title: 'Evidências', author: 'Chitãozinho - Topic' } }),
  );
  await page.route(`**/api/generate/${ID}`, (r) => {
    const body = r.request().postData();
    bodies.push(body ? JSON.parse(body) : {});
    const pasted = bodies.length === 2;
    return ndjson(r, [
      { stage: 'download', p: 1 },
      { stage: 'lyrics' },
      bodies.length === 3
        ? { stage: 'done' }
        : {
            stage: 'done',
            review: {
              found: true,
              source: pasted ? 'colada' : 'lrclib',
              ratio: pasted ? 0.31 : 0.23,
              heard: 'quando eu digo que deixei de te amar',
            },
          },
    ]);
  });

  const search = await newRound(page, ['Robô']);
  await search.fill(`https://youtu.be/${ID}`);
  await page.getByRole('button', { name: 'Pôr na fila: Evidências' }).click();

  const panel = page.getByRole('region', { name: 'Conferir a letra de Evidências' });
  await expect(panel.getByRole('alert')).toContainText('A letra do LRCLIB não bate');
  await expect(panel.getByRole('alert')).toContainText('23% igual');
  await expect(panel).toContainText('Ouvido no vídeo: “quando eu digo');
  // Letra do catálogo: sem "Usar mesmo assim" (só para letra colada).
  await expect(panel.getByRole('button', { name: 'Usar mesmo assim' })).toHaveCount(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await panel.screenshot({ path: 'test-results/lyrics-panel-1440.png' });

  await panel.getByRole('button', { name: 'Colar a letra' }).click();
  const field = panel.getByLabel(/Letra da música/);
  await expect(field).toBeFocused();
  await expect(panel.getByRole('button', { name: 'Gerar com esta letra' })).toBeDisabled();
  await field.fill('Quando eu digo que deixei de te amar\nÉ porque eu te amo');
  await page.setViewportSize({ width: 390, height: 844 });
  await panel.screenshot({ path: 'test-results/lyrics-panel-390.png' });
  await panel.getByRole('button', { name: 'Gerar com esta letra' }).click();

  // Colada também não bate: agora aparece "Usar mesmo assim".
  await expect(panel.getByRole('alert')).toContainText('A letra colada não bate');
  await expect(panel.getByRole('button', { name: 'Usar mesmo assim' })).toBeVisible();
  await panel.getByRole('button', { name: 'Usar reconhecimento de voz' }).click();
  await expect(panel).toHaveCount(0);
  expect(bodies).toEqual([
    {},
    { lyrics: 'Quando eu digo que deixei de te amar\nÉ porque eu te amo', mode: 'auto' },
    // A escolha mantém o pedido anterior (letra colada), o servidor ignora a letra no modo voz.
    { lyrics: 'Quando eu digo que deixei de te amar\nÉ porque eu te amo', mode: 'whisper' },
  ]);
});
