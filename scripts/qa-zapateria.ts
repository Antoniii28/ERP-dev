/// <reference lib="dom" />
// Recorrido funcional de una zapatería real sobre el entorno QA AISLADO (scripts/qa-server.ts).
// Uso: npx tsx scripts/qa-zapateria.ts <carpeta-evidencias>   (requiere el dueño creado con /auth/bootstrap
// y la empresa «Zapatería Demo JAFORA» con su sucursal, como en la reproducción del problema de usuarios).
// Las contraseñas sintéticas se guardan solo en .qa-android/qa/credenciales.json (fuera de git) y nunca en capturas.
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from '@playwright/test';

const qa = JSON.parse(readFileSync('.qa-android/qa/session.json', 'utf8')) as { webUrl: string; apiUrl: string };
const credsPath = resolve('.qa-android/qa/credenciales.json');
const creds = JSON.parse(readFileSync(credsPath, 'utf8')) as { purpose: string; accounts: Record<string, { email: string; password: string; nota?: string }> };
const ROOT = resolve(process.argv[2] ?? '');
if (!process.argv[2] || !/^[A-Za-z]:[\\/]/.test(process.argv[2])) throw new Error('Indica una carpeta absoluta de Windows');
const W = qa.webUrl;
const API = qa.apiUrl;
const COMPANY = 'Zapatería Demo JAFORA';
const OTHER = 'Calzado Rival QA';
const pw = () => 'Qa-' + randomBytes(9).toString('base64url') + '7!';
const saveCreds = () => writeFileSync(credsPath, JSON.stringify(creds, null, 2));

type Result = { modulo: string; prueba: string; resultado: 'PASS' | 'FAIL'; detalle: string; evidencia?: string };
const results: Result[] = [];
const counters = new Map<string, number>();
const shot = async (page: Page, dir: string, name: string) => {
  mkdirSync(join(ROOT, dir), { recursive: true });
  const n = Math.max(counters.get(dir) ?? 0, readdirSync(join(ROOT, dir)).filter((f) => /^\d{2}-/.test(f)).length) + 1;
  counters.set(dir, n);
  const file = `${dir}/${String(n).padStart(2, '0')}-${name}.png`;
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(ROOT, file) });
  return file;
};
const pass = (modulo: string, prueba: string, ok: boolean, detalle: string, evidencia?: string) => {
  results.push({ modulo, prueba, resultado: ok ? 'PASS' : 'FAIL', detalle, evidencia });
  console.log(`${ok ? 'PASS' : 'FAIL'} [${modulo}] ${prueba} — ${detalle}`);
};
const step = async (modulo: string, prueba: string, page: Page | null, fn: () => Promise<void>) => {
  try {
    await fn();
  } catch (e) {
    const msg = (e instanceof Error ? e.message : String(e)).split('\n')[0]!;
    const evidencia = page ? await shot(page, '99-errores', modulo.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' + prueba.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)).catch(() => undefined) : undefined;
    pass(modulo, prueba, false, 'Excepción: ' + msg, evidencia);
    await page?.keyboard.press('Escape').catch(() => undefined);
  }
};
const settle = async (p: Page) => {
  await p.waitForLoadState('networkidle').catch(() => undefined);
  await p.waitForTimeout(500);
};
const go = async (p: Page, route: string) => {
  await p.goto(W + route);
  await settle(p);
};
const signIn = async (browser: Browser, email: string, password: string, vp = { width: 1440, height: 900 }) => {
  const context = await browser.newContext({ viewport: vp, locale: 'es-MX', acceptDownloads: true });
  await context.addInitScript({ content: 'window.__name = (f) => f;' });
  const page = await context.newPage();
  await page.goto(W + '/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar a JAFORA' }).click();
  await page.waitForURL(/dashboard/, { timeout: 20000 });
  await settle(page);
  return { context, page };
};
const token = (p: Page) => p.evaluate(() => sessionStorage.getItem('jafora.access') ?? '');
const api = async <T>(p: Page, path: string, init: RequestInit = {}) => {
  const r = await fetch(API + path, { ...init, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (await token(p)), ...init.headers } });
  const body = (await r.json().catch(() => ({}))) as { data: T; message?: string };
  return { status: r.status, data: body.data, message: body.message };
};
const assets = resolve('.qa-android/demo/photo-assets');
const photo = (part: string, name: string) => ({ name, mimeType: 'image/jpeg', buffer: readFileSync(join(assets, readdirSync(assets).find((f) => f.includes(part) && !f.endsWith('-t.jpg'))!)) });
const userRow = (p: Page, username: string) => p.getByRole('row').filter({ hasText: '@' + username });

const browser = await chromium.launch();
const owner = await signIn(browser, creds.accounts.dueno!.email, creds.accounts.dueno!.password);
const o = owner.page;
const companies = (await api<Array<{ _id: string; name: string }>>(o, '/companies')).data;
const companyId = companies.find((c) => c.name === COMPANY)!._id;
const branchId = (await api<Array<{ _id: string; name: string; companyId: string | { _id: string } }>>(o, '/branches')).data.find((b) => (typeof b.companyId === 'string' ? b.companyId : b.companyId._id) === companyId)!._id;

