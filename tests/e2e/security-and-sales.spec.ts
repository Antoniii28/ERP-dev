import { deflateSync } from 'node:zlib';
import { test, expect, type Page } from '@playwright/test';
// PNG sintético válido (RGB) para pruebas de fotografías.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const pngChunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  let c = 0xffffffff;
  for (const b of body) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
};
const syntheticPng = (w = 160, h = 120) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([40 + x, 90, 160 - y], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', ihdr), pngChunk('IDAT', deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))]);
};
async function login(page: Page, username: string) {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(username + '@e2e.invalid');
  await page.getByLabel('Contraseña', { exact: true }).fill('SyntheticE2E123');
  await page.getByRole('button', { name: 'Ingresar a JAFORA' }).click();
  await expect(page).toHaveURL(/dashboard/);
}
const noHorizontalOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);

test('protects unauthenticated routes', async ({ page }) => {
  await page.goto('/commercial');
  await expect(page).toHaveURL(/login/);
});
test('seller completes a persisted sale without organization permissions', async ({ page }) => {
  await login(page, 'seller');
  // Ruta de compatibilidad: el registro comercial anterior sigue operativo.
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
  // La venta persistida también aparece en el nuevo historial de ventas.
  await page.goto('/sales');
  await expect(page.getByRole('region', { name: 'Historial de ventas' })).toContainText('$100.00');
  await page.goto('/organizations');
  await expect(page.getByRole('heading', { name: /^Empresas? y sucursales$/ })).toBeVisible();
  // Solo consulta: sin acciones de alta ni edición.
  for (const action of ['Nueva empresa', 'Nueva sucursal'])
    await expect(page.getByRole('button', { name: action, exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Editar (empresa|sucursal) / })).toHaveCount(0);
  for (const route of ['/purchases', '/finance', '/suppliers', '/users', '/roles']) {
    await page.goto(route);
    await expect(
      page.getByText('No tienes permisos para este módulo.', { exact: true }),
    ).toBeVisible();
  }
  // El vendedor no ve módulos administrativos en el menú.
  const menu = page.getByRole('button', { name: 'Abrir navegación', exact: true });
  if (await menu.isVisible()) await menu.click();
  const nav = page.getByRole('complementary', { name: 'Navegación principal' });
  await expect(nav.getByRole('link', { name: 'Vender', exact: true })).toBeVisible();
  for (const hidden of ['Compras', 'Finanzas', 'Usuarios', 'Roles y permisos'])
    await expect(nav.getByRole('link', { name: hidden, exact: true })).toHaveCount(0);
});
test('platform provisions a user with an explicit company and role', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/users');
  await page.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  const form = page.getByRole('form', { name: 'Usuario' });
  await form
    .getByRole('combobox', { name: 'Empresa', exact: true })
    .selectOption({ label: 'Zapateria sintetica E2E' });
  await form.getByLabel('Usuario', { exact: true }).fill('new-' + testInfo.project.name);
  await form
    .getByLabel('Correo', { exact: true })
    .fill('new-' + testInfo.project.name + '@e2e.invalid');
  await form.getByLabel('Contraseña', { exact: true }).fill('SyntheticE2E123');
  // Confirmación distinta: no se envía y se explica.
  await form.getByLabel('Confirmar contraseña', { exact: true }).fill('OtraClave999');
  await form.getByLabel('Vendedor E2E', { exact: true }).check();
  await form.getByRole('button', { name: 'Crear usuario' }).click();
  await expect(form.getByText('Las contraseñas no coinciden').first()).toBeVisible();
  await form.getByLabel('Confirmar contraseña', { exact: true }).fill('SyntheticE2E123');
  // Mostrar / ocultar contraseña.
  await form.getByRole('button', { name: 'Mostrar contraseña', exact: true }).click();
  await expect(form.getByLabel('Contraseña', { exact: true })).toHaveAttribute('type', 'text');
  await form.getByRole('button', { name: 'Ocultar contraseña', exact: true }).click();
  await expect(form.getByLabel('Contraseña', { exact: true })).toHaveAttribute('type', 'password');
  await form.getByRole('button', { name: 'Crear usuario' }).click();
  await expect(page.getByText('Usuario creado', { exact: true })).toBeVisible();
  await page.reload();
  const row = page.getByRole('row').filter({ hasText: '@new-' + testInfo.project.name });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Vendedor E2E');
  await expect(row).toContainText('Activo');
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
  await page.getByRole('button', { name: /^Cuenta de / }).click();
  await page.getByRole('menuitem', { name: 'Cerrar sesión', exact: true }).click();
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
  await page.getByRole('button', { name: 'Nuevo modelo', exact: true }).click();
  const model = page.getByRole('form', { name: 'Modelo de calzado' });
  const suffix = testInfo.project.name;
  const name = 'Modelo E2E ' + suffix;
  await model.getByLabel('Código de modelo', { exact: true }).fill('STYLE-' + suffix);
  await model.getByLabel('Nombre comercial', { exact: true }).fill(name);
  await model.getByLabel('Marca', { exact: true }).fill('Marca E2E');
  await model.getByLabel('Modelo', { exact: true }).fill('Classic');
  await model.getByLabel('Categoría', { exact: true }).fill('Casual');
  await model.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  await expect(page.getByText('Modelo guardado.', { exact: true })).toBeVisible();
  // Tras crear el modelo se propone la curva de tallas; se elige el alta individual.
  await page.getByRole('button', { name: 'Agregar una sola variante', exact: true }).click();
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
  await page.getByLabel('Buscar modelo, marca, SKU o código').fill(name);
  await page.getByRole('region', { name: 'Modelos de calzado' }).getByRole('row').filter({ hasText: name }).click();
  const row = page.getByRole('row').filter({ hasText: sku });
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('24.5');
  await expect(row).toContainText('999.90');
  expect(await noHorizontalOverflow(page)).toBe(true);
  await row.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('catalog-variant.png') });
  await row.getByRole('button', { name: 'Editar variante', exact: true }).click();
  const variantForm = page.getByRole('form', { name: 'Variante de calzado' });
  // En pantallas táctiles se toca la etiqueta completa (objetivo amplio) para desactivar.
  await variantForm.getByText('Variante activa', { exact: true }).click();
  await expect(variantForm.getByLabel('Variante activa', { exact: true })).not.toBeChecked();
  await page
    .getByRole('form', { name: 'Variante de calzado' })
    .getByRole('button', { name: 'Guardar variante', exact: true })
    .click();
  await expect(page.getByText('Variante guardada.', { exact: true })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('Inactiva');
  await page.reload();
  await page.getByLabel('Buscar modelo, marca, SKU o código').fill(name);
  await page.getByRole('region', { name: 'Modelos de calzado' }).getByRole('row').filter({ hasText: name }).click();
  await expect(page.getByRole('row').filter({ hasText: sku })).toContainText('Inactiva');
});

