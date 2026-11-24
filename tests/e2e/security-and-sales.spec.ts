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
  await sale
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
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
  for (const route of ['/purchases', '/finance', '/suppliers']) {
    await page.goto(route);
    await expect(
      page.getByText('No tienes permisos para este módulo.', { exact: true }),
    ).toBeVisible();
  }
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

test('coordinates refresh across browser tabs and revokes access after logout', async ({
  page,
}) => {
  await login(page, 'seller');
  const second = await page.context().newPage();
  await page.evaluate(() => sessionStorage.removeItem('jafora.access'));
  await Promise.all([page.goto('/commercial'), second.goto('/commercial')]);
  await expect(page.getByRole('heading', { name: 'Nueva venta', exact: true })).toBeVisible();
  await expect(second.getByRole('heading', { name: 'Nueva venta', exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1280) < 800)
    await page.getByRole('button', { name: 'Abrir navegación' }).click();
  await page.getByRole('button', { name: 'Cerrar sesión', exact: true }).click();
  await expect(page).toHaveURL(/login/);
  await second.reload();
  await expect(second).toHaveURL(/login/);
  await second.close();
});

test('persists a footwear model and variant, then deactivates the variant', async ({
  page,
}, testInfo) => {
  await login(page, 'admin');
  await page.goto('/catalog');
  await page.getByText('Agregar o editar modelos y variantes', { exact: true }).click();
  const model = page.getByRole('form', { name: 'Modelo de calzado' });
  const suffix = testInfo.project.name;
  await model.getByLabel('Código de modelo', { exact: true }).fill('STYLE-' + suffix);
  await model.getByLabel('Nombre comercial', { exact: true }).fill('Modelo E2E ' + suffix);
  await model.getByLabel('Marca', { exact: true }).fill('Marca E2E');
  await model.getByLabel('Modelo', { exact: true }).fill('Classic');
  await model.getByLabel('Categoría', { exact: true }).fill('Casual');
  await model.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  await expect(page.getByText('Modelo guardado.', { exact: true })).toBeVisible();
  const variant = page.getByRole('form', { name: 'Variante de calzado' });
  const sku = 'SKU-24-' + suffix.toUpperCase();
  await variant.getByLabel('SKU de variante', { exact: true }).fill(sku);
  await variant.getByLabel('Código de barras', { exact: true }).fill('E2E-' + suffix);
  await variant.getByLabel('Talla', { exact: true }).fill('24.5');
  await variant.getByLabel('Color', { exact: true }).fill('Negro');
  await variant.getByLabel('Precio MXN', { exact: true }).fill('999.90');
  await variant.getByLabel('Costo MXN', { exact: true }).fill('500');
  await variant.getByRole('button', { name: 'Guardar variante', exact: true }).click();
  await expect(page.getByText('Variante guardada.', { exact: true })).toBeVisible();
  await page.reload();
  const row = page.getByRole('row').filter({ hasText: sku });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('24.5');
  await expect(row).toContainText('999.90');
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
  ).toBe(true);
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('catalog-variant.png') });
  await row.getByRole('button', { name: 'Editar variante', exact: true }).click();
  await page
    .getByRole('form', { name: 'Variante de calzado' })
    .getByLabel('Variante activa', { exact: true })
    .uncheck();
  await page
    .getByRole('form', { name: 'Variante de calzado' })
    .getByRole('button', { name: 'Guardar variante', exact: true })
    .click();
  await expect(page.getByText('Variante guardada.', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Estado', exact: true }).selectOption('false');
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('Inactivo');
});

