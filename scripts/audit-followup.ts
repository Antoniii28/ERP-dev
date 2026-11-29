/// <reference lib="dom" />
// Verificación de correcciones posteriores a la corrida de auditoría (datos sintéticos).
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
const DIR = '18-hallazgos';
mkdirSync(join(ROOT, DIR), { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'es-MX' });
await context.addInitScript({ content: 'window.__name = (f) => f;' });
const p = await context.newPage();
const add = async (file: string, description: string) => {
  await p.waitForTimeout(300);
  await p.screenshot({ path: join(ROOT, DIR, file + '.png') });
  const vp = p.viewportSize()!;
  index.push({ file: `${DIR}/${file}.png`, module: DIR, role: 'Administrador', viewport: `${vp.width}x${vp.height}`, description, kind: 'visible' });
};
await p.goto(session.webUrl + '/login');
await p.getByLabel('Correo electrónico').fill(admin.email);
await p.locator('input[type=password]').fill(admin.password);
await p.locator('form button[type=submit]').click();
await p.waitForURL(/dashboard/);
await p.getByLabel('Sucursal de trabajo').selectOption({ label: 'Centro · DEMO' });
await p.goto(session.webUrl + '/pos');
await p.waitForLoadState('networkidle');
await p.getByLabel('Buscar modelo, marca, SKU o código de barras').fill('AUD-BOT');
await p.waitForTimeout(800);
await p.locator('.model-tile').first().click();
await p.getByRole('button', { name: /^Negro/ }).click();
await p.getByRole('button', { name: 'Agregar AUD-BOT-01-24-NEG', exact: true }).click();
await p.locator('#pos-customer').selectOption({ label: 'Cliente Auditoría DEMO' });
await p.getByRole('button', { name: /^Cobrar venta/ }).click();
await p.getByText('Venta registrada con inventario y finanzas.').waitFor();
const shows = await p.locator('.receipt').getByText('Cliente: Cliente Auditoría DEMO').isVisible();
await add('verificacion-comprobante-con-cliente', 'Verificación posterior: el comprobante muestra el cliente asignado (hallazgo H-12 corregido).');
functional.push({ id: 'H-12', process: 'Comprobante con cliente', result: shows ? 'PASS' : 'FAIL', detail: 'Texto «Cliente: Cliente Auditoría DEMO» en el comprobante: ' + shows });
await p.setViewportSize({ width: 390, height: 844 });
await p.goto(session.webUrl + '/reports');
await p.waitForLoadState('networkidle');
await p.waitForTimeout(800);
const popup = p.waitForEvent('popup', { timeout: 15000 }).catch(() => null);
await p.getByRole('button', { name: 'Vista previa' }).click();
const opened = await popup;
await p.waitForTimeout(500);
await add('verificacion-vista-previa-telefono', 'Verificación posterior: en teléfono la vista previa abre el PDF en una pestaña nueva (visor del sistema) en lugar de un iframe vacío.');
functional.push({ id: 'H-11', process: 'Vista previa PDF en teléfono', result: opened ? 'PASS' : 'FAIL', detail: 'Se abrió una pestaña nueva con el PDF: ' + Boolean(opened) + (opened ? ' (' + opened.url().slice(0, 5) + '…)' : '') });
await browser.close();
writeFileSync(join(ROOT, '00-resumen/index.json'), JSON.stringify(index, null, 2));
writeFileSync(join(ROOT, '17-pruebas-funcionales/procesos.json'), JSON.stringify(functional, null, 2));
console.log('cliente-en-comprobante', shows, 'popup', Boolean(opened));
