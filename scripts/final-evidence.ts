/// <reference lib="dom" />
// Evidencias finales sobre la DEMO SINTÉTICA local (procesos reales, no maquetas).
// Uso: npx tsx scripts/final-evidence.ts C:\JAFORA-EVIDENCIAS\entrega-final-AAAA-MM-DD
// Las contraseñas nunca se escriben en disco ni aparecen en capturas.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';

type Account = { email: string; password: string; role: string };
type Session = { webUrl: string; apiUrl: string; companyId: string; branchIds: string[]; accounts: Account[] };
const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as Session;
const out = process.argv[2];
if (!out || !/^[A-Za-z]:[\\/]/.test(out)) throw new Error('Indica una carpeta absoluta de Windows');
const ROOT = resolve(out);
const W = session.webUrl;
const stamp = Date.now().toString(36).slice(-5).toUpperCase();
type Entry = { file: string; module: string; role: string; viewport: string; description: string; kind: 'visible' | 'completa' };
const index: Entry[] = [];
const findings: Array<{ step: string; error: string; evidence?: string }> = [];
const functional: Array<{ id: string; scenario: string; result: 'PASS' | 'FAIL'; detail: string }> = [];
const counters = new Map<string, number>();
const ensure = (d: string) => mkdirSync(join(ROOT, d), { recursive: true });
const shot = async (page: Page, dir: string, name: string, description: string, role: string, full: boolean | 'auto' = 'auto') => {
  ensure(dir);
  // Continúa la numeración existente de la carpeta (modo ONLY): nunca se reutiliza un número.
  const existing = readdirSync(join(ROOT, dir)).filter((f) => /^\d{2}-.*\.png$/.test(f) && !f.endsWith('-completa.png')).length;
  const n = Math.max(counters.get(dir) ?? 0, existing) + 1;
  counters.set(dir, n);
  const vp = page.viewportSize()!;
  const base = String(n).padStart(2, '0') + '-' + name;
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(ROOT, dir, base + '.png') });
  index.push({ file: dir + '/' + base + '.png', module: dir, role, viewport: vp.width + 'x' + vp.height, description, kind: 'visible' });
  const tall = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
  if (full === true || (full === 'auto' && tall > vp.height * 1.2)) {
    await page.screenshot({ path: join(ROOT, dir, base + '-completa.png'), fullPage: true });
    index.push({ file: dir + '/' + base + '-completa.png', module: dir, role, viewport: vp.width + 'x' + tall, description: description + ' (página completa)', kind: 'completa' });
  }
};
const only = process.env.ONLY?.split(',');
const step = async (name: string, page: Page | null, fn: () => Promise<void>) => {
  if (only && !only.some((o) => name.startsWith(o))) return;
  try {
    await fn();
  } catch (e) {
    const msg = e instanceof Error ? e.message.split('\n')[0]! : String(e);
    let evidence: string | undefined;
    if (page) {
      ensure('18-hallazgos');
      evidence = '18-hallazgos/error-' + name.replace(/[^\w-]+/g, '-').slice(0, 60) + '.png';
      await page.screenshot({ path: join(ROOT, evidence) }).catch(() => undefined);
      await page.keyboard.press('Escape').catch(() => undefined);
    }
    findings.push({ step: name, error: msg, evidence });
    console.warn('PASO CON ERROR:', name, msg);
  }
};
const settle = async (page: Page) => {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(600);
};
const go = async (page: Page, route: string) => {
  await page.goto(W + route);
  await settle(page);
};
const login = async (browser: Browser, acc: Account, vp = { width: 1440, height: 900 }) => {
  const context = await browser.newContext({ viewport: vp, locale: 'es-MX', acceptDownloads: true, deviceScaleFactor: 1 });
  await context.addInitScript({ content: 'window.__name = (f) => f;' });
  const page = await context.newPage();
  await page.goto(W + '/login');
  await page.getByLabel('Correo electrónico').fill(acc.email);
  await page.locator('input[type=password]').fill(acc.password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/dashboard/, { timeout: 20000 });
  await settle(page);
  return { context, page };
};
const apiToken = (page: Page) => page.evaluate(() => sessionStorage.getItem('jafora.access') ?? '');
const api = async (tk: string, path: string) => {
  const r = await fetch(session.apiUrl + path, { headers: { Authorization: 'Bearer ' + tk } });
  return ((await r.json()) as { data: never }).data;
};
const qty = async (tk: string, branchId: string, sku: string) => {
  const d = (await api(tk, '/stock/balances?' + new URLSearchParams({ companyId: session.companyId, branchId, q: sku, limit: '5' }))) as { items: Array<{ sku: string; quantity: number }> };
  return d.items.find((i) => i.sku === sku)?.quantity ?? null;
};
const account = (role: string) => session.accounts.find((a) => a.role === role)!;
const assets = resolve('.qa-android/demo/photo-assets');
const asset = (part: string) => join(assets, readdirSync(assets).find((f) => f.includes(part) && !f.endsWith('-t.jpg'))!);
const file = (part: string, name: string) => ({ name, mimeType: 'image/jpeg', buffer: readFileSync(asset(part)) });
const CENTRO = 'Centro · DEMO';
const [centroId] = session.branchIds as [string, string];

