/**
 * Capturas rápidas de la demo local para revisión visual.
 *   npx tsx scripts/quick-capture.ts <carpeta-existente> [rutas separadas por coma] [ancho] [rol]
 * Seguridad: la carpeta de salida debe EXISTIR y ser una ruta absoluta de Windows (p. ej. C:\...).
 * No crea ni borra carpetas: así una ruta mal convertida por Git Bash (/c/...) no genera directorios inesperados.
 */
import { existsSync, statSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

const [out, routesArg = 'dashboard', widthArg = '1440', role = 'Administrador'] = process.argv.slice(2);
if (!out || !isAbsolute(out) || !/^[A-Za-z]:[\\/]/.test(out)) throw new Error('Indica una carpeta absoluta de Windows, por ejemplo C:\\Temp\\capturas');
if (!existsSync(out) || !statSync(out).isDirectory()) throw new Error('La carpeta de salida no existe; créala primero: ' + out);
const s = JSON.parse(readFileSync('.qa-android/demo/session.json', 'utf8')) as { webUrl: string; accounts: Array<{ email: string; password: string; role: string }> };
const account = s.accounts.find((a) => a.role === role) ?? s.accounts[0]!;
const width = Number(widthArg);
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width, height: width < 800 ? 1024 : 900 }, locale: 'es-MX' });
  await ctx.addInitScript({ content: 'window.__name = (f) => f;' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.warn('PAGEERROR', e.message));
  await page.goto(s.webUrl + '/login');
  await page.getByLabel('Correo electrónico').fill(account.email);
  await page.locator('input[type=password]').fill(account.password);
  await page.locator('form button[type=submit]').click();
  await page.waitForURL(/dashboard/, { timeout: 20000 });
  for (const route of routesArg.split(',').map((r) => r.split('/').filter(Boolean).join('/'))) {
    await page.goto(s.webUrl + '/' + route);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1500);
    const file = join(out, `${width}_${route.replace(/[^\w-]/g, '_') || 'inicio'}.png`);
    await page.screenshot({ path: file });
    console.warn('captura ' + file);
  }
} finally {
  await browser.close();
}
