// Recorrido de la app Android nativa por ADB (emulador) con la demo sintética.
// Uso: npx tsx scripts/android-audit.ts <carpeta-salida>
// Localiza elementos con uiautomator (texto o descripción accesible). Nunca captura contraseñas visibles.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ADB = join(process.env.LOCALAPPDATA ?? '', 'Android/Sdk/platform-tools/adb.exe');
const OUT = resolve(process.argv[2] ?? '.qa-android/android-audit');
mkdirSync(OUT, { recursive: true });
const session = JSON.parse(readFileSync(resolve('.qa-android/demo/session.json'), 'utf8')) as { accounts: Array<{ email: string; password: string; role: string }> };
const adb = (...args: string[]) => execFileSync(ADB, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const log: Array<{ file?: string; step: string; ok: boolean; note?: string }> = [];
// Continúa la numeración si la carpeta ya tiene capturas (recorridos por partes).
let n = Math.max(0, ...readdirSync(OUT).map((f) => Number(/^(\d+)-/.exec(f)?.[1] ?? 0)));
type Node = { text: string; desc: string; x: number; y: number };
const dump = (): Node[] => {
  adb('shell', 'uiautomator', 'dump', '/sdcard/jafora-ui.xml');
  const xml = adb('shell', 'cat', '/sdcard/jafora-ui.xml');
  return [...xml.matchAll(/<node [^>]*?text="([^"]*)"[^>]*?content-desc="([^"]*)"[^>]*?bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/g)].map((m) => ({
    text: m[1]!,
    desc: m[2]!,
    x: (Number(m[3]) + Number(m[5])) / 2,
    y: (Number(m[4]) + Number(m[6])) / 2,
  }));
};
const find = (label: string | RegExp) => {
  const nodes = dump();
  const is = (v: string) => (typeof label === 'string' ? v === label : label.test(v));
  // Prioriza la descripción accesible (campos y botones) sobre el texto de etiquetas visibles.
  return nodes.find((nd) => is(nd.desc)) ?? nodes.find((nd) => is(nd.text));
};
const tap = async (label: string | RegExp, wait = 1200) => {
  for (let i = 0; i < 6; i++) {
    const nd = find(label);
    if (nd) {
      adb('shell', 'input', 'tap', String(Math.round(nd.x)), String(Math.round(nd.y)));
      await sleep(wait);
      return true;
    }
    await sleep(1000);
  }
  throw new Error('No se encontró: ' + label);
};
const type = (text: string) => adb('shell', 'input', 'text', text.replace(/ /g, '%s'));
const shot = async (name: string, step: string) => {
  n++;
  const file = String(n).padStart(2, '0') + '-' + name + '.png';
  const png = execFileSync(ADB, ['exec-out', 'screencap', '-p'], { maxBuffer: 64 * 1024 * 1024 });
  writeFileSync(join(OUT, file), png);
  log.push({ file, step, ok: true });
};
// ANDROID_STEPS=login,vender,... ejecuta solo esos pasos (p. ej. para retomar un recorrido interrumpido).
const onlySteps = process.env.ANDROID_STEPS?.split(',');
// El registro se guarda tras cada paso: si hay que detener el emulador (memoria), lo validado no se pierde.
const save = () => writeFileSync(join(OUT, 'android-recorrido.json'), JSON.stringify(log, null, 2));
const step = async (name: string, fn: () => Promise<void>) => {
  if (onlySteps && !onlySteps.includes(name)) return;
  try {
    await fn();
    log.push({ step: name, ok: true, note: 'paso completo' });
  } catch (e) {
    // Las notas van a las evidencias: se quita la ruta personal del equipo.
    const note = (e instanceof Error ? e.message : String(e)).replace(/([\\/]Users[\\/])[^\\/]+/gi, '$1<usuario>');
    log.push({ step: name, ok: false, note });
    console.warn('ANDROID PASO CON ERROR', name, e instanceof Error ? e.message : e);
  }
  save();
};
const launch = async () => {
  adb('shell', 'am', 'force-stop', 'com.jafora.mobile');
  adb('shell', 'monkey', '-p', 'com.jafora.mobile', '-c', 'android.intent.category.LAUNCHER', '1');
  await sleep(9000);
};
const dismissSystemDialog = async () => {
  const wait = find('Wait');
  if (wait) adb('shell', 'input', 'tap', String(Math.round(wait.x)), String(Math.round(wait.y)));
  await sleep(500);
};
const login = async (role: string) => {
  const acc = session.accounts.find((a) => a.role === role)!;
  await dismissSystemDialog();
  const clearAndType = async (label: string, value: string) => {
    await tap(label, 600);
    adb('shell', 'input', 'keycombination', '113', '29');
    adb('shell', 'input', 'keyevent', '67');
    await sleep(300);
    type(value);
    await sleep(400);
  };
  await clearAndType('Correo electrónico', acc.email);
  await clearAndType('Contraseña', acc.password);
  adb('shell', 'input', 'keyevent', '111');
  await sleep(600);
  await tap('Ingresar a JAFORA', 9000);
};
const logout = async () => {
  await tap('Más');
  await tap(/Cerrar sesión/, 4000);
};

// Restaura la red por si una corrida previa se interrumpió con el modo avión activo.
// Cada servicio puede no existir según la imagen o el arranque (p. ej. «phone»): no detiene el recorrido.
for (const args of [['cmd', 'connectivity', 'airplane-mode', 'disable'], ['svc', 'wifi', 'enable'], ['svc', 'data', 'enable']])
  try {
    adb('shell', ...args);
  } catch {
    console.warn('Aviso: no se pudo ejecutar ' + args.join(' '));
  }
adb('shell', 'pm', 'clear', 'com.jafora.mobile');
await launch();
await step('login', async () => {
  await dismissSystemDialog();
  await shot('inicio-de-sesion', 'Pantalla de inicio de sesión (app nativa, sin Metro).');
  await tap('Ingresar a JAFORA', 1500);
  await shot('validacion-campos-vacios', 'Validación: correo y contraseña obligatorios.');
  await login('Administrador');
  await shot('inicio-administrador', 'Inicio del administrador: KPI, gráfica de ventas, alertas.');
});
await step('inicio-filtros', async () => {
  await tap('Hoy', 3000);
  await shot('inicio-filtro-hoy', 'Filtro «Hoy».');
  await tap('30 días', 3000);
  adb('shell', 'input', 'swipe', '540', '1800', '540', '700', '400');
  await sleep(1200);
  await shot('inicio-alertas-y-mas-vendidos', 'Necesita atención y más vendidos (desplazado).');
});
await step('calzado', async () => {
  await tap('Calzado', 3500);
  await shot('calzado-listado', 'Calzado: listado de modelos con pares.');
  await tap(/^Bota Sierra/, 4000);
  await shot('calzado-detalle-tallas-sucursal', 'Detalle de modelo: foto del color, pares por talla y sucursal.');
  await tap(/^Negro/, 2500).catch(() => undefined);
  await shot('calzado-foto-por-color', 'Al elegir otro color se muestra su fotografía.');
  await tap('Cerrar detalle del modelo', 1500);
});
await step('fotos-android', async () => {
  // Imagen sintética copiada a la galería del EMULADOR (nunca se leen fotos personales).
  const photo = resolve(process.env.JAFORA_ANDROID_PHOTO ?? '.qa-android/demo/photo-assets/m10-oxford-negro.jpg');
  adb('shell', 'mkdir', '-p', '/sdcard/Pictures');
  adb('push', photo, '/sdcard/Pictures/jafora-demo-bota.jpg');
  adb('shell', 'am', 'broadcast', '-a', 'android.intent.action.MEDIA_SCANNER_SCAN_FILE', '-d', 'file:///sdcard/Pictures/jafora-demo-bota.jpg');
  await sleep(1500);
  await tap('Calzado', 2500);
  await tap(/^Zapato de vestir Gala/, 4000);
  for (let i = 0; i < 3; i++) adb('shell', 'input', 'swipe', '540', '1700', '540', '700', '300');
  await sleep(1000);
  await shot('fotos-modelo-sin-foto', 'Modelo sin fotografía: estado neutro y botones Galería / Tomar foto.');
  await tap('Elegir de la galería', 3500);
  await shot('fotos-selector-del-sistema', 'Selector de fotos del sistema Android (sin permiso global de galería).');
  const thumb = dump().find((nd) => /jafora|Photo|Foto|imagen|Image/i.test(nd.desc));
  if (!thumb) throw new Error('No se encontró la imagen en el selector');
  adb('shell', 'input', 'tap', String(Math.round(thumb.x)), String(Math.round(thumb.y)));
  await sleep(4000);
  await shot('fotos-vista-previa', 'Vista previa de la foto elegida, con selección de color.');
  await tap('Subir fotografía', 6000);
  await shot('fotos-subida', 'Fotografía subida desde Android: aparece como principal.');
  await tap('Cerrar detalle del modelo', 1500);
});
await step('vender', async () => {
  await tap('Vender', 3000);
  const centro = find(/^Centro/);
  if (centro) await tap(/^Centro/, 3000);
  await shot('vender-catalogo', 'Vender: catálogo de la sucursal Centro.');
  await tap(/^Bota Sierra/, 2000);
  await shot('vender-seleccion-talla', 'Selección de color y talla con pares disponibles.');
  await tap(/^Talla 2\d, \d+ disponibles/, 1000);
  await tap('Listo', 1500);
  await shot('vender-carrito-barra', 'Barra del carrito con pares y total.');
  await tap(/^Ver carrito/, 2500);
  await tap('Tarjeta', 800);
  await shot('vender-cobro', 'Cobro: líneas, forma de pago, descuento y total.');
  await tap(/^Cobrar \$/, 6000);
  await shot('vender-venta-registrada', 'Venta registrada (aviso con folio y total).');
});
await step('ventas', async () => {
  await tap('Ventas', 3500);
  await shot('ventas-hoy', 'Ventas del día (incluye la venta hecha desde la app).');
  const first = dump().find((nd) => /^Venta #/.test(nd.text));
  if (first) {
    adb('shell', 'input', 'tap', String(Math.round(first.x)), String(Math.round(first.y)));
    await sleep(2500);
    await shot('ventas-detalle', 'Detalle de venta.');
    await tap('Cerrar', 1500);
  }
});
await step('mas', async () => {
  await tap('Más', 2000);
  await shot('mas-menu', 'Menú «Más» según permisos.');
  for (const [label, file] of [
    ['Clientes', 'clientes'],
    ['Compras', 'compras'],
    ['Proveedores', 'proveedores'],
    ['Reportes', 'reportes'],
    ['Mi cuenta', 'mi-cuenta'],
  ] as const) {
    await tap(new RegExp(label + '\\.'), 4000);
    await shot('mas-' + file, label + '.');
    await tap('Volver a más opciones', 1500);
  }
});
await step('sin-conexion', async () => {
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'enable');
  await sleep(3000);
  await tap('Inicio', 1500);
  await tap('7 días', 5000);
  await shot('sin-conexion', 'Modo avión: aviso de falta de conexión con botón Reintentar.');
  adb('shell', 'cmd', 'connectivity', 'airplane-mode', 'disable');
  for (const args of [['svc', 'wifi', 'enable'], ['svc', 'data', 'enable']])
    try {
      adb('shell', ...args);
    } catch {
      /* servicio no disponible en esta imagen */
    }
  await sleep(12000);
  await tap('Reintentar', 4000).catch(() => undefined);
  await shot('conexion-recuperada', 'Conexión recuperada tras Reintentar.');
});
await step('logout-admin', async () => {
  await logout();
  await shot('cierre-de-sesion', 'Tras cerrar sesión: pantalla de inicio con aviso.');
});
await step('vendedor', async () => {
  await login('Vendedor');
  await shot('vendedor-inicio', 'Inicio del vendedor.');
  await tap('Más', 2000);
  await shot('vendedor-menu-mas', 'Menú «Más» del vendedor (sin Compras ni Proveedores).');
  await logout();
});
save();
console.log(JSON.stringify({ capturas: log.filter((l) => l.file).length, errores: log.filter((l) => !l.ok).map((l) => l.step + ': ' + l.note) }));