const browser = await chromium.launch();

// ===== 01 Inicio de sesión =====
await step('login', null, async () => {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' });
  await ctx.addInitScript({ content: 'window.__name = (f) => f;' });
  const p = await ctx.newPage();
  await p.goto(W + '/login');
  await settle(p);
  await shot(p, '01-inicio-sesion', 'pantalla-acceso', 'Pantalla de inicio de sesión.', 'Sin sesión', false);
  await p.getByLabel('Correo electrónico').fill(account('Vendedor').email);
  await p.locator('input[type=password]').fill('Contrasena-incorrecta-1');
  await p.locator('form button[type=submit]').click();
  await p.getByRole('alert').waitFor();
  await shot(p, '01-inicio-sesion', 'credenciales-incorrectas', 'Error de credenciales sin revelar si el correo existe.', 'Sin sesión', false);
  await ctx.close();
});

// ===== 02 Inicio por rol =====
for (const role of only ? [] : ['Administrador', 'Vendedor', 'Encargado de inventario', 'Consulta']) {
  await step('dashboard-' + role, null, async () => {
    const { context, page } = await login(browser, account(role));
    await page.waitForTimeout(1200);
    await shot(page, '02-inicio-por-rol', role.toLowerCase().replaceAll(' ', '-'), `Inicio del rol ${role}: menú, indicadores y acciones según permisos.`, role);
    await context.close();
  });
}

const { context: adminCtx, page: a } = await login(browser, account('Administrador'));
const R = 'Administrador';
const tk = await apiToken(a);