test('records and persists a stock adjustment with its ledger', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/stock');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page.getByRole('button', { name: 'Mover E2E-SHOE', exact: true }).click();
  await page.getByLabel('Cantidad (+ entrada / - salida)', { exact: true }).fill('2');
  const reason = 'Conteo sintetico ' + testInfo.project.name;
  await page.getByLabel('Motivo', { exact: true }).fill(reason);
  await page.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
  await expect(
    page.getByText('Movimiento registrado y existencias actualizadas', { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Historial de inventario' })
      .getByRole('cell', { name: reason, exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await expect(
    page
      .getByRole('region', { name: 'Historial de inventario' })
      .getByRole('cell', { name: reason, exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('checks out a cart and records a persisted purchase cancellation', async ({
  page,
}, testInfo) => {
  await login(page, 'admin');
  await page.goto('/pos');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page
    .getByRole('combobox', { name: 'Tipo de operación', exact: true })
    .selectOption('purchase');
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Cantidad E2E-SHOE', { exact: true }).fill('2');
  await page.getByLabel('Costo E2E-SHOE', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Registrar recepción', exact: true }).click();
  await expect(
    page.getByText('Compra recibida con inventario y finanzas.', { exact: true }),
  ).toBeVisible();
  const receipt = page
    .getByRole('heading', { name: 'Comprobante administrativo', exact: true })
    .locator('..');
  await expect(receipt.getByText('Total: $ 60.00', { exact: true })).toBeVisible();
  const documentId = (await receipt.locator('p').first().innerText()).split(' · ')[1]!;
  await page.getByRole('button', { name: 'Cancelar ' + documentId, exact: true }).click();
  await page
    .getByLabel('Motivo', { exact: true })
    .fill('Cancelacion sintetica ' + testInfo.project.name);
  await page.getByRole('button', { name: 'Confirmar cancelación', exact: true }).click();
  await expect(page.getByText('Operación revertida.', { exact: false })).toBeVisible();
  const history = page.getByRole('region', { name: 'Historial comercial' });
  await expect(
    history
      .getByRole('row')
      .filter({ hasText: documentId })
      .getByRole('cell', { name: 'Cancelada', exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Tipo de operación', exact: true })
    .selectOption('purchase');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await expect(
    history
      .getByRole('row')
      .filter({ hasText: documentId })
      .getByRole('cell', { name: 'Cancelada', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
test('seller checks out a server-priced cart and views its receipt', async ({ page }) => {
  await login(page, 'seller');
  await page.goto('/pos');
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Descuento total', { exact: true }).fill('10');
  await page.getByRole('combobox', { name: 'Método de pago', exact: true }).selectOption('card');
  await page.getByRole('button', { name: 'Cobrar venta', exact: true }).click();
  await expect(
    page.getByText('Venta registrada con inventario y finanzas.', { exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('heading', { name: 'Comprobante administrativo', exact: true })
      .locator('..')
      .getByText('Total: $ 90.00', { exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: /^Cancelar [a-f0-9]{24}$/ })).toHaveCount(0);
});

test('places an order, receives part of it and closes the undelivered remainder', async ({
  page,
}, testInfo) => {
  await login(page, 'admin');
  await page.goto('/pos');
  await page
    .getByRole('combobox', { name: 'Tipo de operación', exact: true })
    .selectOption('purchase');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page
    .getByRole('combobox', { name: 'Modalidad de compra', exact: true })
    .selectOption('order');
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Cantidad E2E-SHOE', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await expect(
    page.getByText('Orden creada. No se modificaron existencias ni finanzas.', { exact: true }),
  ).toBeVisible();
  const receipt = page
    .getByRole('heading', { name: 'Comprobante administrativo', exact: true })
    .locator('..');
  const id = (await receipt.locator('p').first().innerText()).split(' · ')[1]!;
  await page.goto('/purchase-orders');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page.getByRole('button', { name: 'Recibir ' + id, exact: true }).click();
  await page.getByLabel('Recibir E2E-SHOE', { exact: true }).fill('2');
  await page
    .getByLabel('Motivo o referencia de entrega', { exact: true })
    .fill('Entrega sintetica ' + testInfo.project.name);
  await page.getByRole('button', { name: 'Confirmar recepción', exact: true }).click();
  await expect(
    page.getByText('Recepción registrada en inventario, compras y finanzas.', { exact: true }),
  ).toBeVisible();
  const row = page
    .getByRole('region', { name: 'Órdenes registradas' })
    .getByRole('row')
    .filter({ hasText: id });
  await expect(row.getByRole('cell', { name: 'Parcial', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar ' + id, exact: true }).click();
  await page
    .getByLabel('Motivo o referencia de entrega', { exact: true })
    .fill('Cerrar pendiente sintetico');
  await page.getByRole('button', { name: 'Confirmar cierre del pendiente', exact: true }).click();
  await expect(row.getByRole('cell', { name: 'Cancelada', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
  await page.screenshot({ path: testInfo.outputPath('purchase-order.png'), fullPage: true });
});

test('filters the executive report and downloads a real PDF', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/reports');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Desempeño por sucursal', exact: true }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('region', { name: 'Desempeño por sucursal', exact: true })
      .getByRole('cell', { name: 'Sucursal de prueba', exact: true }),
  ).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('jafora-reporte-ejecutivo.pdf');
  await file.saveAs(testInfo.outputPath('executive-report.pdf'));
  expect(await file.failure()).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});

test('creates a customer and persists its deactivation', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/operations');
  const name = 'Cliente sintetico ' + testInfo.project.name;
  const form = page.getByRole('heading', { name: 'Nuevo cliente', exact: true }).locator('..');
  await form.getByPlaceholder('Nombre', { exact: true }).fill(name);
  await form.getByRole('button', { name: 'Crear cliente', exact: true }).click();
  const list = page.getByRole('heading', { name: 'Clientes', exact: true }).locator('..');
  const row = list.locator('article').filter({ hasText: name });
  await row.getByRole('button', { name: 'Editar', exact: true }).click();
  await expect(list.getByLabel('Editar contacto name', { exact: true })).toHaveValue(name);
  await list.getByLabel('Registro activo', { exact: true }).uncheck();
  await list.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(list.getByText(name + ' (Inactivo)', { exact: true })).toBeVisible();
  await page.reload();
  await expect(list.getByText(name + ' (Inactivo)', { exact: true })).toBeVisible();
});

test('focused workspaces separate contacts and finance without removing compatibility routes', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/customers');
  await expect(
    page.getByRole('heading', { name: 'Clientes', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nuevo proveedor', exact: true })).toHaveCount(0);
  await page.goto('/suppliers');
  await expect(
    page.getByRole('heading', { name: 'Proveedores', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nuevo cliente', exact: true })).toHaveCount(0);
  await page.goto('/finance');
  await expect(
    page.getByRole('heading', { name: 'Finanzas', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Movimiento manual', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nueva venta', exact: true })).toHaveCount(0);
  await page.goto('/operations');
  await expect(page.getByRole('heading', { name: 'Nuevo cliente', exact: true })).toBeVisible();
  await page.goto('/pos');
  const menu = page.getByRole('button', { name: 'Abrir navegación', exact: true });
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Compras', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Tipo de operación', exact: true })).toHaveValue(
    'purchase',
  );
  if (await menu.isVisible()) await menu.click();
  await page.getByRole('link', { name: 'Punto de venta', exact: true }).click();
  await expect(page.getByRole('combobox', { name: 'Tipo de operación', exact: true })).toHaveValue(
    'sale',
  );
});
test('previews and downloads the selected inventory PDF with the applied scope', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/reports');
  await page
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await page
    .getByRole('combobox', { name: 'Contenido del PDF', exact: true })
    .selectOption('inventory');
  await page.getByRole('button', { name: 'Vista previa', exact: true }).click();
  await expect(page.getByTitle('Vista previa del reporte PDF')).toBeVisible();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('jafora-reporte-inventory.pdf');
  expect(await file.failure()).toBeNull();
  await page.getByRole('button', { name: 'Cerrar vista previa', exact: true }).click();
  await expect(page.getByTitle('Vista previa del reporte PDF')).toHaveCount(0);
});
