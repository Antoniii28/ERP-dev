/// <reference lib="dom" />
// Auditoría visual y funcional de JAFORA sobre la DEMO SINTÉTICA local.
// Uso: npx tsx scripts/audit-evidence.ts <carpeta-auditoria>
// - Solo usa datos ficticios. Las contraseñas nunca se escriben en disco ni en capturas.
// - Respeta el límite real de inicios de sesión (una sesión por rol).
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

type Account = { email: string; password: string; role: string };
type Session = { webUrl: string; apiUrl: string; companyId: string; branchIds: string[]; accounts: Account[] };
const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as Session;
const ROOT = resolve(process.argv[2] ?? 'C:/JAFORA-EVIDENCIAS/auditoria');
const W = session.webUrl;
type Entry = { file: string; module: string; role: string; viewport: string; description: string; kind: 'visible' | 'completa' };
const index: Entry[] = [];
const findings: Array<{ step: string; error: string; evidence?: string }> = [];
const functional: Array<{ id: string; process: string; result: 'PASS' | 'FAIL' | 'INFO'; detail: string }> = [];
const permissions: Array<Record<string, unknown>> = [];
const counters = new Map<string, number>();
const ensure = (d: string) => mkdirSync(join(ROOT, d), { recursive: true });

const shot = async (
  page: Page,
  dir: string,
  name: string,
  description: string,
  role: string,
  opts: { full?: boolean | 'auto'; module?: string } = {},
) => {
  ensure(dir);
  const n = (counters.get(dir) ?? 0) + 1;
  counters.set(dir, n);
  const vp = page.viewportSize()!;
  const base = String(n).padStart(2, '0') + '-' + name;
  await page.waitForTimeout(250);
  await page.screenshot({ path: join(ROOT, dir, base + '.png') });
  index.push({ file: dir + '/' + base + '.png', module: opts.module ?? dir, role, viewport: vp.width + 'x' + vp.height, description, kind: 'visible' });
  const tall = await page.evaluate(() => document.documentElement.scrollHeight).catch(() => 0);
  if (opts.full === true || (opts.full !== false && tall > vp.height * 1.15)) {
    await page.screenshot({ path: join(ROOT, dir, base + '-completa.png'), fullPage: true });
    index.push({ file: dir + '/' + base + '-completa.png', module: opts.module ?? dir, role, viewport: vp.width + 'x' + tall, description: description + ' (página completa)', kind: 'completa' });
  }
};
const step = async (name: string, page: Page | null, fn: () => Promise<void>) => {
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
  await page.waitForTimeout(500);
};
const go = async (page: Page, route: string) => {
  await page.goto(W + route);
  await settle(page);
};
const token = (page: Page) => page.evaluate(() => sessionStorage.getItem('jafora.access') ?? '');
const api = async (tk: string, path: string, method = 'GET', body?: unknown) => {
  const r = await fetch(session.apiUrl + path, {
    method,
    headers: { Authorization: 'Bearer ' + tk, 'Content-Type': 'application/json' },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const j = (await r.json().catch(() => ({}))) as { data?: unknown; message?: string };
  return { status: r.status, data: j.data as never, message: j.message };
};
const login = async (browser: Browser, acc: Account, vp = { width: 1440, height: 900 }) => {
  const context = await browser.newContext({ viewport: vp, locale: 'es-MX', acceptDownloads: true });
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
const setBranch = async (page: Page, label: string) => {
  const sel = page.getByLabel('Sucursal de trabajo').first();
  await sel.waitFor({ timeout: 8000 });
  await sel.selectOption({ label });
  await page.waitForTimeout(600);
};
const navLinks = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll('.side__nav a')].map((a) => (a as HTMLElement).getAttribute('aria-label')));

const browser = await chromium.launch();
const admin = session.accounts.find((a) => a.role === 'Administrador')!;
const seller = session.accounts.find((a) => a.role === 'Vendedor')!;
const CENTRO = 'Centro · DEMO',
  PLAZA = 'Plaza · DEMO';
const ctx: { adminToken?: string; orderId?: string; saleId?: string; extraAccounts: Account[] } = { extraAccounts: [] };

// ======================= 01 AUTENTICACIÓN =======================
{
  const anon = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' });
  await anon.addInitScript({ content: 'window.__name = (f) => f;' });
  const p = await anon.newPage();
  await step('login', p, async () => {
    await go(p, '/login');
    await shot(p, '01-autenticacion', 'login-escritorio', 'Pantalla de inicio de sesión (escritorio).', 'Sin sesión');
    await p.getByLabel('Correo electrónico').fill(admin.email);
    await p.locator('input[type=password]').fill('Contrasena-incorrecta-1');
    await p.locator('form button[type=submit]').click();
    await p.getByRole('alert').waitFor({ timeout: 10000 });
    await shot(p, '01-autenticacion', 'login-error-credenciales', 'Mensaje ante credenciales incorrectas (contraseña ficticia errónea).', 'Sin sesión');
    await p.locator('input[type=password]').fill('');
  });
  await step('recuperacion', p, async () => {
    await go(p, '/forgot-password');
    await shot(p, '01-autenticacion', 'recuperar-contrasena', 'Formulario de recuperación de contraseña.', 'Sin sesión');
    await p.getByLabel('Correo electrónico').fill('auditoria@jafora.invalid');
    await p.locator('form button[type=submit]').click();
    await p.locator('.alert').first().waitFor({ timeout: 10000 });
    await shot(p, '01-autenticacion', 'recuperar-contrasena-respuesta', 'Respuesta genérica (no revela si el correo existe).', 'Sin sesión');
    await go(p, '/reset-password');
    await shot(p, '01-autenticacion', 'restablecer-sin-token', 'Restablecer contraseña con enlace inválido: aviso y botón deshabilitado.', 'Sin sesión');
  });
  await step('login-cargando', p, async () => {
    await go(p, '/login');
    await p.route('**/auth/login', async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await p.getByLabel('Correo electrónico').fill(admin.email);
    await p.locator('input[type=password]').fill(admin.password);
    await p.locator('form button[type=submit]').click();
    await p.waitForTimeout(350);
    await shot(p, '01-autenticacion', 'login-cargando', 'Estado de carga al iniciar sesión (botón «Ingresando…»).', 'Administrador', { full: false });
    await p.waitForURL(/dashboard/, { timeout: 20000 });
  });
  await anon.close();
}

// ======================= ADMINISTRADOR =======================
const { context: actx, page: a } = await login(browser, admin);
ctx.adminToken = await token(a);
const R = 'Administrador';
const [centroId, plazaId] = session.branchIds;

await step('dashboard-admin', a, async () => {
  await shot(a, '02-dashboard/administrador', 'dashboard-30-dias', 'Inicio del administrador: KPI, ventas por día, necesita atención, modelos más vendidos. Todas las sucursales, 30 días.', R);
  await a.getByRole('button', { name: 'Hoy', exact: true }).click();
  await settle(a);
  await shot(a, '02-dashboard/administrador', 'dashboard-hoy', 'Filtro de periodo «Hoy».', R, { full: false });
  await a.getByRole('button', { name: '7 días', exact: true }).click();
  await settle(a);
  await shot(a, '02-dashboard/administrador', 'dashboard-7-dias', 'Filtro de periodo «7 días».', R, { full: false });
  await a.getByRole('button', { name: '30 días', exact: true }).click();
  await settle(a);
  const bars = a.locator('.chart svg');
  const box = await bars.boundingBox();
  if (box) {
    await a.mouse.move(box.x + box.width * 0.93, box.y + box.height * 0.6);
    await a.waitForTimeout(300);
    await shot(a, '02-dashboard/administrador', 'dashboard-tooltip-grafica', 'Tooltip de la gráfica de ventas por día.', R, { full: false });
  }
  await setBranch(a, CENTRO);
  await settle(a);
  await shot(a, '02-dashboard/administrador', 'dashboard-sucursal-centro', 'Cambio de sucursal en la barra superior: Centro.', R);
  await setBranch(a, PLAZA);
  await settle(a);
  await shot(a, '02-dashboard/administrador', 'dashboard-sucursal-plaza', 'Cambio de sucursal: Plaza.', R);
  await setBranch(a, 'Todas las sucursales');
});
await step('shell', a, async () => {
  await a.keyboard.press('Control+k');
  await a.getByRole('combobox', { name: 'Buscar módulo o acción' }).fill('exist');
  await shot(a, '00-resumen', 'busqueda-global-ctrl-k', 'Búsqueda global (Ctrl+K) de módulos y acciones.', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: /^Cuenta de / }).click();
  await shot(a, '13-configuracion', 'menu-de-cuenta-perfil', 'Menú de cuenta: nombre, correo, empresa, rutas de compatibilidad y cierre de sesión.', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Contraer menú' }).click();
  await shot(a, '00-resumen', 'menu-lateral-contraido', 'Menú lateral contraído (solo iconos).', R, { full: false });
  await a.getByRole('button', { name: 'Expandir menú' }).click();
  await shot(a, '00-resumen', 'menu-lateral-1440x900', 'Menú lateral completo a 1440×900 (sin barra de desplazamiento).', R, { full: false });
  functional.push({ id: 'NAV-ADMIN', process: 'Menú del administrador', result: 'INFO', detail: (await navLinks(a)).join(', ') });
});

// ---- Clientes y proveedores ----
await step('clientes', a, async () => {
  await go(a, '/customers');
  await shot(a, '09-clientes', 'directorio', 'Directorio de clientes con compras, importe y última compra.', R);
  await a.getByRole('button', { name: 'Nuevo cliente', exact: true }).first().click();
  await a.getByLabel('Nombre', { exact: true }).fill('Cliente Auditoría DEMO');
  await a.getByLabel('Teléfono', { exact: true }).fill('5550102030');
  await a.getByLabel('Correo', { exact: true }).fill('cliente.auditoria@jafora.invalid');
  await shot(a, '09-clientes', 'registro-formulario', 'Registro de cliente (panel lateral).', R, { full: false });
  await a.getByRole('button', { name: 'Crear cliente', exact: true }).click();
  await a.getByText('Cliente registrado.').waitFor();
  await shot(a, '09-clientes', 'registro-confirmado', 'Cliente registrado (aviso de confirmación).', R, { full: false });
  await a.getByLabel('Buscar cliente').fill('María');
  await shot(a, '09-clientes', 'busqueda', 'Búsqueda en el directorio.', R, { full: false });
  await a.getByRole('button', { name: /^Abrir María/ }).click();
  await shot(a, '09-clientes', 'detalle-historial', 'Detalle de cliente con historial comercial.', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByLabel('Buscar cliente').fill('Auditoría');
  await a.getByRole('button', { name: 'Abrir Cliente Auditoría DEMO' }).click();
  await a.getByLabel('Teléfono', { exact: true }).fill('5550102031');
  await a.getByRole('button', { name: 'Guardar cambios' }).click();
  await a.getByText('Datos actualizados.').waitFor();
  await shot(a, '09-clientes', 'edicion-guardada', 'Edición de cliente guardada.', R, { full: false });
  await a.getByLabel('Buscar cliente').fill('');
  await a.getByRole('button', { name: 'Inactivos', exact: true }).click();
  await shot(a, '09-clientes', 'estado-vacio-inactivos', 'Estado vacío: sin clientes inactivos.', R, { full: false });
});
await step('seguimiento', a, async () => {
  await go(a, '/crm');
  await shot(a, '09-clientes', 'seguimientos', 'Seguimientos pendientes (uno vencido marcado en texto).', R, { full: false });
  await a.getByRole('button', { name: 'Nuevo seguimiento' }).click();
  await a.getByRole('form', { name: 'Nuevo seguimiento' }).getByRole('combobox').first().selectOption({ label: 'Cliente Auditoría DEMO' });
  await a.getByLabel('Asunto').fill('Auditoría: avisar llegada de Botín Auditoría talla 25');
  await shot(a, '09-clientes', 'seguimiento-nuevo', 'Registro de seguimiento.', R, { full: false });
  await a.getByRole('button', { name: 'Registrar seguimiento' }).click();
  await a.getByText('Seguimiento registrado.').waitFor();
  await shot(a, '09-clientes', 'seguimiento-registrado', 'Seguimiento registrado en la lista.', R, { full: false });
});
await step('proveedores', a, async () => {
  await go(a, '/suppliers');
  await shot(a, '08-proveedores', 'directorio', 'Directorio de proveedores con compras recibidas.', R, { full: false });
  await a.getByRole('button', { name: 'Nuevo proveedor', exact: true }).first().click();
  await a.getByLabel('Nombre', { exact: true }).fill('Proveedor Auditoría DEMO');
  await a.getByLabel('RFC', { exact: true }).fill('AUD010101AA1');
  await a.getByLabel('Teléfono', { exact: true }).fill('5559998877');
  await shot(a, '08-proveedores', 'registro-formulario', 'Registro de proveedor.', R, { full: false });
  await a.getByRole('button', { name: 'Crear proveedor', exact: true }).click();
  await a.getByText('Proveedor registrado.').waitFor();
  await a.getByRole('button', { name: /^Abrir Distribuidora/ }).click();
  await shot(a, '08-proveedores', 'detalle-historial', 'Detalle de proveedor con historial de compras.', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByLabel('Buscar proveedor').fill('Auditoría');
  await a.getByRole('button', { name: 'Abrir Proveedor Auditoría DEMO' }).click();
  await a.getByLabel('Dirección', { exact: true }).fill('Calle Ficticia 123');
  await a.getByRole('button', { name: 'Guardar cambios' }).click();
  await a.getByText('Datos actualizados.').waitFor();
  await shot(a, '08-proveedores', 'edicion-guardada', 'Proveedor editado.', R, { full: false });
});
await a.evaluate(() => location.reload());
await settle(a);

// ---- Calzado: alta con variantes ----
await step('calzado', a, async () => {
  await go(a, '/catalog');
  await shot(a, '05-calzado', 'listado-y-detalle', 'Listado de modelos con pares y alertas; ficha con matriz talla × color.', R);
  await a.getByLabel('Buscar modelo, marca, SKU o código').fill('Bota');
  await settle(a);
  await shot(a, '05-calzado', 'busqueda', 'Búsqueda de calzado.', R, { full: false });
  await a.getByLabel('Buscar modelo, marca, SKU o código').fill('');
  await a.getByLabel('Categoría').selectOption({ label: 'Formal' });
  await settle(a);
  await shot(a, '05-calzado', 'filtro-categoria', 'Filtro por categoría (Formal).', R, { full: false });
  await a.getByLabel('Categoría').selectOption({ index: 0 });
  await a.getByRole('button', { name: 'Nuevo modelo' }).click();
  const f = a.getByRole('form', { name: 'Modelo de calzado' });
  await f.getByLabel('Nombre comercial', { exact: true }).fill('Botín Auditoría');
  await f.getByLabel('Marca', { exact: true }).fill('Camino Roble');
  await f.getByLabel('Modelo', { exact: true }).fill('Auditoría 09');
  await f.getByLabel('Categoría', { exact: true }).fill('Botas');
  await f.getByLabel('Código de modelo', { exact: true }).fill('AUD-BOT-01');
  await shot(a, '05-calzado', 'registro-modelo', 'Registro de modelo (secciones Identificación y Presentación).', R, { full: false });
  await f.getByRole('button', { name: 'Guardar modelo' }).click();
  const c = a.getByRole('form', { name: 'Curva de tallas' });
  await c.waitFor();
  await c.getByLabel('Talla inicial (MX)').fill('24');
  await c.getByLabel('Talla final').fill('26');
  await c.getByLabel('Colores (separados por coma)').fill('Negro, Café');
  await c.getByLabel('Precio MXN').fill('999');
  await c.getByLabel('Costo MXN').fill('450');
  await c.getByLabel('Mínimo por sucursal').fill('1');
  await shot(a, '05-calzado', 'curva-de-tallas-vista-previa', 'Asistente de curva de tallas: 6 variantes con SKU sugerido.', R, { full: false });
  await c.getByRole('button', { name: /^Crear \d+ variantes/ }).click();
  await a.getByText(/variantes creadas/).waitFor({ timeout: 20000 });
  await settle(a);
  await shot(a, '05-calzado', 'modelo-creado-matriz', 'Modelo creado con 6 variantes; matriz talla × color en cero (sin existencias).', R);
  await a.getByRole('button', { name: 'Editar variante' }).first().click();
  await shot(a, '05-calzado', 'edicion-variante', 'Edición de variante (talla, color, SKU, precio y mínimo).', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: 'Editar', exact: true }).click();
  await shot(a, '05-calzado', 'edicion-modelo', 'Edición del modelo.', R, { full: false });
  await a.keyboard.press('Escape');
  functional.push({ id: 'F01', process: 'Registrar producto con variantes', result: 'PASS', detail: 'Modelo AUD-BOT-01 con tallas 24–26 × Negro/Café (6 SKU) creado por la interfaz.' });
});

const balance = async (sku: string, branch: string) => {
  const r = await api(ctx.adminToken!, '/stock/balances?' + new URLSearchParams({ companyId: session.companyId, branchId: branch, q: sku, limit: '5' }));
  const item = (r.data as { items?: Array<{ sku: string; quantity: number }> })?.items?.find((i) => i.sku === sku);
  return item?.quantity ?? null;
};

// ---- Compras: orden y recepción ----
await step('compras', a, async () => {
  await setBranch(a, CENTRO);
  await go(a, '/purchases');
  await shot(a, '07-compras', 'compras-recibidas', 'Compras recibidas.', R, { full: false });
  await a.getByRole('button', { name: /^Ver compra / }).first().click();
  await shot(a, '07-compras', 'detalle-compra', 'Detalle de compra recibida.', R, { full: false });
  await a.keyboard.press('Escape');
  const before = await balance('AUD-BOT-01-24-NEG', centroId!);
  await go(a, '/purchases?nuevo=orden');
  await a.getByRole('form', { name: 'Compra' }).getByRole('combobox').nth(1).selectOption({ label: 'Proveedor Auditoría DEMO' });
  await a.getByLabel('Buscar artículo para la compra').fill('AUD-BOT-01');
  await a.waitForTimeout(900);
  for (const sku of ['AUD-BOT-01-24-NEG', 'AUD-BOT-01-25-NEG', 'AUD-BOT-01-24-CAF', 'AUD-BOT-01-25-CAF'])
    await a.getByRole('button', { name: 'Agregar ' + sku, exact: true }).click();
  for (const sku of ['AUD-BOT-01-24-NEG', 'AUD-BOT-01-25-NEG', 'AUD-BOT-01-24-CAF', 'AUD-BOT-01-25-CAF'])
    await a.getByLabel('Cantidad ' + sku, { exact: true }).fill('5');
  await a.getByLabel('Nota para la orden').fill('Orden de auditoría');
  await shot(a, '07-compras', 'orden-nueva', 'Creación de orden de compra (4 variantes × 5 pares).', R, { full: false });
  await a.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await a.locator('[data-document-id]').waitFor();
  ctx.orderId = (await a.locator('[data-document-id]').getAttribute('data-document-id'))!;
  await settle(a);
  await shot(a, '07-compras', 'orden-pendiente', 'Orden creada y pendiente de recibir (sin afectar existencias).', R, { full: false });
  const afterOrder = await balance('AUD-BOT-01-24-NEG', centroId!);
  await a.getByRole('button', { name: 'Recibir ' + ctx.orderId, exact: true }).click();
  await a.getByLabel('Recibir AUD-BOT-01-24-NEG').fill('3');
  await a.getByLabel('Motivo o referencia de entrega').fill('Remisión auditoría 001');
  await shot(a, '07-compras', 'recepcion-parcial-formulario', 'Recepción parcial: 3 de 5 pares de una línea.', R, { full: false });
  await a.getByRole('button', { name: 'Confirmar recepción' }).click();
  await a.getByText('Recepción registrada en inventario, compras y finanzas.').waitFor();
  await settle(a);
  await shot(a, '07-compras', 'orden-parcial', 'Orden en estado Parcial con avance de recepción.', R, { full: false });
  await a.getByRole('button', { name: 'Recibir ' + ctx.orderId, exact: true }).click();
  await a.getByRole('button', { name: 'Recibir todo lo pendiente' }).click();
  await a.getByLabel('Motivo o referencia de entrega').fill('Remisión auditoría 002');
  await shot(a, '07-compras', 'recepcion-total-formulario', '«Recibir todo lo pendiente».', R, { full: false });
  await a.getByRole('button', { name: 'Confirmar recepción' }).click();
  await a.getByText('Recepción registrada en inventario, compras y finanzas.').waitFor();
  await a.getByRole('button', { name: 'Todas', exact: true }).click();
  await settle(a);
  await shot(a, '07-compras', 'orden-recibida', 'Orden recibida completa (filtro «Todas»).', R, { full: false });
  const after = await balance('AUD-BOT-01-24-NEG', centroId!);
  functional.push({ id: 'F07', process: 'Crear orden de compra', result: afterOrder === before ? 'PASS' : 'FAIL', detail: `Orden ${ctx.orderId}; existencia AUD-BOT-01-24-NEG antes ${before}, tras crear orden ${afterOrder} (no cambia).` });
  functional.push({ id: 'F08-F09', process: 'Recibir mercancía e incremento de existencias', result: after === (before ?? 0) + 5 ? 'PASS' : 'FAIL', detail: `Recepción parcial (3) + total (2): existencia ${before} → ${after} en Centro.` });
  await go(a, '/purchases?nuevo=recepcion');
  await shot(a, '07-compras', 'compra-recibida-formulario', 'Formulario «Registrar compra recibida» (no se envió).', R, { full: false });
  await a.keyboard.press('Escape');
});

// ---- Punto de venta ----
await step('pos', a, async () => {
  await go(a, '/pos');
  await shot(a, '03-punto-de-venta', 'catalogo-carrito-vacio', 'POS: catálogo por modelo y carrito vacío (Centro).', R, { full: false });
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('Bota');
  await a.waitForTimeout(700);
  await shot(a, '03-punto-de-venta', 'busqueda', 'Búsqueda en el POS.', R, { full: false });
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('');
  await a.getByRole('button', { name: 'Formal', exact: true }).click();
  await shot(a, '03-punto-de-venta', 'filtro-categoria', 'Filtro por categoría en el POS.', R, { full: false });
  await a.getByRole('button', { name: 'Todas', exact: true }).click();
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('AUD-BOT');
  await a.waitForTimeout(800);
  await a.locator('.model-tile').first().click();
  await shot(a, '03-punto-de-venta', 'seleccion-modelo-talla', 'Selección de modelo: colores y tallas con pares disponibles.', R, { full: false });
  await a.locator('details summary').first().click();
  await shot(a, '03-punto-de-venta', 'existencias-otras-sucursales', 'Existencias de la talla en otras sucursales.', R, { full: false });
  await a.getByRole('button', { name: /^Café/ }).click();
  await shot(a, '03-punto-de-venta', 'seleccion-color-cafe', 'Cambio de color (Café): tallas 26 agotadas visibles.', R, { full: false });
  await a.getByRole('button', { name: /^Negro/ }).click();
  const before = await balance('AUD-BOT-01-24-NEG', centroId!);
  await a.getByRole('button', { name: 'Agregar AUD-BOT-01-24-NEG', exact: true }).click();
  await a.getByRole('button', { name: 'Agregar AUD-BOT-01-25-NEG', exact: true }).click();
  await a.locator('#pos-customer').selectOption({ label: 'Cliente Auditoría DEMO' });
  await a.getByLabel('Descuento total').fill('50');
  await a.getByRole('button', { name: 'Tarjeta', exact: true }).click();
  await shot(a, '03-punto-de-venta', 'carrito-con-productos', 'Carrito con 2 pares, cliente, descuento y forma de pago.', R, { full: false });
  await a.getByRole('button', { name: '+ Nuevo cliente' }).click();
  await shot(a, '03-punto-de-venta', 'dialogo-nuevo-cliente', 'Alta rápida de cliente desde el POS.', R, { full: false });
  await a.keyboard.press('Escape');
  await a.getByRole('button', { name: /^Cobrar venta/ }).click();
  await a.getByText('Venta registrada con inventario y finanzas.').waitFor();
  await settle(a);
  await shot(a, '03-punto-de-venta', 'venta-completada-comprobante', 'Venta completada: comprobante administrativo.', R, { full: false });
  await a.emulateMedia({ media: 'print' });
  await shot(a, '03-punto-de-venta', 'comprobante-vista-impresion', 'Vista de impresión del comprobante (solo comprobante).', R, { full: false });
  await a.emulateMedia({ media: 'screen' });
  ctx.saleId = await a.evaluate(() => [...document.querySelectorAll('.receipt .mono')].pop()?.textContent ?? '');
  const after = await balance('AUD-BOT-01-24-NEG', centroId!);
  functional.push({ id: 'F03', process: 'Registrar una venta', result: 'PASS', detail: `Venta ${ctx.saleId}: 2 pares, descuento $50, tarjeta, Cliente Auditoría DEMO.` });
  functional.push({ id: 'F04', process: 'Descuento de inventario', result: after === (before ?? 0) - 1 ? 'PASS' : 'FAIL', detail: `AUD-BOT-01-24-NEG en Centro: ${before} → ${after}.` });
  await go(a, '/catalog');
  await a.getByLabel('Buscar modelo, marca, SKU o código').fill('AUD-BOT');
  await settle(a);
  await a.getByRole('region', { name: 'Modelos de calzado' }).getByRole('row').nth(1).click();
  await settle(a);
  await shot(a, '05-calzado', 'matriz-tras-compra-y-venta', 'Matriz del modelo de auditoría tras recepción (+5) y venta (−1) en Centro.', R, { full: false });
  functional.push({ id: 'F02', process: 'Consultar existencias por talla y color', result: 'PASS', detail: 'Matriz talla × color por sucursal en Calzado y POS.' });
  // Sin existencias en otra sucursal
  await go(a, '/pos');
  await a.getByLabel('Sucursal', { exact: true }).selectOption({ label: PLAZA });
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('AUD-BOT');
  await a.waitForTimeout(900);
  await a.locator('.model-tile').first().click();
  await shot(a, '03-punto-de-venta', 'sin-existencias-plaza', 'Modelo agotado en Plaza: tallas deshabilitadas «Agotado».', R, { full: false });
  await a.getByLabel('Sucursal', { exact: true }).selectOption({ label: CENTRO });
  const r = await api(ctx.adminToken!, '/sales', 'POST', {
    companyId: session.companyId,
    branchId: plazaId,
    items: [{ variantId: (await api(ctx.adminToken!, '/stock/balances?' + new URLSearchParams({ companyId: session.companyId, branchId: plazaId!, q: 'AUD-BOT-01-24-NEG' }))).data && ((await api(ctx.adminToken!, '/stock/balances?' + new URLSearchParams({ companyId: session.companyId, branchId: plazaId!, q: 'AUD-BOT-01-24-NEG' }))).data as { items: Array<{ variantId: string }> }).items[0]!.variantId, quantity: 999 }],
    paymentMethod: 'cash',
    idempotencyKey: 'auditoria-' + randomBytes(6).toString('hex'),
  });
  functional.push({ id: 'F17-STOCK', process: 'Venta sin existencias (servidor)', result: r.status >= 400 && r.status < 500 ? 'PASS' : 'FAIL', detail: `POST /sales con 999 pares en Plaza → HTTP ${r.status}: ${r.message}` });
});

// ---- Ventas ----
await step('ventas', a, async () => {
  await setBranch(a, 'Todas las sucursales');
  await go(a, '/sales');
  await shot(a, '04-ventas', 'historial', 'Historial de ventas con KPI del filtro.', R);
  await a.getByLabel('Buscar venta').fill('Auditoría');
  await shot(a, '04-ventas', 'busqueda-cliente', 'Búsqueda por cliente.', R, { full: false });
  await a.getByLabel('Buscar venta').fill('');
  await a.getByLabel('Forma de pago').selectOption('card');
  await shot(a, '04-ventas', 'filtro-tarjeta', 'Filtro por forma de pago (Tarjeta).', R, { full: false });
  await a.getByLabel('Forma de pago').selectOption('');
  await a.getByLabel('Estado').selectOption('cancelled');
  await shot(a, '04-ventas', 'filtro-canceladas-vacio', 'Estado vacío: sin ventas canceladas.', R, { full: false });
  await a.getByLabel('Estado').selectOption('');
  await a.getByRole('button', { name: 'Ver venta ' + ctx.saleId }).click();
  await shot(a, '04-ventas', 'detalle-venta', 'Detalle de la venta de auditoría.', R, { full: false });
  await a.getByRole('button', { name: 'Devolver artículos' }).click();
  await a.getByLabel('Motivo').fill('Auditoría: talla incorrecta');
  await shot(a, '04-ventas', 'devolucion-formulario', 'Devolución de 1 par con motivo.', R, { full: false });
  await a.getByRole('button', { name: 'Confirmar devolución' }).click();
  await a.getByText(/Devolución registrada/).waitFor();
  await settle(a);
  await shot(a, '04-ventas', 'devolucion-registrada', 'Venta con importe devuelto en el historial.', R, { full: false });
  functional.push({ id: 'F05-F06', process: 'Consultar venta y comprobante; devolución', result: 'PASS', detail: 'Venta localizada por cliente; detalle y devolución de 1 par registrada.' });
  await a.getByRole('button', { name: /^Ver venta / }).nth(3).click();
  await a.getByRole('button', { name: /^Cancelar [a-f0-9]{24}$/ }).click();
  await a.getByLabel('Motivo').fill('Auditoría: cancelación de prueba');
  await shot(a, '04-ventas', 'cancelacion-formulario', 'Cancelación de una venta sintética con motivo.', R, { full: false });
  await a.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await a.getByText(/Operación revertida/).waitFor();
  await a.getByLabel('Estado').selectOption('cancelled');
  await shot(a, '04-ventas', 'venta-cancelada', 'Venta cancelada visible con filtro de estado.', R, { full: false });
});

// ---- Inventario ----
await step('inventario', a, async () => {
  await setBranch(a, CENTRO);
  await go(a, '/stock');
  await shot(a, '06-inventario', 'existencias-centro', 'Existencias de Centro con KPI.', R);
  await a.getByRole('button', { name: 'Por reponer', exact: true }).click();
  await shot(a, '06-inventario', 'stock-bajo', 'Filtro «Por reponer» (en o bajo mínimo).', R, { full: false });
  await a.getByRole('button', { name: 'Agotadas', exact: true }).click();
  await shot(a, '06-inventario', 'agotados', 'Filtro «Agotadas».', R, { full: false });
  await a.getByRole('button', { name: 'Todas', exact: true }).click();
  await a.getByLabel('Buscar SKU, código, modelo, talla o color').fill('AUD-BOT');
  await a.waitForTimeout(800);
  await shot(a, '06-inventario', 'busqueda-sku', 'Búsqueda por SKU.', R, { full: false });
  const before = await balance('AUD-BOT-01-24-CAF', centroId!);
  await a.getByRole('button', { name: 'Mover AUD-BOT-01-24-CAF' }).click();
  await a.getByLabel('Cantidad (+ entrada / - salida)').fill('2');
  await a.getByLabel('Motivo').fill('Auditoría: conteo de entrada');
  await shot(a, '06-inventario', 'ajuste-formulario', 'Ajuste de entrada (+2) con existencia resultante.', R, { full: false });
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  await settle(a);
  await a.getByRole('button', { name: 'Mover AUD-BOT-01-24-CAF' }).click();
  await a.getByRole('button', { name: 'Conteo físico' }).click();
  await shot(a, '06-inventario', 'conteo-fisico', 'Modo conteo físico (no enviado).', R, { full: false });
  await a.getByRole('button', { name: 'Transferir' }).click();
  await a.getByLabel('Pares a transferir').fill('1');
  await a.getByRole('dialog').getByRole('combobox').selectOption({ label: PLAZA });
  await a.getByLabel('Motivo').fill('Auditoría: transferencia a Plaza');
  await shot(a, '06-inventario', 'transferencia-formulario', 'Transferencia de 1 par a Plaza.', R, { full: false });
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  await settle(a);
  const after = await balance('AUD-BOT-01-24-CAF', centroId!);
  const plaza = await balance('AUD-BOT-01-24-CAF', plazaId!);
  functional.push({ id: 'F-INV', process: 'Ajuste y transferencia', result: after === (before ?? 0) + 1 && plaza === 1 ? 'PASS' : 'FAIL', detail: `Centro ${before} → +2 −1 = ${after}; Plaza recibió ${plaza}.` });
  await a.getByRole('tab', { name: /Movimientos/ }).click();
  await settle(a);
  await shot(a, '06-inventario', 'movimientos', 'Historial de movimientos (kardex) con motivo y usuario.', R, { full: false });
  await a.getByLabel('Sucursal', { exact: true }).selectOption({ label: PLAZA });
  await settle(a);
  await shot(a, '06-inventario', 'existencias-plaza', 'Inventario por sucursal: Plaza.', R, { full: false });
});

// ---- Finanzas ----
await step('finanzas', a, async () => {
  await setBranch(a, 'Todas las sucursales');
  await go(a, '/finance');
  await shot(a, '10-finanzas', 'resumen', 'Finanzas: ingresos, egresos, flujo neto (no utilidad) y conceptos.', R);
  await a.getByRole('button', { name: 'Egresos', exact: true }).click();
  await shot(a, '10-finanzas', 'filtro-egresos', 'Filtro de egresos.', R, { full: false });
  await a.getByLabel('Origen').selectOption('sale_refund');
  await shot(a, '10-finanzas', 'filtro-devoluciones', 'Filtro por origen: devolución de venta.', R, { full: false });
  await a.getByRole('button', { name: 'Todos', exact: true }).click();
  await a.getByLabel('Origen').selectOption('');
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  const d = a.getByRole('dialog');
  await d.getByLabel('Sucursal').selectOption({ label: CENTRO });
  await d.getByLabel('Importe MXN').fill('120');
  await d.getByLabel('Concepto').fill('Papelería auditoría');
  await shot(a, '10-finanzas', 'movimiento-manual', 'Registro de gasto manual.', R, { full: false });
  await d.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByText('Movimiento registrado.').waitFor();
  await settle(a);
  await shot(a, '10-finanzas', 'movimiento-registrado', 'Movimientos tras registrar el gasto.', R, { full: false });
  functional.push({ id: 'F12', process: 'Consultar movimientos financieros', result: 'PASS', detail: 'Venta, devolución, compras y gasto manual visibles con origen.' });
});

// ---- Reportes y PDF ----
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
    await shot(a, '11-reportes', slug + '-en-pantalla', `Reporte «${label}» en pantalla (30 días, todas las sucursales).`, R);
    await a.getByRole('button', { name: 'Vista previa' }).click();
    await a.getByTitle('Vista previa del reporte PDF').waitFor({ timeout: 20000 });
    await a.waitForTimeout(800);
    await shot(a, '11-reportes', slug + '-vista-previa', `Vista previa del PDF «${label}» (panel lateral).`, R, { full: false });
    await a.getByRole('button', { name: 'Cerrar vista previa' }).click();
    const dl = a.waitForEvent('download');
    await a.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
    const file = await dl;
    await file.saveAs(join(ROOT, '16-pdf-generados', `${slug}-30-dias-todas.pdf`));
  }
  await a.getByLabel('Sucursal', { exact: true }).selectOption({ label: CENTRO });
  await a.getByRole('radio', { name: /Resumen ejecutivo/ }).click();
  await a.getByRole('button', { name: 'Aplicar filtros' }).click();
  await settle(a);
  await shot(a, '11-reportes', 'ejecutivo-filtro-centro', 'Reporte ejecutivo filtrado por sucursal Centro.', R);
  let dl = a.waitForEvent('download');
  await a.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  await (await dl).saveAs(join(ROOT, '16-pdf-generados', 'ejecutivo-30-dias-centro.pdf'));
  await a.getByLabel('Sucursal', { exact: true }).selectOption({ index: 0 });
  await a.getByLabel('Periodo').selectOption('all');
  await a.getByRole('radio', { name: /Ventas y variantes/ }).click();
  await a.getByRole('button', { name: 'Aplicar filtros' }).click();
  await settle(a);
  dl = a.waitForEvent('download');
  await a.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
  await (await dl).saveAs(join(ROOT, '16-pdf-generados', 'ventas-historial-completo-extenso.pdf'));
  await a.getByLabel('Desde').fill('2020-01-01');
  await a.getByLabel('Hasta').fill('2020-01-31');
  await a.getByRole('button', { name: 'Aplicar filtros' }).click();
  await settle(a);
  await shot(a, '11-reportes', 'periodo-sin-datos', 'Estado vacío: periodo sin movimientos (enero 2020).', R, { full: false });
  functional.push({ id: 'F13', process: 'Generar los cinco tipos de PDF', result: 'PASS', detail: '5 tipos (30 días) + ejecutivo Centro + ventas historial completo descargados desde la interfaz.' });
});