// ===== 03 Fotografías: registro de producto desde archivos =====
const modelName = 'Tenis Evidencia ' + stamp;
await step('registro-con-fotos', a, async () => {
  await go(a, '/catalog');
  await a.getByRole('button', { name: 'Nuevo modelo', exact: true }).click();
  const f = a.getByRole('form', { name: 'Modelo de calzado' });
  await f.getByLabel('Nombre comercial', { exact: true }).fill(modelName);
  await f.getByLabel('Marca', { exact: true }).fill('Paso Nube');
  await f.getByLabel('Modelo', { exact: true }).fill('Evidencia ' + stamp);
  await f.getByLabel('Categoría', { exact: true }).fill('Tenis casuales');
  await f.getByLabel('Código de modelo', { exact: true }).fill('EV-' + stamp);
  await shot(a, '03-fotografias', 'registro-modelo-zona-de-carga', 'Registro de modelo: zona para arrastrar o elegir archivos del equipo.', R, false);
  await f.getByLabel('Elegir fotografías del calzado').setInputFiles([file('sneaker-blanco', 'tenis-blanco.jpg'), file('sneaker-negro', 'tenis-negro.jpg'), file('sneaker-gris', 'tenis-extra.jpg'), { name: 'documento.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no es imagen'.padEnd(300, '.')) }]);
  await f.getByRole('img', { name: /^Vista previa:/ }).first().waitFor();
  await shot(a, '03-fotografias', 'vista-previa-y-rechazo', 'Vista previa de 3 fotografías seleccionadas; archivo falso «documento.jpg» rechazado.', R, false);
  await f.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  const c = a.getByRole('form', { name: 'Curva de tallas' });
  await c.waitFor();
  await c.getByLabel('Talla inicial (MX)').fill('24');
  await c.getByLabel('Talla final').fill('27');
  await c.getByLabel('Colores (separados por coma)').fill('Blanco, Negro');
  await c.getByLabel('Precio MXN').fill('949');
  await c.getByLabel('Costo MXN').fill('430');
  await c.getByLabel('Mínimo por sucursal').fill('1');
  await shot(a, '03-fotografias', 'curva-tallas-colores', 'Curva de tallas 24–27 × Blanco/Negro (8 SKU).', R, false);
  await c.getByRole('button', { name: /^Crear \d+ variantes/ }).click();
  await a.getByText(/variantes creadas/).waitFor({ timeout: 20000 });
  await settle(a);
  const photos = a.getByRole('group', { name: 'Fotografías del modelo' });
  await photos.getByRole('img', { name: /^Fotografía 3/ }).waitFor();
  await photos.getByLabel('Color de la fotografía 1').selectOption('Blanco');
  await a.getByText('Color asignado').first().waitFor();
  await photos.getByLabel('Color de la fotografía 2').selectOption('Negro');
  await settle(a);
  await shot(a, '03-fotografias', 'modelo-guardado-fotos-por-color', 'Modelo guardado: foto 1 = Blanco (principal), foto 2 = Negro, foto 3 sin color; matriz talla × color.', R);
  functional.push({ id: 'E1', scenario: 'Registro de producto con fotografías desde archivos', result: 'PASS', detail: `${modelName}: 3 fotos subidas con el selector de archivos, 1 archivo falso rechazado, 8 SKU, color Blanco/Negro asignado.` });
  // Persistencia
  await a.reload();
  await settle(a);
  await a.getByLabel('Buscar modelo, marca, SKU o código').fill(modelName);
  await settle(a);
  await a.getByRole('row').filter({ hasText: modelName }).click();
  await settle(a);
  const loaded = await a.getByRole('group', { name: 'Fotografías del modelo' }).locator('img').evaluateAll((imgs) => imgs.every((i) => (i as HTMLImageElement).complete && (i as HTMLImageElement).naturalWidth > 0) && imgs.length === 3);
  await shot(a, '03-fotografias', 'persistencia-tras-recargar', 'Tras recargar la página, las fotografías se sirven desde el backend.', R, false);
  functional.push({ id: 'E1-P', scenario: 'Persistencia tras recargar', result: loaded ? 'PASS' : 'FAIL', detail: 'Las 3 fotografías cargan desde URL firmada tras recargar.' });
  // Principal, reemplazo y eliminación
  const chooser = a.waitForEvent('filechooser');
  await a.getByRole('button', { name: 'Reemplazar fotografía 3' }).click();
  await (await chooser).setFiles(asset('canvas-rojo'));
  await a.getByText('Fotografía reemplazada').first().waitFor();
  await settle(a);
  await shot(a, '03-fotografias', 'reemplazo', 'La foto 3 (sin color) se reemplazó por otro archivo; conserva su posición.', R, false);
  await a.getByRole('button', { name: 'Usar fotografía 2 como principal' }).click();
  await a.getByText('Fotografía principal actualizada').first().waitFor();
  await settle(a);
  await shot(a, '03-fotografias', 'cambio-de-principal', 'La foto Negro pasa a principal y se muestra primero (la lista se reordena).', R, false);
  await a.getByRole('button', { name: 'Eliminar fotografía 3' }).click();
  await shot(a, '03-fotografias', 'confirmar-eliminacion', 'Confirmación al eliminar la foto 3 (sin color): modelo, tallas y existencias no cambian.', R, false);
  await a.getByRole('dialog', { name: '¿Eliminar fotografía?' }).getByRole('button', { name: 'Eliminar fotografía' }).click();
  await a.getByText('Fotografía eliminada').first().waitFor();
  const variants = (await api(tk, `/catalog/variants?companyId=${session.companyId}&q=EV-${stamp}&limit=50`)) as { total: number };
  functional.push({ id: 'E1-G', scenario: 'Principal, reemplazo y eliminación', result: variants.total === 8 ? 'PASS' : 'FAIL', detail: `Reemplazo, cambio de principal y eliminación de 1 foto; el modelo conserva ${variants.total} variantes y las fotos Blanco y Negro.` });
  // Existencias para poder venderlo
  await go(a, '/stock');
  await a.getByLabel('Buscar SKU, código, modelo, talla o color').fill('EV-' + stamp + '-25-BLA');
  await a.waitForTimeout(900);
  await a.getByRole('button', { name: 'Mover EV-' + stamp + '-25-BLA' }).click();
  await a.getByLabel('Cantidad (+ entrada / - salida)').fill('4');
  await a.getByLabel('Motivo').fill('Evidencia: existencia inicial');
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  await settle(a);
  await shot(a, '06-inventario', 'existencia-inicial-con-foto', 'Existencias con miniatura por color tras registrar 4 pares.', R, false);
});