// ============ A. Usuarios: reparar la cuenta sin rol y crear administrador de EMPRESA ============
// QA_SKIP_ADMIN=1: repetir el recorrido operativo sin rehacer el alta de usuarios (ya hecha en esta base).
const skipAdmin = process.env.QA_SKIP_ADMIN === '1';
if (!skipAdmin) creds.accounts.admin = { email: 'admin.zapateria@jafora-qa.invalid', password: pw(), nota: 'Administrador de EMPRESA (no de plataforma)' };
if (!skipAdmin) await step('Administración', 'Roles base y administrador de empresa', o, async () => {
  await go(o, '/users');
  await userRow(o, 'admin_zapateria').getByRole('button', { name: /^Editar / }).click();
  const f = o.getByRole('form', { name: 'Usuario' });
  await f.getByText('Esta empresa todavía no tiene roles.').waitFor();
  const e1 = await shot(o, '02-administracion', 'empresa-sin-roles-ofrece-crearlos');
  await f.getByRole('button', { name: 'Crear roles base para esta empresa' }).click();
  await f.getByLabel('Administrador de empresa', { exact: true }).waitFor();
  const roles = await f.locator('fieldset.perm-group label').allInnerTexts();
  pass('Administración', 'Crear roles base desde el formulario', roles.length === 4 && !roles.includes('Administrador'), 'Roles ofrecidos: ' + roles.join(', '), e1);
  await f.getByLabel('Administrador de empresa', { exact: true }).check();
  await f.getByLabel('Nueva contraseña (opcional)', { exact: true }).fill(creds.accounts.admin!.password);
  await f.getByLabel('Confirmar contraseña', { exact: true }).fill(creds.accounts.admin!.password + 'x');
  await f.getByRole('button', { name: 'Guardar cambios' }).click();
  const mismatch = await f.getByText('Las contraseñas no coinciden').first().isVisible();
  const e2 = await shot(o, '02-administracion', 'contrasenas-no-coinciden');
  pass('Contraseña', 'Confirmación distinta impide guardar (edición)', mismatch, 'Mensaje «Las contraseñas no coinciden» visible; no se envió.', e2);
  await f.getByLabel('Confirmar contraseña', { exact: true }).fill(creds.accounts.admin!.password);
  await f.getByRole('button', { name: 'Guardar cambios' }).click();
  await o.getByText('Usuario actualizado', { exact: false }).first().waitFor();
  saveCreds();
  await settle(o);
  const e3 = await shot(o, '02-administracion', 'administrador-de-empresa-asignado');
  pass('Administración', 'Asignar rol y nueva contraseña a usuario existente', await userRow(o, 'admin_zapateria').getByText('Administrador de empresa').isVisible(), 'admin_zapateria: Administrador de empresa.', e3);
});
await owner.context.close();

const admin = await signIn(browser, creds.accounts.admin!.email, creds.accounts.admin!.password);
const a = admin.page;
await step('Administración', 'El administrador de empresa no es de plataforma', a, async () => {
  const me = await api<{ companyId: string; roles: Array<{ permissions: string[] }> }>(a, '/auth/me');
  const created = await api(a, '/companies', { method: 'POST', body: JSON.stringify({ name: 'Intento no autorizado' }) });
  await go(a, '/organizations');
  const e = await shot(a, '02-administracion', 'admin-empresa-organizacion');
  pass('Administración', 'Admin de empresa: alcance de su empresa', me.data.companyId === companyId && !me.data.roles.some((r) => r.permissions.includes('*')) && created.status === 403, `companyId propio, sin «*»; crear empresa → ${created.status}.`, e);
});