// ---- Administración ----
await step('administracion', a, async () => {
  await go(a, '/organizations');
  await shot(a, '12-administracion', 'empresa-sucursales', 'Empresa y sucursales.', R);
  await go(a, '/roles');
  await shot(a, '12-administracion', 'roles-permisos', 'Roles y permisos.', R);
  // Roles de auditoría (creados aquí; no existían en la demo).
  const roleDefs = [
    { key: 'Consulta', name: 'Consulta DEMO (auditoría)', permissions: ['products.read', 'inventory.read', 'sales.read', 'purchases.read', 'customers.read', 'suppliers.read', 'finance.read', 'reports.read', 'crm.read'] },
    { key: 'Inventario', name: 'Encargado de inventario DEMO (auditoría)', permissions: ['products.read', 'products.create', 'products.update', 'inventory.read', 'inventory.update', 'inventory.transfer', 'purchases.read', 'purchases.receive', 'suppliers.read'] },
  ];
  for (const r of roleDefs) {
    const role = await api(ctx.adminToken!, '/roles', 'POST', { companyId: session.companyId, name: r.name, permissions: r.permissions });
    const pwd = 'Aud-' + randomBytes(12).toString('base64url') + '9a';
    const email = r.key.toLowerCase() + '.auditoria@jafora.invalid';
    const u = await api(ctx.adminToken!, '/users', 'POST', {
      companyId: session.companyId,
      username: r.key.toLowerCase() + '_auditoria',
      email,
      password: pwd,
      firstName: r.key,
      lastName: 'Auditoría',
      roleIds: [(role.data as { _id: string })._id],
    });
    functional.push({ id: 'ROL-' + r.key, process: 'Crear rol y usuario ' + r.key, result: role.status < 300 && u.status < 300 ? 'PASS' : 'FAIL', detail: `Rol HTTP ${role.status}, usuario HTTP ${u.status} (${email}).` });
    ctx.extraAccounts.push({ email, password: pwd, role: r.key });
  }
  await go(a, '/roles');
  await shot(a, '12-administracion', 'roles-con-auditoria', 'Roles después de crear «Consulta» y «Encargado de inventario».', R);
  await go(a, '/users');
  await shot(a, '12-administracion', 'usuarios', 'Usuarios de la empresa (incluye las cuentas de auditoría).', R);
  await go(a, '/operations');
  await shot(a, '13-configuracion', 'compatibilidad-operaciones', 'Ruta de compatibilidad /operations (registro anterior).', R);
  await go(a, '/commercial');
  await shot(a, '13-configuracion', 'compatibilidad-comercial', 'Ruta de compatibilidad /commercial (registro comercial anterior).', R);
});

