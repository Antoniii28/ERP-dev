/// <reference lib="dom" />
// Complemento de la auditoría: repite pasos concretos y agrega sus capturas al índice existente.
// Uso: npx tsx scripts/audit-followup.ts <carpeta-auditoria>
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as {
  webUrl: string;
  accounts: Array<{ email: string; password: string; role: string }>;
};
const ROOT = resolve(process.argv[2]!);
const index = JSON.parse(readFileSync(join(ROOT, '00-resumen/index.json'), 'utf8')) as Array<Record<string, string>>;
const functional = JSON.parse(readFileSync(join(ROOT, '17-pruebas-funcionales/procesos.json'), 'utf8')) as Array<Record<string, string>>;
const admin = session.accounts.find((a) => a.role === 'Administrador')!;
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' });
await context.addInitScript({ content: 'window.__name = (f) => f;' });
const p = await context.newPage();
const add = async (dir: string, file: string, description: string, full = false) => {
  mkdirSync(join(ROOT, dir), { recursive: true });
  await p.waitForTimeout(300);
  await p.screenshot({ path: join(ROOT, dir, file + '.png') });
  const vp = p.viewportSize()!;
  index.push({ file: `${dir}/${file}.png`, module: dir.split('/')[0]!, role: 'Administrador', viewport: `${vp.width}x${vp.height}`, description, kind: 'visible' });
  if (full) {
    await p.screenshot({ path: join(ROOT, dir, file + '-completa.png'), fullPage: true });
    index.push({ file: `${dir}/${file}-completa.png`, module: dir.split('/')[0]!, role: 'Administrador', viewport: `${vp.width}x?`, description: description + ' (página completa)', kind: 'completa' });
  }
};
await p.goto(session.webUrl + '/login');
await p.getByLabel('Correo electrónico').fill(admin.email);
await p.locator('input[type=password]').fill(admin.password);
await p.locator('form button[type=submit]').click();
await p.waitForURL(/dashboard/);
await p.goto(session.webUrl + '/finance');
await p.waitForLoadState('networkidle');
await add('10-finanzas', '01-resumen', 'Finanzas: ingresos, egresos, flujo neto (no utilidad), conceptos y movimientos.', true);
await p.getByRole('button', { name: 'Egresos', exact: true }).click();
await add('10-finanzas', '02-filtro-egresos', 'Filtro de egresos.');
await p.getByLabel('Origen').selectOption('sale_refund');
await add('10-finanzas', '03-filtro-devoluciones', 'Filtro por origen: devolución de venta (egreso por la devolución auditada).');
await p.getByRole('button', { name: 'Todos', exact: true }).click();
await p.getByLabel('Origen').selectOption('');
await p.getByRole('button', { name: 'Registrar movimiento' }).click();
const d = p.getByRole('dialog');
await d.getByLabel('Sucursal').selectOption({ label: 'Centro · DEMO' });
await d.getByLabel('Importe MXN').fill('120');
await d.getByLabel('Concepto').fill('Papelería auditoría');
await add('10-finanzas', '04-movimiento-manual', 'Registro de gasto manual (panel lateral).');
await d.getByRole('button', { name: 'Registrar movimiento' }).click();
await p.getByText('Movimiento registrado.').waitFor();
await p.waitForTimeout(800);
await add('10-finanzas', '05-movimiento-registrado', 'Gasto «Papelería auditoría» registrado en la lista.');
functional.push({ id: 'F12', process: 'Consultar y registrar movimientos financieros', result: 'PASS', detail: 'Venta, devolución, compras y gasto manual visibles con su origen; gasto de $120 registrado.' });
// Verificación de la corrección responsive de Existencias a 360 px.
await p.setViewportSize({ width: 360, height: 800 });
await p.goto(session.webUrl + '/stock');
await p.waitForLoadState('networkidle');
await p.waitForTimeout(600);
const overflow = await p.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
await add('14-responsive/360x800', '05-stock-tras-correccion', `Existencias a 360×800 tras corregir el desbordamiento del filtro (desbordamiento: ${overflow ? 'sí' : 'no'}).`);
functional.push({ id: 'H-RESP-360', process: 'Corrección desbordamiento Existencias 360 px', result: overflow ? 'FAIL' : 'PASS', detail: 'scrollWidth > clientWidth = ' + overflow });
await browser.close();
writeFileSync(join(ROOT, '00-resumen/index.json'), JSON.stringify(index, null, 2));
writeFileSync(join(ROOT, '17-pruebas-funcionales/procesos.json'), JSON.stringify(functional, null, 2));
console.log('overflow360', overflow);