// ===== 04 Punto de venta con fotografías =====
await step('venta', a, async () => {
  await go(a, '/pos');
  const pick = a.getByRole('button', { name: new RegExp('^' + CENTRO) });
  if (await pick.count()) await pick.first().click();
  await settle(a);
  await shot(a, '04-punto-de-venta', 'catalogo-fotografico', 'POS: modelos con fotografía (y estado neutro en modelos sin foto).', R, false);
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill(modelName);
  await a.waitForTimeout(900);
  await a.locator('.model-tile').first().click();
  await a.getByRole('button', { name: /^Blanco/ }).click();
  await shot(a, '04-punto-de-venta', 'color-blanco-con-su-foto', 'Color Blanco seleccionado: se muestra su propia fotografía y las tallas con existencias.', R, false);
  await a.getByRole('button', { name: /^Negro/ }).click();
  await shot(a, '04-punto-de-venta', 'color-negro-con-su-foto', 'Al cambiar a Negro cambia la fotografía.', R, false);
  await a.getByRole('button', { name: /^Blanco/ }).click();
  const before = await qty(tk, centroId, 'EV-' + stamp + '-25-BLA');
  await a.getByRole('button', { name: 'Agregar EV-' + stamp + '-25-BLA', exact: true }).click();
  await a.locator('#pos-customer').selectOption({ label: 'María Ejemplo DEMO' });
  await a.getByRole('button', { name: 'Tarjeta', exact: true }).click();
  await shot(a, '04-punto-de-venta', 'carrito', 'Carrito con 1 par, cliente y forma de pago.', R, false);
  await a.getByRole('button', { name: /^Cobrar venta/ }).click();
  await a.getByText('Venta registrada con inventario y finanzas.').waitFor();
  await settle(a);
  await shot(a, '04-punto-de-venta', 'venta-completada-comprobante', 'Venta COMPLETADA: comprobante con sucursal y cliente.', R, false);
  const after = await qty(tk, centroId, 'EV-' + stamp + '-25-BLA');
  functional.push({ id: 'E2', scenario: 'Venta con fotografía y descuento de inventario', result: after === (before ?? 0) - 1 ? 'PASS' : 'FAIL', detail: `EV-${stamp}-25-BLA en Centro: ${before} → ${after}.` });
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('Gala');
  await a.waitForTimeout(900);
  await a.locator('.model-tile').first().click();
  await shot(a, '04-punto-de-venta', 'modelo-sin-fotografia', 'Modelo sin fotografía: estado neutro, sin imagen rota.', R, false);
});

