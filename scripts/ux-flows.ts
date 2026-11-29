/// <reference lib="dom" />
// Recorridos visuales interactivos sobre la demo sintética (una sola sesión). Sin datos reales.
// Uso: npx tsx scripts/ux-flows.ts <carpeta-salida> [ancho]x[alto]
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';

type Session = { webUrl: string; accounts: Array<{ email: string; password: string; role: string }> };
const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as Session;
const out = resolve(process.argv[2] ?? '.qa-android/ux/flows');
const [width, height] = (process.argv[3] ?? '1366x768').split('x').map(Number) as [number, number];
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width, height }, locale: 'es-MX' });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const log: Array<{ step: string; ms: number; ok: boolean; note?: string }> = [];
const shot = (name: string) => page.screenshot({ path: resolve(out, `${name}-${width}.png`) });
const step = async (name: string, fn: (p: Page) => Promise<void>) => {
  const t = Date.now();
  try {
    await fn(page);
    log.push({ step: name, ms: Date.now() - t, ok: true });
  } catch (e) {
    log.push({ step: name, ms: Date.now() - t, ok: false, note: e instanceof Error ? e.message.split('\n')[0] : String(e) });
    await shot('error-' + name);
  }
};
const admin = session.accounts.find((a) => a.role === (process.env.UX_ROLE ?? 'Administrador'))!;
await step('login', async (p) => {
  await p.goto(session.webUrl + '/login');
  await p.getByLabel('Correo electrónico').fill(admin.email);
  await p.locator('input[type=password]').fill(admin.password);
  await p.locator('form button[type=submit]').click();
  await p.waitForURL(/dashboard/);
  if (width > 760) {
    const select = p.getByLabel('Sucursal de trabajo').first();
    await select.waitFor({ timeout: 8000 });
    await select.selectOption({ index: 1 });
  }
});
await step('pos-model', async (p) => {
  await p.goto(session.webUrl + '/pos');
  await p.locator('.model-tile').first().waitFor();
  if (await p.getByRole('group', { name: 'Sucursal' }).isVisible().catch(() => false)) {
    await p.getByRole('group', { name: 'Sucursal' }).locator('.model-tile').first().click();
    await p.getByRole('heading', { name: 'Vender', level: 1 }).waitFor();
    await p.waitForTimeout(600);
  }
  await p.locator('.model-tile').first().click();
  await p.locator('.size-btn').first().waitFor();
  await shot('pos-sizes');
});
await step('pos-cart', async (p) => {
  await p.locator('.size-btn:not([disabled])').first().click();
  await p.locator('.size-btn:not([disabled])').nth(1).click();
  await p.getByRole('button', { name: 'Tarjeta' }).click();
  await shot('pos-cart');
});
await step('catalog-detail', async (p) => {
  await p.goto(session.webUrl + '/catalog');
  if (width <= 1100) await p.getByRole('region', { name: 'Modelos de calzado' }).getByRole('row').nth(1).click();
  await p.locator('.matrix').first().waitFor({ timeout: 8000 });
  await p.locator('.matrix').first().scrollIntoViewIfNeeded();
  await shot('catalog-detail');
});
await step('catalog-curve', async (p) => {
  await p.getByRole('button', { name: 'Agregar curva de tallas' }).click();
  await p.waitForTimeout(300);
  await shot('catalog-curve');
  await p.keyboard.press('Escape');
});
await step('stock-move', async (p) => {
  await p.goto(session.webUrl + '/stock');
  await p.getByRole('button', { name: /^Mover / }).first().click();
  await p.getByLabel('Cantidad (+ entrada / - salida)').fill('-1');
  await shot('stock-move');
  await p.keyboard.press('Escape');
});
await step('purchase-composer', async (p) => {
  await p.goto(session.webUrl + '/purchases');
  await p.getByRole('button', { name: 'Registrar compra recibida' }).click();
  await p.getByRole('button', { name: /^Agregar / }).first().click();
  await shot('purchase-composer');
  await p.keyboard.press('Escape');
});
await step('sales-detail', async (p) => {
  await p.goto(session.webUrl + '/sales');
  await p.getByRole('button', { name: /^Ver venta / }).first().click();
  await p.waitForTimeout(300);
  await shot('sales-detail');
  await p.keyboard.press('Escape');
});
await step('palette', async (p) => {
  await p.goto(session.webUrl + '/dashboard');
  await p.keyboard.press('Control+k');
  await p.keyboard.type('exist');
  await shot('palette');
  await p.keyboard.press('Escape');
});
await browser.close();
writeFileSync(resolve(out, `flows-${width}.json`), JSON.stringify({ log, errors }, null, 2));
console.log(JSON.stringify({ log: log.map((l) => [l.step, l.ok, l.ms, l.note ?? '']), errors: errors.slice(0, 5) }));