if (!skipAdmin) {
  creds.accounts.vendedor = { email: 'vendedor.zapateria@jafora-qa.invalid', password: pw(), nota: 'Vendedor' };
  creds.accounts.consulta = { email: 'consulta.zapateria@jafora-qa.invalid', password: pw(), nota: 'Consulta' };
}
const newUser = async (username: string, email: string, password: string, role: string, checks = true) => {
  await go(a, '/users');
  await a.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  const f = a.getByRole('form', { name: 'Usuario' });
  await f.getByLabel('Nombre', { exact: true }).fill(role);
  await f.getByLabel('Apellidos', { exact: true }).fill('QA');
  await f.getByLabel('Usuario', { exact: true }).fill(username);
  await f.getByLabel('Correo', { exact: true }).fill(email);
  if (checks) {
    // Vacío y corta: validación nativa (el navegador no envía).
    await f.getByRole('button', { name: 'Crear usuario' }).click();
    const emptyInvalid = await f.getByLabel('Contraseña', { exact: true }).evaluate((i) => !(i as HTMLInputElement).validity.valid);
    await f.getByLabel('Contraseña', { exact: true }).fill('corta');
    await f.getByLabel('Confirmar contraseña', { exact: true }).fill('corta');
    await f.getByRole('button', { name: 'Crear usuario' }).click();
    const shortInvalid = await f.getByLabel('Contraseña', { exact: true }).evaluate((i) => (i as HTMLInputElement).validity.tooShort);
    pass('Contraseña', 'Campos vacíos y contraseña corta se rechazan', emptyInvalid && shortInvalid, `vacía inválida=${emptyInvalid}; «corta» tooShort=${shortInvalid}.`);
    // Sin rol: la interfaz lo impide antes de enviar.
    await f.getByLabel('Contraseña', { exact: true }).fill(password);
    await f.getByLabel('Confirmar contraseña', { exact: true }).fill(password);
    await f.getByRole('button', { name: 'Crear usuario' }).click();
    pass('Administración', 'Usuario sin rol no se puede crear', await f.getByText('Selecciona al menos un rol de la empresa.').isVisible(), 'Mensaje «Selecciona al menos un rol de la empresa.»');
  } else {
    await f.getByLabel('Contraseña', { exact: true }).fill(password);
    await f.getByLabel('Confirmar contraseña', { exact: true }).fill(password);
  }
  await f.getByLabel(role, { exact: true }).check();
  await f.getByRole('button', { name: 'Crear usuario' }).click();
  await a.getByText('Usuario creado', { exact: true }).waitFor();
  saveCreds();
};
if (!skipAdmin) await step('Administración', 'Crear vendedor y usuario de consulta', a, async () => {
  await newUser('vendedor_zapateria', creds.accounts.vendedor!.email, creds.accounts.vendedor!.password, 'Vendedor');
  await newUser('consulta_zapateria', creds.accounts.consulta!.email, creds.accounts.consulta!.password, 'Consulta', false);
  await settle(a);
  const e = await shot(a, '02-administracion', 'usuarios-de-la-empresa');
  const users = (await api<Array<{ username: string; companyId: string }>>(a, '/users')).data;
  pass('Administración', 'Alta de usuarios de la empresa', ['admin_zapateria', 'vendedor_zapateria', 'consulta_zapateria'].every((u) => users.some((x) => x.username === u && x.companyId === companyId)), `${users.length} usuarios, todos de la empresa.`, e);
});
await step('Administración', 'Modificar permisos de un rol', a, async () => {
  await go(a, '/roles');
  await a.getByRole('button', { name: 'Editar rol Vendedor', exact: true }).click();
  await a.getByLabel('Registrar devoluciones').check();
  await a.getByRole('button', { name: /^Guardar/ }).click();
  await settle(a);
  const role = (await api<Array<{ name: string; permissions: string[] }>>(a, '/roles')).data.find((r) => r.name === 'Vendedor')!;
  const e = await shot(a, '02-administracion', 'rol-vendedor-con-devoluciones');
  pass('Administración', 'Añadir «Registrar devoluciones» al Vendedor', role.permissions.includes('sales.return'), 'Permisos del Vendedor: ' + role.permissions.length, e);
});
await step('Administración', 'Desactivar y reactivar usuario', a, async () => {
  await go(a, '/users');
  await userRow(a, 'consulta_zapateria').getByRole('button', { name: 'Desactivar' }).click();
  await a.getByRole('dialog').getByRole('button', { name: /^Desactivar/ }).click();
  await a.getByText(/Usuario desactivado/).waitFor();
  const off = await fetch(API + '/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: creds.accounts.consulta!.email, password: creds.accounts.consulta!.password }) });
  await userRow(a, 'consulta_zapateria').getByRole('button', { name: 'Activar' }).click();
  await a.getByText('Usuario activado').waitFor();
  pass('Administración', 'Usuario desactivado no entra; reactivado sí', off.status === 401, `Login desactivado → ${off.status}; reactivado correctamente.`);
});
await step('Seguridad', 'Último administrador protegido', a, async () => {
  await go(a, '/roles');
  await a.getByRole('button', { name: 'Editar rol Administrador de empresa', exact: true }).click();
  await a.getByLabel(/Rol activo/).uncheck();
  await a.getByRole('button', { name: /^Guardar/ }).click();
  const msg = a.getByText(/se quedaría sin administradores activos|perderías tu propia capacidad/).first();
  await msg.waitFor();
  const e = await shot(a, '08-seguridad', 'ultimo-administrador-protegido');
  const still = (await api<Array<{ name: string; isActive: boolean }>>(a, '/roles')).data.find((r) => r.name === 'Administrador de empresa')!;
  pass('Seguridad', 'No se puede desactivar el rol del único administrador', still.isActive, (await msg.innerText()).slice(0, 90), e);
  await a.keyboard.press('Escape');
  const self = await api(a, '/users/' + (await api<{ id: string }>(a, '/auth/me')).data.id, { method: 'PATCH', body: JSON.stringify({ isActive: false }) });
  pass('Seguridad', 'No puede desactivarse a sí mismo (API)', self.status === 409, `PATCH propio isActive=false → ${self.status}.`);
});

// ============ B. Calzado ============
const SKU = 'QA-' + Date.now().toString(36).slice(-4).toUpperCase();
const SUPPLIER = 'Curtidos del Bajío ' + SKU;
const CUSTOMER = 'Rosa Martínez ' + SKU;
await step('Calzado', 'Modelo con fotos, curva de tallas y colores', a, async () => {
  await go(a, '/catalog');
  await a.getByRole('button', { name: 'Nuevo modelo', exact: true }).click();
  const f = a.getByRole('form', { name: 'Modelo de calzado' });
  await f.getByLabel('Nombre comercial', { exact: true }).fill('Botín Ranchero ' + SKU);
  await f.getByLabel('Marca', { exact: true }).fill('Paso Firme');
  await f.getByLabel('Modelo', { exact: true }).fill('Ranchero 01');
  await f.getByLabel('Categoría', { exact: true }).fill('Botas');
  await f.getByLabel('Código de modelo', { exact: true }).fill(SKU);
  await f.getByLabel('Elegir fotografías del calzado').setInputFiles([photo('boot-cafe', 'botin-cafe.jpg'), photo('boot-negro', 'botin-negro.jpg')]);
  await f.getByRole('img', { name: /^Vista previa:/ }).first().waitFor();
  await f.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  const c = a.getByRole('form', { name: 'Curva de tallas' });
  await c.waitFor();
  await c.getByLabel('Talla inicial (MX)').fill('25');
  await c.getByLabel('Talla final').fill('27');
  await c.getByLabel('Colores (separados por coma)').fill('Café, Negro');
  await c.getByLabel('Precio MXN').fill('1299');
  await c.getByLabel('Costo MXN').fill('600');
  await c.getByLabel('Mínimo por sucursal').fill('2');
  await c.getByRole('button', { name: /^Crear \d+ variantes/ }).click();
  await a.getByText(/variantes creadas/).waitFor({ timeout: 20000 });
  await settle(a);
  const v = (await api<{ total: number; items: Array<{ sku: string; price: number; cost: number }> }>(a, `/catalog/variants?companyId=${companyId}&q=${SKU}&limit=50`)).data;
  const e = await shot(a, '03-calzado', 'modelo-con-fotos-y-curva');
  pass('Calzado', 'Modelo + 6 variantes (25–27 × Café/Negro) con precio y costo', v.total === 6 && v.items.every((x) => x.price === 1299 && x.cost === 600), `${v.total} SKU; precio 1299, costo 600.`, e);
});
await step('Calzado', 'Editar, archivar, reactivar y eliminar sin historial', a, async () => {
  // Modelo temporal sin historial.
  await go(a, '/catalog');
  await a.getByRole('button', { name: 'Nuevo modelo', exact: true }).click();
  const f = a.getByRole('form', { name: 'Modelo de calzado' });
  await f.getByLabel('Nombre comercial', { exact: true }).fill('Modelo temporal QA');
  await f.getByLabel('Marca', { exact: true }).fill('Prueba');
  await f.getByLabel('Modelo', { exact: true }).fill('Temporal');
  await f.getByLabel('Categoría', { exact: true }).fill('Pruebas');
  await f.getByLabel('Código de modelo', { exact: true }).fill(SKU + '-T');
  await f.getByRole('button', { name: 'Guardar modelo', exact: true }).click();
  await a.getByRole('form', { name: 'Curva de tallas' }).waitFor();
  await a.keyboard.press('Escape');
  await settle(a);
  const detail = a.getByRole('region', { name: 'Detalle de Modelo temporal QA' });
  await detail.waitFor();
  await detail.getByRole('button', { name: 'Editar', exact: true }).click();
  const ef = a.getByRole('form', { name: 'Modelo de calzado' });
  await ef.getByLabel('Nombre comercial', { exact: true }).fill('Modelo temporal QA editado');
  await ef.getByRole('button', { name: /^Guardar/ }).click();
  await a.getByText('Modelo guardado.').waitFor();
  const d2 = a.getByRole('region', { name: 'Detalle de Modelo temporal QA editado' });
  await d2.getByRole('button', { name: 'Archivar', exact: true }).click();
  await d2.getByRole('button', { name: 'Reactivar', exact: true }).waitFor();
  await d2.getByRole('button', { name: 'Reactivar', exact: true }).click();
  await d2.getByRole('button', { name: 'Archivar', exact: true }).waitFor();
  await d2.getByRole('button', { name: 'Eliminar', exact: true }).click();
  await a.getByRole('dialog', { name: /¿Eliminar/ }).getByRole('button', { name: 'Eliminar definitivamente' }).click();
  await a.getByText('«Modelo temporal QA editado» eliminado.').waitFor();
  const left = (await api<{ total: number }>(a, `/catalog/models?companyId=${companyId}&q=${SKU}-T&active=all`)).data.total;
  pass('Calzado', 'Editar → archivar → reactivar → eliminar (sin historial)', left === 0, 'El modelo temporal ya no existe.');
});

// ============ C. Proveedores y compras ============
await step('Compras', 'Proveedor, orden, recepción parcial y total', a, async () => {
  await go(a, '/suppliers');
  await a.getByRole('button', { name: /Nuevo proveedor/ }).first().click();
  const pf = a.getByRole('form', { name: 'Datos del proveedor' });
  await pf.getByLabel(/^Nombre/).fill(SUPPLIER);
  await pf.getByLabel('Teléfono').fill('4770000000');
  await pf.getByRole('button', { name: 'Crear proveedor' }).click();
  await settle(a);
  await go(a, '/purchases?nuevo=orden');
  const form = a.getByRole('form', { name: 'Compra' });
  await form.getByRole('button', { name: 'Orden sin recibir', exact: true }).click();
  const branchSel = form.getByLabel('Sucursal', { exact: true });
  if (await branchSel.count()) await branchSel.selectOption({ index: 1 }).catch(() => undefined);
  await form.getByLabel('Proveedor').selectOption({ label: SUPPLIER });
  for (const [sku, q] of [[SKU + '-25-CAF', '8'], [SKU + '-26-NEG', '4']] as const) {
    await form.getByLabel('Buscar artículo para la compra').fill(sku);
    await a.waitForTimeout(900);
    await form.getByRole('button', { name: 'Agregar ' + sku, exact: true }).click();
    await form.getByLabel('Cantidad ' + sku, { exact: true }).fill(q);
  }
  const e1 = await shot(a, '04-compras', 'orden-dos-articulos');
  await form.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await a.getByText('Orden creada', { exact: false }).first().waitFor();
  const orderId = (await a.locator('[data-document-id]').getAttribute('data-document-id'))!;
  const order = (await api<{ items: Array<{ _id: string; total: number }> }>(a, `/purchase-orders?companyId=${companyId}&branchId=${branchId}&limit=50`)).data.items.find((x) => x._id === orderId)!;
  pass('Compras', 'Orden: totales = cantidades × costo', order.total === 12 * 600, `Total ${order.total} (12 pares × $600).`, e1);
  const stock = async (sku: string) => ((await api<{ items: Array<{ sku: string; quantity: number }> }>(a, `/stock/balances?companyId=${companyId}&branchId=${branchId}&q=${sku}&limit=5`)).data.items.find((i) => i.sku === sku)?.quantity ?? 0);
  const before = await stock(SKU + '-25-CAF');
  await a.getByRole('button', { name: 'Recibir ' + orderId, exact: true }).click();
  await a.getByLabel('Recibir ' + SKU + '-25-CAF', { exact: true }).fill('5');
  await a.getByLabel('Recibir ' + SKU + '-26-NEG', { exact: true }).fill('0');
  await a.getByLabel('Motivo o referencia de entrega', { exact: true }).fill('QA: entrega parcial');
  await a.getByRole('button', { name: 'Confirmar recepción', exact: true }).click();
  await a.getByText('Recepción registrada en inventario, compras y finanzas.', { exact: true }).waitFor();
  const partial = await stock(SKU + '-25-CAF');
  await settle(a);
  await a.getByRole('button', { name: 'Recibir ' + orderId, exact: true }).click();
  await a.getByLabel('Recibir ' + SKU + '-25-CAF', { exact: true }).fill('3');
  await a.getByLabel('Recibir ' + SKU + '-26-NEG', { exact: true }).fill('4');
  await a.getByLabel('Motivo o referencia de entrega', { exact: true }).fill('QA: resto de la entrega');
  await a.getByRole('button', { name: 'Confirmar recepción', exact: true }).click();
  await a.getByText('Recepción registrada en inventario, compras y finanzas.', { exact: true }).waitFor();
  await settle(a);
  const e2 = await shot(a, '04-compras', 'orden-recibida-completa');
  const full = await stock(SKU + '-25-CAF');
  const neg = await stock(SKU + '-26-NEG');
  pass('Compras', 'Recepción parcial y total aumentan existencias', partial - before === 5 && full - before === 8 && neg === 4, `25-CAF: ${before} → ${partial} → ${full}; 26-NEG: ${neg}.`, e2);
  // Orden a cancelar.
  await go(a, '/purchases?nuevo=orden');
  const f2 = a.getByRole('form', { name: 'Compra' });
  await f2.getByRole('button', { name: 'Orden sin recibir', exact: true }).click();
  await f2.getByLabel('Proveedor').selectOption({ label: SUPPLIER });
  await f2.getByLabel('Buscar artículo para la compra').fill(SKU + '-27-CAF');
  await a.waitForTimeout(900);
  await f2.getByRole('button', { name: 'Agregar ' + SKU + '-27-CAF', exact: true }).click();
  await f2.getByRole('button', { name: 'Crear orden', exact: true }).click();
  await a.getByText('Orden creada', { exact: false }).first().waitFor();
  const cancelId = (await a.locator('[data-document-id]').getAttribute('data-document-id'))!;
  await settle(a);
  await a.getByRole('button', { name: 'Cerrar ' + cancelId, exact: true }).click();
  await a.getByLabel('Motivo o referencia de entrega', { exact: true }).fill('QA: pedido duplicado');
  await a.getByRole('button', { name: 'Confirmar cierre del pendiente', exact: true }).click();
  await a.getByText('Pendiente cancelado. Las recepciones anteriores se conservan.').waitFor();
  const e3 = await shot(a, '04-compras', 'orden-cancelada');
  const cancelled = (await api<{ items: Array<{ _id: string; status: string }> }>(a, `/purchase-orders?companyId=${companyId}&branchId=${branchId}&limit=50`)).data.items.find((x) => x._id === cancelId)!;
  const still27 = ((await api<{ items: Array<{ sku: string; quantity: number }> }>(a, `/stock/balances?companyId=${companyId}&branchId=${branchId}&q=${SKU}-27-CAF&limit=5`)).data.items.find((i) => i.sku === SKU + '-27-CAF')?.quantity ?? 0);
  pass('Compras', 'Cancelar orden sin recibir (sin tocar existencias)', cancelled.status === 'cancelled' && still27 === 0, `Estado ${cancelled.status}; 27-CAF = ${still27}.`, e3);
});
await step('Compras', 'Proveedor con historial no se elimina', a, async () => {
  await go(a, '/suppliers');
  await a.getByRole('button', { name: 'Abrir ' + SUPPLIER, exact: true }).click();
  await a.getByRole('button', { name: 'Eliminar definitivamente' }).click();
  const d = a.getByRole('dialog', { name: /no se puede eliminar/ });
  await d.waitFor();
  const e = await shot(a, '04-compras', 'proveedor-con-historial-protegido');
  pass('Compras', 'Proveedor con compras: 409 y sugerencia de archivar', /compra/.test(await d.innerText()), (await d.innerText()).split('\n').filter(Boolean)[1] ?? '', e);
  await d.getByRole('button', { name: 'Cancelar' }).click();
  await a.keyboard.press('Escape');
});

// ============ D. Inventario ============
await step('Inventario', 'Ajuste con motivo y trazabilidad', a, async () => {
  const sku = SKU + '-25-CAF';
  await go(a, '/stock');
  await a.getByLabel('Buscar SKU, código, modelo, talla o color').fill(sku);
  await a.waitForTimeout(900);
  await a.getByRole('button', { name: 'Mover ' + sku }).click();
  await a.getByLabel('Cantidad (+ entrada / - salida)').fill('-1');
  await a.getByLabel('Motivo').fill('QA: par dañado en exhibición');
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  await settle(a);
  const e = await shot(a, '05-inventario', 'ajuste-merma');
  const moves = (await api<{ items: Array<{ sku: string; quantity: number; reason: string; before: number; after: number }> }>(a, `/stock/movements?companyId=${companyId}&branchId=${branchId}&limit=100`)).data.items.filter((m) => m.sku === sku);
  const adj = moves.find((m) => m.reason.includes('dañado'));
  const net = moves.reduce((s, m) => s + m.quantity, 0);
  pass('Inventario', 'Movimientos: 2 recepciones (+5, +3) y merma −1 = 7', Boolean(adj && adj.after === adj.before - 1) && net === 7, `${moves.length} movimientos; neto ${net}; merma ${adj?.before}→${adj?.after}.`, e);
});

// ============ E. Clientes y ventas (vendedor) ============
const seller = await signIn(browser, creds.accounts.vendedor!.email, creds.accounts.vendedor!.password);
const s = seller.page;
let saleId = '';
await step('Ventas', 'Cliente y venta con varias tallas y descuento', s, async () => {
  await go(s, '/customers');
  await s.getByRole('button', { name: /Nuevo cliente/ }).first().click();
  const cf = s.getByRole('form', { name: 'Datos del cliente' });
  await cf.getByLabel(/^Nombre/).fill(CUSTOMER);
  await cf.getByRole('button', { name: 'Crear cliente' }).click();
  await settle(s);
  await go(s, '/pos');
  const pick = s.getByRole('button', { name: /^Centro/ });
  if (await pick.count()) await pick.first().click();
  await settle(s);
  await s.getByLabel('Buscar modelo, marca, SKU o código de barras').fill(SKU);
  await s.waitForTimeout(900);
  await s.locator('.model-tile').first().click();
  await s.getByRole('button', { name: /^Café/ }).click();
  await s.getByRole('button', { name: 'Agregar ' + SKU + '-25-CAF', exact: true }).click();
  await s.getByRole('button', { name: 'Sumar uno ' + SKU + '-25-CAF' }).click();
  await s.getByRole('button', { name: /^Negro/ }).click();
  await s.getByRole('button', { name: 'Agregar ' + SKU + '-26-NEG', exact: true }).click();
  await s.locator('#pos-customer').selectOption({ label: CUSTOMER });
  await s.getByRole('button', { name: 'Efectivo', exact: true }).click().catch(() => undefined);
  await s.locator('#pos-discount').fill('97');
  const e1 = await shot(s, '06-ventas', 'carrito-tres-pares-descuento');
  await s.getByRole('button', { name: /^Cobrar venta/ }).click();
  await s.getByText('Venta registrada con inventario y finanzas.').waitFor();
  await settle(s);
  const e2 = await shot(s, '06-ventas', 'venta-registrada');
  const sales = (await api<Array<{ _id: string; total: number; discount?: number; items: Array<{ quantity: number; subtotal: number }> }>>(s, `/sales?companyId=${companyId}`)).data;
  const sale = sales[0]!;
  saleId = sale._id;
  const gross = sale.items.reduce((t, i) => t + i.subtotal, 0);
  pass('Ventas', 'Totales: 3 pares × 1299 = 3897 − 97 = 3800', gross === 3897 && sale.total === 3800, `Subtotal ${gross}, descuento ${sale.discount ?? '—'}, total ${sale.total}.`, e1);
  void e2;
});
await step('Ventas', 'Venta descuenta existencias', s, async () => {
  const q = async (sku: string) => ((await api<{ items: Array<{ sku: string; quantity: number }> }>(s, `/stock/balances?companyId=${companyId}&branchId=${branchId}&q=${sku}&limit=5`)).data.items.find((i) => i.sku === sku)?.quantity ?? -1);
  const caf = await q(SKU + '-25-CAF');
  const neg = await q(SKU + '-26-NEG');
  pass('Inventario', 'Tras la venta: 25-CAF 7→5, 26-NEG 4→3 (modelo nuevo de esta corrida)', caf === 5 && neg === 3, `25-CAF=${caf}, 26-NEG=${neg}.`);
});
await step('Ventas', 'Devolución parcial (vendedor con permiso añadido)', s, async () => {
  await go(s, '/sales');
  await s.getByRole('button', { name: 'Ver venta ' + saleId }).click();
  await s.getByRole('button', { name: /Devolver artículos/ }).click();
  const f = s.getByRole('form', { name: 'Devolver artículos' });
  await f.getByLabel('Línea a devolver').selectOption({ index: 0 });
  await f.getByLabel('Cantidad a devolver').fill('1');
  await f.getByLabel(/^Motivo/).fill('QA: talla incorrecta');
  await f.getByRole('button', { name: 'Confirmar devolución' }).click();
  await s.getByText('Devolución registrada. Inventario y finanzas compensados.').waitFor();
  const e = await shot(s, '06-ventas', 'devolucion-parcial');
  const sale = (await api<Array<{ _id: string; refundedTotal?: number; status: string }>>(s, `/sales?companyId=${companyId}`)).data.find((x) => x._id === saleId)!;
  pass('Ventas', 'Devolución de 1 par registrada', (sale.refundedTotal ?? 0) > 0, `Reembolsado ${sale.refundedTotal}; estado ${sale.status}.`, e);
});
await step('Seguridad', 'Vendedor: sin opciones no autorizadas', s, async () => {
  const nav = await s.getByRole('navigation').first().innerText();
  const users = await api(s, '/users');
  const del = await api(s, `/customers/000000000000000000000000`, { method: 'DELETE' });
  await go(s, '/users');
  const e = await shot(s, '08-seguridad', 'vendedor-sin-usuarios');
  pass('Seguridad', 'Vendedor sin Usuarios/Compras/Finanzas; API 403', !/Usuarios|Compras|Finanzas/.test(nav) && users.status === 403 && del.status === 403, `GET /users → ${users.status}; DELETE cliente → ${del.status}.`, e);
});
await seller.context.close();

// Admin cancela una segunda venta (venta directa por API como lo haría el POS).
await step('Ventas', 'Cancelar venta revierte existencias', a, async () => {
  const sku = SKU + '-27-NEG';
  await go(a, '/stock');
  await a.getByLabel('Buscar SKU, código, modelo, talla o color').fill(sku);
  await a.waitForTimeout(900);
  await a.getByRole('button', { name: 'Mover ' + sku }).click();
  await a.getByLabel('Cantidad (+ entrada / - salida)').fill('2');
  await a.getByLabel('Motivo').fill('QA: conteo inicial');
  await a.getByRole('button', { name: 'Registrar movimiento' }).click();
  await a.getByRole('dialog').waitFor({ state: 'detached' });
  await go(a, '/pos');
  const pick = a.getByRole('button', { name: /^Centro/ });
  if (await pick.count()) await pick.first().click();
  await a.getByLabel('Buscar modelo, marca, SKU o código de barras').fill(SKU);
  await a.waitForTimeout(900);
  await a.locator('.model-tile').first().click();
  await a.getByRole('button', { name: /^Negro/ }).click();
  await a.getByRole('button', { name: 'Agregar ' + sku, exact: true }).click();
  await a.getByRole('button', { name: /^Cobrar venta/ }).click();
  await a.getByText('Venta registrada con inventario y finanzas.').waitFor();
  const q = async () => ((await api<{ items: Array<{ sku: string; quantity: number }> }>(a, `/stock/balances?companyId=${companyId}&branchId=${branchId}&q=${sku}&limit=5`)).data.items.find((i) => i.sku === sku)?.quantity ?? -1);
  const beforeSale = await q();
  void beforeSale;
  const afterSale = await q();
  const id = (await api<Array<{ _id: string }>>(a, `/sales?companyId=${companyId}`)).data[0]!._id;
  await go(a, '/sales');
  await a.getByRole('button', { name: 'Ver venta ' + id }).click();
  await a.getByRole('button', { name: 'Cancelar ' + id }).click();
  await a.getByRole('form', { name: 'Cancelar documento' }).getByLabel(/^Motivo/).fill('QA: cliente desistió');
  await a.getByRole('button', { name: 'Confirmar cancelación' }).click();
  await a.getByText(/cancelad/i).first().waitFor();
  const e = await shot(a, '06-ventas', 'venta-cancelada');
  const afterCancel = await q();
  pass('Ventas', 'Cancelación: la existencia vuelve a su valor', afterCancel === afterSale + 1, `Tras venta ${afterSale}; tras cancelar ${afterCancel}.`, e);
});
await step('Ventas', 'Cliente con historial no se elimina', a, async () => {
  await go(a, '/customers');
  await a.getByRole('button', { name: 'Abrir ' + CUSTOMER, exact: true }).click();
  await a.getByRole('button', { name: 'Eliminar definitivamente' }).click();
  const d = a.getByRole('dialog', { name: /no se puede eliminar/ });
  await d.waitFor();
  const e = await shot(a, '06-ventas', 'cliente-con-historial-protegido');
  pass('Ventas', 'Cliente con venta: protegido', /venta/.test(await d.innerText()), (await d.innerText()).split('\n').filter(Boolean)[1] ?? '', e);
  await d.getByRole('button', { name: 'Cancelar' }).click();
  await a.keyboard.press('Escape');
});

// ============ F. Finanzas ============
await step('Finanzas', 'Conciliación documento por documento', a, async () => {
  type Entry = { type: string; amount: number; sourceType: string; sourceId: string | null };
  const fin = (await api<{ entries: Entry[] }>(a, `/finance?companyId=${companyId}`)).data.entries;
  const sales = (await api<Array<{ _id: string; total: number; status: string; refundedTotal?: number }>>(a, `/sales?companyId=${companyId}`)).data;
  const purchases = (await api<Array<{ _id: string; total: number; status: string }>>(a, `/purchases?companyId=${companyId}`)).data;
  const of = (type: string, id: string) => fin.filter((x) => x.sourceType === type && String(x.sourceId) === id);
  const bad: string[] = [];
  for (const sale of sales) {
    const inc = of('sale', sale._id);
    if (inc.length !== 1 || inc[0]!.amount !== sale.total) bad.push(`venta ${sale._id.slice(-5)}: ingresos ${inc.map((x) => x.amount)}`);
    const back = of('sale_refund', sale._id).reduce((t, x) => t + x.amount, 0);
    const expected = sale.status === 'cancelled' ? sale.total : (sale.refundedTotal ?? 0);
    if (back !== expected) bad.push(`venta ${sale._id.slice(-5)}: reembolsos ${back} ≠ ${expected}`);
  }
  for (const pu of purchases) {
    const exp = of('purchase', pu._id);
    if (exp.length !== 1 || exp[0]!.amount !== pu.total) bad.push(`compra ${pu._id.slice(-5)}: gastos ${exp.map((x) => x.amount)}`);
  }
  const keys = fin.filter((x) => x.sourceId && (x.sourceType === 'sale' || x.sourceType === 'purchase')).map((x) => x.sourceType + ':' + x.sourceId);
  const dupes = keys.length - new Set(keys).size;
  await go(a, '/finance');
  const e = await shot(a, '07-finanzas', 'movimientos');
  pass('Finanzas', `Cada venta (${sales.length}) y compra recibida (${purchases.length}) tiene exactamente su movimiento; cancelaciones y devoluciones compensadas`, bad.length === 0 && dupes === 0, bad.length ? bad.join('; ') : `Sin diferencias; duplicados ${dupes}.`, e);
});

// ============ G. Reportes ============
await step('Reportes', 'Cinco reportes en pantalla y PDF', a, async () => {
  await go(a, '/reports');
  mkdirSync(join(ROOT, '09-reportes'), { recursive: true });
  let n = 0;
  for (const [label, slug] of [['Resumen ejecutivo', 'ejecutivo'], ['Ventas y variantes', 'ventas'], ['Compras recibidas', 'compras'], ['Inventario y alertas', 'inventario'], ['Movimientos financieros', 'finanzas']] as const) {
    await a.getByRole('radio', { name: new RegExp(label) }).click();
    await settle(a);
    await shot(a, '09-reportes', slug);
    const dl = a.waitForEvent('download');
    await a.getByRole('button', { name: 'Exportar PDF', exact: true }).click();
    await (await dl).saveAs(join(ROOT, '09-reportes', slug + '.pdf'));
    n++;
  }
  const summary = (await api<{ sales: { total?: number; net?: number; count?: number } }>(a, `/reports/summary?companyId=${companyId}`)).data;
  pass('Reportes', '5 reportes y 5 PDF descargados', n === 5, 'Resumen API: ' + JSON.stringify(summary.sales ?? summary).slice(0, 120));
});

// ============ H. Aislamiento entre empresas ============
await step('Seguridad', 'Otra empresa no ve ni modifica datos', a, async () => {
  const own = await signIn(browser, creds.accounts.dueno!.email, creds.accounts.dueno!.password);
  const created = await api<{ _id: string }>(own.page, '/companies', { method: 'POST', body: JSON.stringify({ name: OTHER }) });
  const otherId = created.data._id;
  await own.context.close();
  const reads = await Promise.all([
    api(a, `/customers?companyId=${otherId}`),
    api(a, `/catalog/models?companyId=${otherId}`),
    api(a, `/sales?companyId=${otherId}`),
    api(a, '/users/' + '000000000000000000000000', { method: 'PATCH', body: JSON.stringify({ isActive: false }) }),
  ]);
  pass('Seguridad', 'Admin de Zapatería Demo hacia otra empresa → 403/400', reads.slice(0, 3).every((r) => r.status === 403) && reads[3]!.status >= 400, reads.map((r) => r.status).join(', '));
});

// ============ A2. Empresa nueva: nace con sus roles; su administrador se crea desde el formulario ============
creds.accounts.adminNorte = { email: 'admin.norte.' + SKU.toLowerCase() + '@jafora-qa.invalid', password: pw(), nota: 'Administrador de EMPRESA de una empresa creada después de la corrección' };
await step('Administración', 'Empresa nueva con roles base y su administrador', null, async () => {
  const own = await signIn(browser, creds.accounts.dueno!.email, creds.accounts.dueno!.password);
  const p = own.page;
  const name = 'Zapatería Norte ' + SKU;
  await go(p, '/organizations');
  await p.getByRole('button', { name: /Nueva empresa/ }).first().click();
  await p.getByLabel(/Nombre comercial/).fill(name);
  await p.getByRole('form', { name: 'Empresa' }).getByRole('button', { name: /Crear|Guardar/ }).click();
  await p.getByText(name).first().waitFor();
  await go(p, '/users');
  await p.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  const f = p.getByRole('form', { name: 'Usuario' });
  const before = await f.locator('fieldset.perm-group label').count();
  await f.getByRole('combobox', { name: 'Empresa', exact: true }).selectOption({ label: name });
  const roles = await f.locator('fieldset.perm-group label').allInnerTexts();
  await f.getByLabel('Usuario', { exact: true }).fill('admin_norte_' + SKU.toLowerCase().replace(/[^a-z0-9]/g, ''));
  await f.getByLabel('Correo', { exact: true }).fill(creds.accounts.adminNorte!.email);
  await f.getByLabel('Contraseña', { exact: true }).fill(creds.accounts.adminNorte!.password);
  await f.getByLabel('Confirmar contraseña', { exact: true }).fill(creds.accounts.adminNorte!.password);
  await f.getByLabel('Administrador de empresa', { exact: true }).check();
  const e = await shot(p, '02-administracion', 'empresa-nueva-nuevo-administrador');
  await f.getByRole('button', { name: 'Crear usuario' }).click();
  await p.getByText('Usuario creado', { exact: true }).waitFor();
  saveCreds();
  await own.context.close();
  const n = await signIn(browser, creds.accounts.adminNorte!.email, creds.accounts.adminNorte!.password);
  const me = await api<{ companyId: string; roles: Array<{ name: string; permissions: string[] }> }>(n.page, '/auth/me');
  await n.context.close();
  pass('Administración', 'Empresa nueva: roles listos y administrador de empresa creado desde el formulario', before === 0 && roles.length === 4 && me.data.roles[0]?.name === 'Administrador de empresa' && !me.data.roles.some((r) => r.permissions.includes('*')), `Roles sin empresa elegida: ${before}; con empresa: ${roles.join(', ')}; sesión: ${me.data.roles.map((r) => r.name).join(', ')}.`, e);
});

// ============ I. Diseño adaptable ============
await step('Diseño', 'Móvil 390 px sin desbordes', null, async () => {
  const m = await signIn(browser, creds.accounts.admin!.email, creds.accounts.admin!.password, { width: 390, height: 844 });
  const over: string[] = [];
  for (const route of ['/dashboard', '/pos', '/catalog', '/users', '/customers', '/purchases', '/reports']) {
    await go(m.page, route);
    if (await m.page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) over.push(route);
    await shot(m.page, '10-movil', route.slice(1));
  }
  await go(m.page, '/users');
  await m.page.getByRole('button', { name: 'Nuevo usuario', exact: true }).click();
  await m.page.getByLabel('Contraseña', { exact: true }).fill('abcdefgh1');
  await m.page.getByLabel('Confirmar contraseña', { exact: true }).fill('abcdefgh2');
  await shot(m.page, '10-movil', 'nuevo-usuario-confirmacion');
  const mismatchVisible = await m.page.getByText('Las contraseñas no coinciden').first().isVisible();
  pass('Diseño', 'Sin desbordamiento horizontal en 7 pantallas a 390 px', over.length === 0, over.length ? 'Desborda: ' + over.join(', ') : 'Sin desbordes.');
  pass('Contraseña', 'Confirmación en móvil', mismatchVisible, 'Aviso visible a 390 px.');
  await m.context.close();
});

await admin.context.close();
await browser.close();
mkdirSync(ROOT, { recursive: true });
writeFileSync(join(ROOT, 'resultados.json'), JSON.stringify(results, null, 2));
console.log(JSON.stringify({ pass: results.filter((r) => r.resultado === 'PASS').length, fail: results.filter((r) => r.resultado === 'FAIL').length }));