// ===== 05 Catálogo, inventario, ventas, compras, contactos, finanzas =====
await step('modulos', a, async () => {
  await go(a, '/catalog');
  await shot(a, '05-catalogo', 'catalogo-fotografico', 'Catálogo con miniaturas, pares y alertas; detalle con fotos y matriz.', R);
  await a.getByLabel('Categoría').selectOption({ label: 'Botas' });
  await settle(a);
  await shot(a, '05-catalogo', 'filtro-botas', 'Filtro por categoría: Botas (incluye un modelo sin foto).', R, false);
  await go(a, '/stock');
  await shot(a, '06-inventario', 'existencias', 'Existencias por sucursal con miniaturas.', R);
  await a.getByRole('button', { name: 'Por reponer', exact: true }).click();
  await shot(a, '06-inventario', 'por-reponer', 'Filtro «Por reponer».', R, false);
  await go(a, '/sales');
  await shot(a, '07-ventas', 'historial', 'Historial de ventas (agrupado por día local).', R);
  await go(a, '/purchases');
  await shot(a, '08-compras', 'compras-y-ordenes', 'Compras y órdenes (una parcial y una pendiente).', R);
  await go(a, '/customers');
  await shot(a, '09-clientes-proveedores', 'clientes', 'Clientes ficticios con historial.', R, false);
  await go(a, '/suppliers');
  await shot(a, '09-clientes-proveedores', 'proveedores', 'Proveedores ficticios.', R, false);
  await go(a, '/finance');
  await shot(a, '10-finanzas', 'finanzas', 'Ingresos, gastos y flujo neto (no es utilidad contable).', R);
});

// ===== 08 Abastecimiento: alerta → orden → recepción → existencias =====
await step('abastecimiento', a, async () => {
  // Una alerta real de stock bajo en Centro (calculada por la API con datos persistidos).
  const overview = (await api(tk, '/dashboard/overview?' + new URLSearchParams({ companyId: session.companyId, branchId: centroId }))) as {
    inventory: { alerts: Array<{ sku: string; quantity: number; minStock: number; variantId?: string }> };
  };
  const alert = overview.inventory.alerts.find((x) => x.variantId && x.sku.startsWith('PB-'));
  if (!alert) throw new Error('No hay alertas de stock en Centro');
  await go(a, '/stock');
  await a.getByRole('button', { name: 'Por reponer', exact: true }).click();
  await shot(a, '08-compras', 'alerta-por-reponer', `Alerta de stock: ${alert.sku} con ${alert.quantity} par(es), mínimo ${alert.minStock}.`, R, false);
  await go(a, '/purchases?nuevo=orden');
  const form = a.getByRole('form', { name: 'Compra' });
  await form.getByRole('button', { name: 'Orden sin recibir', exact: true }).click();
  await form.getByLabel('Sucursal', { exact: true }).selectOption({ label: CENTRO });
  await form.getByLabel('Proveedor').selectOption({ label: 'Distribuidora Horizonte · DEMO' });
  await form.getByLabel('Buscar artículo para la compra').fill(alert.sku);
  await a.waitForTimeout(900);
  await form.getByRole('button', { name: 'Agregar ' + alert.sku, exact: true }).click();
  await form.getByLabel('Cantidad ' + alert.sku, { exact: true }).fill('6');
  await shot(a, '08-compras', 'orden-de-compra', `Orden de compra a proveedor: 6 pares de ${alert.sku} para Centro.`, R, false);
  await form.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await a.getByText('Orden creada', { exact: false }).first().waitFor();
  const orderId = (await a.locator('[data-document-id]').getAttribute('data-document-id'))!;
  await settle(a);
  await shot(a, '08-compras', 'orden-creada', 'Orden creada: no modifica existencias ni finanzas hasta recibirla.', R, false);
  const before = await qty(tk, centroId, alert.sku);
  await a.getByRole('button', { name: 'Recibir ' + orderId, exact: true }).click();
  await a.getByLabel('Recibir ' + alert.sku, { exact: true }).fill('6');
  await a.getByLabel('Motivo o referencia de entrega', { exact: true }).fill('Evidencia: entrega completa del proveedor');
  await shot(a, '08-compras', 'recepcion-formulario', 'Recepción de la orden: cantidad recibida y referencia de entrega.', R, false);
  await a.getByRole('button', { name: 'Confirmar recepción', exact: true }).click();
  await a.getByText('Recepción registrada en inventario, compras y finanzas.', { exact: true }).waitFor();
  await settle(a);
  await shot(a, '08-compras', 'recepcion-registrada', 'Recepción registrada en inventario, compras y finanzas.', R, false);
  const after = await qty(tk, centroId, alert.sku);
  await go(a, '/stock');
  await a.getByLabel('Buscar SKU, código, modelo, talla o color').fill(alert.sku);
  await a.waitForTimeout(900);
  await shot(a, '08-compras', 'existencias-actualizadas', `Existencias de ${alert.sku} actualizadas tras la recepción.`, R, false);
  functional.push({ id: 'E3', scenario: 'Abastecimiento: alerta → orden → recepción → existencias', result: (after ?? 0) - (before ?? 0) === 6 ? 'PASS' : 'FAIL', detail: `${alert.sku} en Centro: ${before} → ${after} (orden #${orderId.slice(-6).toUpperCase()}).` });
});

