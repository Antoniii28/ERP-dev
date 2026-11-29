/// <reference lib="dom" />
// Captura visual reproducible de la demo sintética local (no usa datos reales).
// Uso: npx tsx scripts/ux-capture.ts <carpeta-salida> [rutas separadas por coma] [anchos WxH separados por coma]
// Variables: UX_ROLE=Vendedor | UX_BRANCH=<índice de sucursal> | UX_FULL=1 (página completa).
// Inicia sesión UNA sola vez y cambia el tamaño de ventana, para respetar el límite real de inicios de sesión.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

type Session = { webUrl: string; accounts: Array<{ email: string; password: string; role: string }> };
const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as Session;
const out = resolve(process.argv[2] ?? '.qa-android/ux/capture');
const routes = (
  process.argv[3] ??
  '/login,/dashboard,/pos,/sales,/catalog,/stock,/purchases,/purchase-orders,/customers,/suppliers,/finance,/reports,/crm,/organizations,/users,/roles'
).split(',');
const viewports = (process.argv[4] ?? '1366x768,390x844').split(',').map((v) => v.split('x').map(Number) as [number, number]);
const role = process.env.UX_ROLE ?? 'Administrador';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: viewports[0]![0], height: viewports[0]![1] }, locale: 'es-MX' });
const page = await context.newPage();
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
const results: Array<Record<string, unknown>> = [];

try {
  if (routes.includes('/login'))
    for (const [width, height] of viewports) {
      const anon = await browser.newPage({ viewport: { width, height } });
      await anon.goto(session.webUrl + '/login');
      await anon.waitForTimeout(500);
      await anon.screenshot({ path: resolve(out, `login-${width}.png`) });
      await anon.close();
    }
  if (routes.some((r) => r !== '/login')) {
    const account = session.accounts.find((a) => a.role === role)!;
    await page.goto(session.webUrl + '/login');
    await page.getByLabel('Correo electrónico').fill(account.email);
    await page.locator('input[type=password]').first().fill(account.password);
    await page.locator('form button[type=submit]').click();
    await page.waitForURL(/dashboard/, { timeout: 20000 });
    if (process.env.UX_BRANCH) {
      const select = page.getByLabel('Sucursal de trabajo').first();
      await select.waitFor({ timeout: 8000 }).catch(() => undefined);
      if (await select.isVisible().catch(() => false))
        await select.selectOption({ index: Number(process.env.UX_BRANCH) });
    }
  }
  for (const [width, height] of viewports) {
    await page.setViewportSize({ width, height });
    for (const route of routes.filter((r) => r !== '/login')) {
      errors.length = 0;
      await page.goto(session.webUrl + route);
      await page.waitForLoadState('networkidle').catch(() => undefined);
      await page.waitForTimeout(600);
      const metrics = await page.evaluate(() => ({
        scrollHeight: document.documentElement.scrollHeight,
        overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        wide: [...document.querySelectorAll('main *')]
          .filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
          .slice(0, 3)
          .map((e) => e.tagName + '.' + String((e as HTMLElement).className)),
        h1: document.querySelector('h1')?.textContent ?? null,
      }));
      const name = route.replace(/[/?=&]/g, '_').replace(/^_/, '') || 'root';
      await page.screenshot({ path: resolve(out, `${name}-${width}.png`), fullPage: Boolean(process.env.UX_FULL) });
      results.push({ route, width, height, ...metrics, errors: [...errors] });
    }
  }
} catch (error) {
  await page.screenshot({ path: resolve(out, 'capture-error.png') }).catch(() => undefined);
  console.error('CAPTURE FAILED', error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await browser.close();
  writeFileSync(resolve(out, 'capture-results.json'), JSON.stringify(results, null, 2));
  console.log(
    JSON.stringify(results.map((r) => [r.route, r.width, r.scrollHeight, r.overflowX ? r.wide : false, (r.errors as string[]).length])),
  );
}
