import { test, expect, type Page } from '@playwright/test';
async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(username + '@e2e.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill('SyntheticE2E123');
  await page.getByRole('button', { name: 'Ingresar a JAFORA' }).click();
  await expect(page).toHaveURL(/dashboard/);
}
test('protects unauthenticated routes', async ({ page }) => {
  await page.goto('/commercial');
  await expect(page).toHaveURL(/login/);
});
test('seller completes a persisted sale without organization permissions', async ({ page }) => {
  await login(page, 'seller');
  await page.goto('/commercial');
  const sale = page.getByRole('heading', { name: 'Nueva venta', exact: true }).locator('..');
  await sale.getByRole('combobox', { name: 'Sucursal', exact: true }).selectOption({ label: 'Sucursal de prueba' });
  await sale
    .getByRole('combobox', { name: 'Producto', exact: true })
    .selectOption({ label: 'Calzado sintetico E2E · E2E-SHOE' });
  await sale.getByLabel('Cantidad', { exact: true }).fill('1');
  await sale.getByRole('button', { name: 'Registrar venta', exact: true }).click();
  await expect(page.getByText('Venta registrada correctamente.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ventas recientes' })).toBeVisible();
  await expect(page.getByText('$ 100.00', { exact: false }).first()).toBeVisible();
  await page.goto('/organizations');
  await expect(page.getByRole('heading', { name: 'Empresas y sucursales' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Crear empresa', exact: true })).toHaveCount(0);
});
test('platform provisions a user with an explicit company and role', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/users');
  const form = page.getByRole('heading', { name: 'Nuevo usuario', exact: true }).locator('..');
  await form
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await form.getByLabel('Usuario', { exact: true }).fill('new-' + testInfo.project.name);
  await form
    .getByLabel('Correo', { exact: true })
    .fill('new-' + testInfo.project.name + '@e2e.invalid');
  await form.getByLabel('Contraseña', { exact: true }).fill('SyntheticE2E123');
  await form.getByLabel('Vendedor E2E', { exact: true }).check();
  await form.getByRole('button', { name: 'Guardar usuario' }).click();
  await expect(page.getByText('Usuario creado en su empresa.')).toBeVisible();
  await page.reload();
  await expect(
    page.getByText('new-' + testInfo.project.name + '@e2e.invalid', { exact: true }),
  ).toBeVisible();
});

test('coordinates refresh across browser tabs and revokes access after logout', async ({ page }) => {
  await login(page, 'seller');
  const second = await page.context().newPage();
  await page.evaluate(() => sessionStorage.removeItem('jafora.access'));
  await Promise.all([page.goto('/commercial'), second.goto('/commercial')]);
  await expect(page.getByRole('heading', { name: 'Nueva venta', exact: true })).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Nueva venta', exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1280) < 800) await page.getByRole('button', { name: 'Abrir navegación' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await second.reload();
  await expect(second).toHaveURL(/login/);
  await second.close();
});