test('records and persists a stock adjustment with its ledger', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/stock');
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
  await page.getByRole('tab', { name: /Movimientos/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Historial de inventario' })
      .getByRole('cell', { name: reason, exact: true }),
  ).toBeVisible();
  await page.reload();
  await page
    .getByRole('combobox', { name: 'Sucursal', exact: true })
    .selectOption({ label: 'Sucursal de prueba' });
  await page.getByRole('tab', { name: /Movimientos/ }).click();
  await expect(
    page
      .getByRole('region', { name: 'Historial de inventario' })
      .getByRole('cell', { name: reason, exact: true }),
  ).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
});

test('checks out a cart and records a persisted purchase cancellation', async ({
  page,
}, testInfo) => {
  await login(page, 'admin');
  await page.goto('/purchases');
  await page.getByRole('button', { name: 'Registrar compra recibida', exact: true }).click();
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Cantidad E2E-SHOE', { exact: true }).fill('2');
  await page.getByLabel('Costo E2E-SHOE', { exact: true }).fill('30');
  await page.getByRole('button', { name: 'Registrar recepción', exact: true }).click();
  await expect(
    page.getByText('Compra recibida con inventario y finanzas.', { exact: false }),
  ).toBeVisible();
  const documentId = (await page.locator('[data-document-id]').getAttribute('data-document-id'))!;
  const history = page.getByRole('region', { name: 'Historial comercial' });
  await expect(history.getByRole('row').filter({ hasText: documentId })).toContainText('$60.00');
  await page.getByRole('button', { name: 'Ver compra ' + documentId, exact: true }).click();
  await page.getByRole('button', { name: 'Cancelar ' + documentId, exact: true }).click();
  await page
    .getByLabel('Motivo', { exact: true })
    .fill('Cancelacion sintetica ' + testInfo.project.name);
  await page.getByRole('button', { name: 'Confirmar cancelación', exact: true }).click();
  await expect(page.getByText('Operación revertida.', { exact: false })).toBeVisible();
  await expect(
    history
      .getByRole('row')
      .filter({ hasText: documentId })
      .getByRole('cell', { name: 'Cancelada', exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    history
      .getByRole('row')
      .filter({ hasText: documentId })
      .getByRole('cell', { name: 'Cancelada', exact: true }),
  ).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
});
test('seller checks out a server-priced cart and views its receipt', async ({ page }) => {
  await login(page, 'seller');
  await page.goto('/pos');
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Descuento total', { exact: true }).fill('10');
  await page.getByRole('button', { name: 'Tarjeta', exact: true }).click();
  await page.getByRole('button', { name: /^Cobrar venta/ }).click();
  await expect(
    page.getByText('Venta registrada con inventario y finanzas.', { exact: true }),
  ).toBeVisible();
  const receipt = page.getByLabel('Comprobante administrativo');
  await expect(receipt).toContainText('$90.00');
  await expect(receipt).toContainText('Tarjeta');
  // El vendedor no tiene permiso de cancelación en el historial.
  await page.goto('/sales');
  await page.getByRole('button', { name: /^Ver venta / }).first().click();
  await expect(page.getByRole('button', { name: /^Cancelar [a-f0-9]{24}$/ })).toHaveCount(0);
});

test('places an order, receives part of it and closes the undelivered remainder', async ({
  page,
}, testInfo) => {
  await login(page, 'admin');
  await page.goto('/purchases?nuevo=orden');
  await page.getByRole('button', { name: 'Agregar E2E-SHOE', exact: true }).click();
  await page.getByLabel('Cantidad E2E-SHOE', { exact: true }).fill('5');
  await page.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await expect(
    page.getByText('Orden creada. No se modificaron existencias ni finanzas.', { exact: false }),
  ).toBeVisible();
  const id = (await page.locator('[data-document-id]').getAttribute('data-document-id'))!;
  await expect(page).toHaveURL(/purchase-orders/);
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
  await expect(
    page.getByText('Pendiente cancelado. Las recepciones anteriores se conservan.', { exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Todas', exact: true }).click();
  await expect(row.getByRole('cell', { name: 'Cancelada', exact: true })).toBeVisible();
  expect(await noHorizontalOverflow(page)).toBe(true);
  await page.screenshot({ path: testInfo.outputPath('purchase-order.png'), fullPage: true });
});

test('filters the executive report and downloads a real PDF', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/reports');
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
  expect(await noHorizontalOverflow(page)).toBe(true);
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

test('creates a customer in the focused directory and edits it from its detail', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/customers');
  const name = 'Cliente directorio ' + testInfo.project.name;
  await page.getByRole('button', { name: 'Nuevo cliente', exact: true }).first().click();
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByLabel('Teléfono', { exact: true }).fill('5550001111');
  await page.getByRole('button', { name: 'Crear cliente', exact: true }).click();
  await expect(page.getByText('Cliente registrado.', { exact: true })).toBeVisible();
  await page.reload();
  const row = page.getByRole('region', { name: 'Directorio de clientes' }).getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('5550001111');
  await row.getByRole('button', { name: 'Abrir ' + name, exact: true }).click();
  await page.getByLabel('Registro activo', { exact: true }).uncheck();
  await page.getByRole('button', { name: 'Guardar cambios', exact: true }).click();
  await page.getByRole('button', { name: 'Inactivos', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Directorio de clientes' }).getByRole('row').filter({ hasText: name })).toContainText('Inactivo');
});

test('focused workspaces separate contacts and finance without removing compatibility routes', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/customers');
  await expect(
    page.getByRole('heading', { name: 'Clientes', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nuevo proveedor', exact: true })).toHaveCount(0);
  await page.goto('/suppliers');
  await expect(
    page.getByRole('heading', { name: 'Proveedores', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Nuevo cliente', exact: true })).toHaveCount(0);
  await page.goto('/finance');
  await expect(
    page.getByRole('heading', { name: 'Finanzas', level: 1, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Registrar movimiento', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Movimiento manual', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Nueva venta', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto('/operations');
  await expect(page.getByRole('heading', { name: 'Nuevo cliente', exact: true })).toBeVisible();
  await page.goto('/pos');
  const menu = page.getByRole('button', { name: 'Abrir navegación', exact: true });
  if (await menu.isVisible()) await menu.click();
  const side = page.getByRole('complementary', { name: 'Navegación principal' });
  await side.getByRole('link', { name: 'Compras', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Compras', level: 1, exact: true })).toBeVisible();
  if (await menu.isVisible()) await menu.click();
  await side.getByRole('link', { name: 'Vender', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Vender', level: 1, exact: true })).toBeVisible();
});
test('previews and downloads the selected inventory PDF with the applied scope', async ({
  page,
}) => {
  await login(page, 'admin');
  await page.goto('/reports');
  await page.getByRole('button', { name: 'Aplicar filtros', exact: true }).click();
  await page.getByRole('radio', { name: /Inventario y alertas/ }).click();
  await expect(page.getByRole('heading', { name: 'Tallas por reponer', exact: true })).toBeVisible();
  if ((page.viewportSize()?.width ?? 1280) <= 760) {
    // En teléfonos el PDF se abre con el visor del sistema (los navegadores móviles no lo muestran en un iframe).
    const popup = page.waitForEvent('popup');
    await page.getByRole('button', { name: 'Vista previa', exact: true }).click();
    const opened = await popup;
    await opened.waitForURL(/^blob:/, { timeout: 10000 }).catch(() => undefined);
    expect(opened).toBeTruthy();
  } else {
    await page.getByRole('button', { name: 'Vista previa', exact: true }).click();
    await expect(page.getByTitle('Vista previa del reporte PDF')).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar vista previa', exact: true }).click();
    await expect(page.getByTitle('Vista previa del reporte PDF')).toHaveCount(0);
  }
  const pending = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  const file = await pending;
  expect(file.suggestedFilename()).toBe('jafora-reporte-inventory.pdf');
  expect(await file.failure()).toBeNull();
});
test('dashboard filters by period and shows actionable attention items', async ({ page }) => {
  await login(page, 'admin');
  await expect(page.getByRole('region', { name: 'Indicadores del periodo' })).toBeVisible();
  await page.getByRole('button', { name: '7 días', exact: true }).click();
  await expect(page.getByRole('button', { name: '7 días', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Necesita atención' })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByRole('combobox', { name: 'Buscar módulo o acción' }).fill('existencias');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/stock|dashboard/);
  expect(await noHorizontalOverflow(page)).toBe(true);
});

test('registers a model with photos from local files, persists them and deletes one safely', async ({ page }, testInfo) => {
  await login(page, 'admin');
  await page.goto('/catalog');
  await page.getByRole('button', { name: 'Nuevo modelo', exact: true }).click();
  const form = page.getByRole('form', { name: 'Modelo de calzado' });
  const name = 'Modelo con foto ' + testInfo.project.name;
  await form.getByLabel('Código de modelo', { exact: true }).fill('FOTO-' + testInfo.project.name);
  await form.getByLabel('Nombre comercial', { exact: true }).fill(name);
  await form.getByLabel('Marca', { exact: true }).fill('Marca E2E');
  await form.getByLabel('Modelo', { exact: true }).fill('Foto');
  await form.getByLabel('Categoría', { exact: true }).fill('Tenis casuales');
  // Selector estándar del navegador: un archivo real y uno falso con extensión de imagen.
  await form.getByLabel('Elegir fotografías del calzado').setInputFiles([
    { name: 'tenis-frente.png', mimeType: 'image/png', buffer: syntheticPng() },
    { name: 'no-es-foto.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('esto no es una imagen'.padEnd(200, '.')) },
  ]);
  await expect(form.getByRole('img', { name: 'Vista previa: tenis-frente.png' })).toBeVisible();
  await expect(form.getByText('«no-es-foto.jpg» no es una imagen válida o está dañada.')).toBeVisible();
  await form.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  await expect(page.getByText('Modelo guardado.', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape'); // cierra la propuesta de curva de tallas
  const photos = page.getByRole('group', { name: 'Fotografías del modelo' });
  await expect(photos.getByRole('img', { name: 'Fotografía 1' })).toBeVisible();
  await expect(photos.getByText('Principal', { exact: true })).toBeVisible();
  // Persistencia: tras recargar, la fotografía se sirve desde el backend.
  await page.reload();
  await page.getByPlaceholder('Buscar modelo, marca, SKU o código…').fill(name);
  await page.getByRole('row').filter({ hasText: name }).click();
  const img = page.getByRole('group', { name: 'Fotografías del modelo' }).getByRole('img', { name: 'Fotografía 1' });
  await expect(img).toBeVisible();
  expect(await img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  // Eliminar solo la fotografía, con confirmación; el modelo permanece.
  await page.getByRole('button', { name: 'Eliminar fotografía 1' }).click();
  await page.getByRole('dialog', { name: '¿Eliminar fotografía?' }).getByRole('button', { name: 'Eliminar fotografía' }).click();
  await expect(page.getByText('Este modelo aún no tiene fotografías.')).toBeVisible();
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
});

test('password recovery screens: generic answer, invalid link and mismatched passwords', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: '¿La olvidaste?' }).click();
  await expect(page).toHaveURL(/forgot-password/);
  await page.getByLabel('Correo electrónico').fill('nadie@e2e.invalid');
  await page.getByRole('button', { name: 'Enviar enlace de recuperación' }).click();
  // Misma respuesta exista o no la cuenta: no revela qué correos están registrados.
  await expect(page.getByText('Si existe una cuenta activa con ese correo, recibirás instrucciones para restablecer tu contraseña')).toBeVisible();

  await page.goto('/reset-password');
  await expect(page.getByText('El enlace no es válido o está incompleto. Solicita uno nuevo.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Actualizar contraseña' })).toBeDisabled();

  await page.goto('/reset-password?token=' + 'x'.repeat(43));
  await page.getByLabel('Nueva contraseña', { exact: true }).fill('ClaveNueva456');
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill('ClaveDistinta789');
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click();
  await expect(page.getByText('Las contraseñas no coinciden').first()).toBeVisible();
  await page.getByLabel('Confirmar contraseña', { exact: true }).fill('ClaveNueva456');
  await page.getByRole('button', { name: 'Actualizar contraseña' }).click();
  await expect(page.getByText('El enlace de recuperación es inválido o ha expirado')).toBeVisible();
});