// ---- Responsive (administrador) ----
await step('responsive', a, async () => {
  const routes = ['/dashboard', '/pos', '/sales', '/catalog', '/stock', '/purchases', '/customers', '/finance', '/reports'];
  for (const [w, h] of [[1920, 1080], [1366, 768], [768, 1024], [390, 844], [360, 800]] as const) {
    await a.setViewportSize({ width: w, height: h });
    for (const route of routes) {
      await go(a, route);
      const overflow = await a.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
      if (overflow) findings.push({ step: `responsive ${route} ${w}`, error: 'Desbordamiento horizontal del documento' });
      await shot(a, '14-responsive/' + w + 'x' + h, route.slice(1), `${route} a ${w}×${h}.`, R, { full: w <= 768 ? 'auto' : false, module: '14-responsive' });
    }
    if (w <= 390) {
      await go(a, '/dashboard');
      await a.getByRole('button', { name: 'Abrir navegación', exact: true }).click();
      await shot(a, '14-responsive/' + w + 'x' + h, 'menu-movil-abierto', 'Menú lateral en teléfono (con selector de sucursal).', R, { full: false, module: '14-responsive' });
      await a.keyboard.press('Escape');
    }
  }
  await a.setViewportSize({ width: 1440, height: 900 });
});

// ---- Cierre de sesión ----
await step('logout', a, async () => {
  await go(a, '/dashboard');
  await a.getByRole('button', { name: /^Cuenta de / }).click();
  await a.getByRole('menuitem', { name: 'Cerrar sesión' }).click();
  await a.waitForURL(/login/);
  await shot(a, '01-autenticacion', 'cierre-de-sesion', 'Tras cerrar sesión vuelve al inicio de sesión.', R, { full: false });
  const r = await api(ctx.adminToken!, '/auth/me');
  functional.push({ id: 'AUTH-LOGOUT', process: 'Revocación de sesión', result: r.status === 401 ? 'PASS' : 'FAIL', detail: `GET /auth/me con el token anterior → HTTP ${r.status}.` });
});
await actx.close();

