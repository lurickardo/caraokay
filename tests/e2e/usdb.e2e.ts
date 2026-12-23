import { expect, test } from '@playwright/test';

// 1ª vez: sem conta do USDB o app não abre. A tela explica, senha errada avisa, certa libera.
test('portão do USDB: tutorial, senha errada avisa, certa abre o app', async ({ page }) => {
  // Servidor do e2e já tem login; aqui ele finge que não, até o POST de verdade dar certo.
  await page.route('**/api/usdb/login', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ json: { configured: false, user: null } })
      : route.continue(),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Falta um passo antes da festa' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Abra o cadastro do USDB' })).toHaveAttribute(
    'href',
    /usdb\.animux\.de\/index\.php\?link=register/,
  );

  await page.getByLabel('Usuário do USDB').fill('e2e');
  await page.getByLabel('Senha').fill('errada');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toContainText('O USDB não aceitou esse usuário e senha');

  await page.unroute('**/api/usdb/login');
  await page.getByLabel('Senha').fill('certa');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('heading', { name: 'Falta um passo antes da festa' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Ajustes' })).toBeVisible();
});
