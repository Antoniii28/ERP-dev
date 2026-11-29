/// <reference lib="dom" />
// Comprobación automática básica de accesibilidad (no sustituye una auditoría WCAG manual).
// Detecta controles sin nombre accesible, campos sin etiqueta, imágenes sin alt y tamaños táctiles pequeños.
// Uso: npx tsx scripts/ux-a11y.ts [salida.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as {
  webUrl: string;
  accounts: Array<{ email: string; password: string; role: string }>;
};
const routes = ['/dashboard', '/pos', '/sales', '/catalog', '/stock', '/purchases', '/purchase-orders', '/customers', '/suppliers', '/crm', '/finance', '/reports', '/organizations', '/users', '/roles'];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
await page.addInitScript({ content: 'window.__name = (f) => f;' });
const admin = session.accounts.find((a) => a.role === 'Administrador')!;
await page.goto(session.webUrl + '/login');
await page.getByLabel('Correo electrónico').fill(admin.email);
await page.locator('input[type=password]').fill(admin.password);
await page.locator('form button[type=submit]').click();
await page.waitForURL(/dashboard/);
const report: Record<string, unknown> = {};
for (const route of routes) {
  await page.goto(session.webUrl + route);
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(500);
  report[route] = await page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !el.closest('[inert],[aria-hidden="true"]');
    };
    const name = (el: Element) =>
      (el.getAttribute('aria-label') ||
        el.getAttribute('title') ||
        (el.getAttribute('aria-labelledby') && document.getElementById(el.getAttribute('aria-labelledby')!)?.textContent) ||
        el.textContent ||
        '').trim();
    const unnamed = [...document.querySelectorAll('main button, main a[href], header button')]
      .filter(visible)
      .filter((el) => !name(el))
      .map((el) => el.outerHTML.slice(0, 80));
    const unlabeled = [...document.querySelectorAll('main input:not([type=hidden]), main select, main textarea')]
      .filter(visible)
      .filter((el) => {
        const id = el.id;
        return !(
          el.getAttribute('aria-label') ||
          el.getAttribute('aria-labelledby') ||
          el.closest('label') ||
          (id && document.querySelector(`label[for="${id}"]`)) ||
          el.getAttribute('placeholder')
        );
      })
      .map((el) => el.outerHTML.slice(0, 80));
    const noAlt = [...document.querySelectorAll('main img')].filter((i) => !i.hasAttribute('alt')).length;
    const smallTargets = [...document.querySelectorAll('main button, main a[href], .bottom-nav a, .bottom-nav button')]
      .filter(visible)
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return r.height < 24 || r.width < 24;
      })
      .map((el) => (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 30));
    return { unnamed, unlabeled, noAlt, smallTargets, h1: document.querySelectorAll('h1').length };
  });
}
await browser.close();
writeFileSync(resolve(process.argv[2] ?? '.qa-android/ux/a11y.json'), JSON.stringify(report, null, 2));
const issues = Object.entries(report as Record<string, { unnamed: string[]; unlabeled: string[]; noAlt: number; smallTargets: string[]; h1: number }>).map(
  ([r, v]) => [r, v.unnamed.length, v.unlabeled.length, v.noAlt, v.smallTargets.length, v.h1],
);
console.log(JSON.stringify(issues));