// ======================= OTROS ROLES =======================
type RoleRun = { acc: Account; label: string; dir: string };
const others: RoleRun[] = [
  { acc: seller, label: 'Vendedor', dir: 'vendedor' },
  ...ctx.extraAccounts.map((x) => ({ acc: x, label: x.role === 'Consulta' ? 'Consulta' : 'Encargado de inventario', dir: x.role === 'Consulta' ? 'consulta' : 'inventario' })),
];
const probes: Array<{ id: string; method: string; path: () => string; body?: () => unknown; perm: string[] }> = [
  { id: 'Ver ventas', method: 'GET', path: () => '/sales?companyId=' + session.companyId, perm: ['sales.read'] },
  { id: 'Registrar venta', method: 'POST', path: () => '/sales', body: () => ({ companyId: session.companyId }), perm: ['sales.create'] },
  { id: 'Ver compras', method: 'GET', path: () => '/purchases?companyId=' + session.companyId, perm: ['purchases.read'] },
  { id: 'Recibir orden de compra', method: 'POST', path: () => '/purchase-orders/' + ctx.orderId + '/receive', body: () => ({ companyId: session.companyId, reason: 'sonda', lines: [{ line: 0, quantity: 1 }], idempotencyKey: 'sonda-' + randomBytes(6).toString('hex') }), perm: ['purchases.receive'] },
  { id: 'Ajustar inventario', method: 'POST', path: () => '/stock/adjustments', body: () => ({}), perm: ['inventory.update'] },
  { id: 'Ver finanzas', method: 'GET', path: () => '/finance?companyId=' + session.companyId, perm: ['finance.read'] },
  { id: 'Registrar movimiento financiero', method: 'POST', path: () => '/finance', body: () => ({}), perm: ['finance.create'] },
  { id: 'Ver usuarios', method: 'GET', path: () => '/users', perm: ['users.read'] },
  { id: 'Crear rol', method: 'POST', path: () => '/roles', body: () => ({ name: 'x' }), perm: ['roles.create'] },
  { id: 'Ver reportes', method: 'GET', path: () => '/reports/summary?companyId=' + session.companyId, perm: ['reports.read'] },
  { id: 'Crear modelo de calzado', method: 'POST', path: () => '/catalog/models', body: () => ({}), perm: ['products.create'] },
];
for (const run of others) {
  await step('rol-' + run.dir, null, async () => {
    const { context, page } = await login(browser, run.acc);
    const tk = await token(page);
    const me = await api(tk, '/auth/me');
    const perms = ((me.data as { roles: Array<{ permissions: string[] }> }).roles ?? []).flatMap((r) => r.permissions);
    const has = (ps: string[]) => perms.includes('*') || ps.some((p) => perms.includes(p));
    const dir = '02-dashboard/' + run.dir;
    await shot(page, dir, 'dashboard', `Inicio del rol ${run.label}.`, run.label);
    const nav = await navLinks(page);
    functional.push({ id: 'NAV-' + run.dir, process: 'Menú del rol ' + run.label, result: 'INFO', detail: nav.join(', ') });
    await shot(page, dir, 'menu-disponible', `Menú disponible para ${run.label}.`, run.label, { full: false });
    for (const pr of probes) {
      const allowed = has(pr.perm);
      // Las operaciones permitidas no se ejecutan como sonda (evita efectos); se registran como «autorizado».
      if (allowed && pr.method !== 'GET') {
        permissions.push({ rol: run.label, operacion: pr.id, ui: '—', api: 'no ejecutado (autorizado)', esperado: 'permitido', coincide: true });
        continue;
      }
      const r = await api(tk, pr.path(), pr.method, pr.body?.());
      const ok = allowed ? r.status < 400 : r.status === 403;
      permissions.push({ rol: run.label, operacion: pr.id, api: r.status, esperado: allowed ? 'permitido' : '403', coincide: ok });
    }
    for (const [route, label] of [['/purchases', 'compras'], ['/finance', 'finanzas'], ['/users', 'usuarios'], ['/pos', 'vender'], ['/stock', 'existencias']] as const) {
      await go(page, route);
      const denied = await page.getByText('No tienes permisos para este módulo.').isVisible().catch(() => false);
      permissions.push({ rol: run.label, operacion: 'Pantalla ' + route, ui: denied ? 'Sin acceso' : 'Visible', api: '—', esperado: '—', coincide: true });
      if (denied || ['/pos', '/stock'].includes(route)) await shot(page, dir, 'ruta-' + label, `${run.label} abre ${route}: ${denied ? 'pantalla «Sin acceso»' : 'pantalla disponible'}.`, run.label, { full: false });
    }
    if (run.dir === 'vendedor') {
      await go(page, '/pos');
      await page.locator('.model-tile').first().click().catch(() => undefined);
      await shot(page, '03-punto-de-venta', 'vendedor-pos', 'POS con el rol Vendedor.', run.label, { full: false });
      await go(page, '/sales');
      await page.getByRole('button', { name: /^Ver venta / }).first().click();
      await shot(page, '04-ventas', 'vendedor-detalle-sin-cancelar', 'Vendedor: detalle de venta sin botones de cancelar/devolver (sin permiso).', run.label, { full: false });
    }
    await context.close();
  });
}

await browser.close();
ensure('00-resumen');
ensure('18-hallazgos');
writeFileSync(join(ROOT, '00-resumen', 'index.json'), JSON.stringify(index, null, 2));
ensure('17-pruebas-funcionales');
writeFileSync(join(ROOT, '17-pruebas-funcionales', 'procesos.json'), JSON.stringify(functional, null, 2));
writeFileSync(join(ROOT, '17-pruebas-funcionales', 'permisos.json'), JSON.stringify(permissions, null, 2));
writeFileSync(join(ROOT, '18-hallazgos', 'errores-de-ejecucion.json'), JSON.stringify(findings, null, 2));
console.log(JSON.stringify({ capturas: index.length, procesos: functional.length, permisos: permissions.length, errores: findings.length }));
for (const f of findings) console.log('ERROR', f.step, '|', f.error);
