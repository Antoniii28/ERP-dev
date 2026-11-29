// Genera los íconos de la app Android a partir del logotipo vectorial de JAFORA (sin recursos externos).
// Uso: npx tsx scripts/brand-icons.ts
import { resolve } from 'node:path';
import { chromium } from '@playwright/test';

const mark = (fill: string) => `
  <defs><linearGradient id="g" x1="5" y1="3" x2="43" y2="46"><stop offset="0%" stop-color="#3D7BEA"/><stop offset="100%" stop-color="#19C6C2"/></linearGradient></defs>
  <path d="M24.5 9h4L18 35q.8 6.5-3.2 6.5t-4.2-3q-.7-3.8 3.1-3.8z" fill="${fill}"/>
  <polygon points="24.5,9 28.5,9 38,33 34,33" fill="${fill}"/>
  <rect x="16" y="22" width="19" height="4" rx="1.2" fill="${fill}"/>`;
const out = resolve('apps/mobile/assets');
const icons: Array<{ file: string; size: number; html: string; transparent?: boolean }> = [
  {
    file: 'icon.png',
    size: 1024,
    html: `<svg viewBox="0 0 48 48" width="1024" height="1024"><rect width="48" height="48" fill="#0F1D33"/><g transform="translate(6 6) scale(.75)">${mark('url(#g)')}</g></svg>`,
  },
  {
    file: 'android-icon-foreground.png',
    size: 512,
    transparent: true,
    html: `<svg viewBox="0 0 48 48" width="512" height="512"><g transform="translate(12 12) scale(.5)">${mark('url(#g)')}</g></svg>`,
  },
  { file: 'android-icon-background.png', size: 512, html: `<svg viewBox="0 0 48 48" width="512" height="512"><rect width="48" height="48" fill="#0F1D33"/></svg>` },
  {
    file: 'android-icon-monochrome.png',
    size: 432,
    transparent: true,
    html: `<svg viewBox="0 0 48 48" width="432" height="432"><g transform="translate(12 12) scale(.5)">${mark('#FFFFFF')}</g></svg>`,
  },
  {
    file: 'splash-icon.png',
    size: 512,
    transparent: true,
    html: `<svg viewBox="0 0 48 48" width="512" height="512"><rect x="4" y="4" width="40" height="40" rx="9" fill="#0F1D33"/><g transform="translate(9 9) scale(.625)">${mark('url(#g)')}</g></svg>`,
  },
];
const browser = await chromium.launch();
for (const icon of icons) {
  const page = await browser.newPage({ viewport: { width: icon.size, height: icon.size } });
  await page.setContent(`<html><body style="margin:0;background:transparent">${icon.html}</body></html>`);
  await page.locator('svg').screenshot({ path: resolve(out, icon.file), omitBackground: Boolean(icon.transparent) });
  await page.close();
}
await browser.close();
console.log('Íconos generados en ' + out);