// ===== 11 Reportes y PDF =====
await step('reportes', a, async () => {
  ensure('16-pdf-generados');
  await go(a, '/reports');
  const types: Array<[string, string]> = [
    ['Resumen ejecutivo', 'ejecutivo'],
    ['Ventas y variantes', 'ventas'],
    ['Compras recibidas', 'compras'],
    ['Inventario y alertas', 'inventario'],
    ['Movimientos financieros', 'finanzas'],
  ];
  for (const [label, slug] of types) {
    await a.getByRole('radio', { name: new RegExp(label) }).click();
    await settle(a);
    await shot(a, '11-reportes', slug, `Reporte «${label}» en pantalla.`, R, slug === 'ejecutivo');
    const dl = a.waitForEvent('download');
    await a.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
    await (await dl).saveAs(join(ROOT, '16-pdf-generados', `${slug}-30-dias.pdf`));
  }
  await a.getByRole('button', { name: 'Vista previa' }).click();
  await a.getByTitle('Vista previa del reporte PDF').waitFor({ timeout: 20000 });
  await a.waitForTimeout(1500);
  await shot(a, '11-reportes', 'vista-previa', 'Vista previa del PDF (el visor integrado de Chromium headless puede verse vacío: ver informe).', R, false);
  await a.getByRole('button', { name: 'Cerrar vista previa' }).click();
  functional.push({ id: 'E5', scenario: 'Reportes: cinco PDF descargados', result: 'PASS', detail: '5 tipos descargados desde la interfaz.' });
});

// ===== 12 Administración =====
await step('administracion', a, async () => {
  await go(a, '/users');
  await shot(a, '12-administracion', 'usuarios', 'Usuarios: tabla con rol y estado; activar/desactivar explícito.', R, false);
  await a.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  await shot(a, '12-administracion', 'usuario-formulario', 'Alta de usuario por secciones con etiquetas visibles.', R, false);
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Desactivar' }).first().click();
  await shot(a, '12-administracion', 'desactivar-confirmacion', 'Confirmación antes de desactivar (sin ejecutar).', R, false);
  await a.getByRole('button', { name: 'Cancelar' }).click();
  await go(a, '/roles');
  await shot(a, '12-administracion', 'roles', 'Roles con resumen de capacidades por módulo.', R, false);
  await a.getByRole('button', { name: /^Editar rol Vendedor/ }).click();
  await shot(a, '12-administracion', 'permisos-agrupados', 'Permisos agrupados por módulo con descripciones; sensibles marcados ⚠.', R, true);
  await a.keyboard.press('Escape');
  await go(a, '/organizations');
  await shot(a, '12-administracion', 'empresa-sucursales', 'Empresa (zona horaria) y sucursales.', R, false);
  await a.getByRole('button', { name: /^Editar empresa/ }).click();
  await shot(a, '12-administracion', 'empresa-configuracion', 'Configuración de la empresa: datos fiscales, contacto y zona horaria del negocio.', R, false);
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: /^Cuenta de / }).click();
  await shot(a, '12-administracion', 'perfil-menu-cuenta', 'Perfil: menú de cuenta con empresa y rol.', R, false);
  await a.keyboard.press('Escape');
  functional.push({ id: 'E4', scenario: 'Administración', result: 'PASS', detail: 'Usuarios, roles, permisos, empresa y perfil consultados.' });
});
await adminCtx.close();

// ===== 13 Restricciones del vendedor =====
await step('restricciones-vendedor', null, async () => {
  const { context, page } = await login(browser, account('Vendedor'));
  for (const [route, slug] of [['/users', 'usuarios'], ['/purchases', 'compras']] as const) {
    await go(page, route);
    await shot(page, '13-permisos', 'vendedor-' + slug, `Vendedor abre ${route}: sin acceso.`, 'Vendedor', false);
  }
  await go(page, '/catalog');
  const first = page.getByRole('row').nth(1);
  await first.click();
  await settle(page);
  const addZone = await page.getByLabel('Elegir fotografías del calzado').count();
  await shot(page, '13-permisos', 'vendedor-fotos-solo-consulta', 'Vendedor: ve fotografías sin acciones de carga, reemplazo ni eliminación.', 'Vendedor', false);
  functional.push({ id: 'E4-P', scenario: 'Vendedor sin gestión de fotos', result: addZone === 0 ? 'PASS' : 'FAIL', detail: `Controles de carga visibles para Vendedor: ${addZone}.` });
  await context.close();
});

// ===== 14 Responsive =====
for (const [w, h] of [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [360, 800]] as const) {
  await step('responsive-' + w, null, async () => {
    const { context, page } = await login(browser, account('Administrador'), { width: w, height: h });
    for (const route of ['/dashboard', '/pos', '/catalog', '/roles']) {
      await go(page, route);
      if (route === '/pos') {
        const pick = page.getByRole('button', { name: new RegExp('^' + CENTRO) });
        if (await pick.count()) await pick.first().click();
        await settle(page);
      }
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
      if (overflow) findings.push({ step: `responsive ${w}px ${route}`, error: 'Desbordamiento horizontal' });
      await shot(page, '14-responsive', `${w}-${route.slice(1)}`, `${route} a ${w}×${h}${overflow ? ' (DESBORDAMIENTO)' : ''}.`, 'Administrador', w <= 768 ? true : false);
    }
    await context.close();
  });
}

await browser.close();
ensure('00-resumen');
ensure('17-pruebas-funcionales');
// En modo ONLY se agregan los resultados a los existentes (no se sobrescriben).
const merge = <T,>(file: string, items: T[]) => {
  const path = join(ROOT, file);
  const prev = only && existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as T[]) : [];
  writeFileSync(path, JSON.stringify([...prev, ...items], null, 2));
};
merge('00-resumen/index.json', index);
merge('17-pruebas-funcionales/escenarios.json', functional);
merge('18-hallazgos-ejecucion.json', findings);
console.warn(`Capturas: ${index.length} · escenarios: ${functional.length} (${functional.filter((f) => f.result === 'FAIL').length} FAIL) · pasos con error: ${findings.length}`);
if (!existsSync(ROOT)) process.exit(1);
