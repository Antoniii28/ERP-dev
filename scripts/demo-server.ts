// Demostración local con datos SINTÉTICOS. Nunca lee una URI de base existente ni toca bases reales.
// Base y fotografías persisten en .qa-android/demo/data (aislado). Reinicio limpio: npm run dev:demo -- --reset
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { createServer as tcpServer } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createServer } from 'vite';
import { ensureDemoPhotos, type ShoeKind } from './demo-photos.js';

const host = '127.0.0.1';
const isFree = (port: number) =>
  new Promise<boolean>((accept, reject) => {
    const probe = tcpServer();
    probe.once('error', (error: NodeJS.ErrnoException) => (error.code === 'EADDRINUSE' ? accept(false) : reject(error)));
    probe.listen(port, host, () => probe.close(() => accept(true)));
  });
const choosePort = async (first: number) => {
  for (let port = first; port < first + 10; port++) if (await isFree(port)) return port;
  throw new Error('No hay puertos locales libres en el rango de demostración');
};

const output = resolve('.qa-android/demo');
const dataDir = resolve(output, 'data');
const seededMarker = resolve(dataDir, 'seeded.json');
// Una siembra interrumpida deja datos incompletos: se reinicia solo la carpeta sintética.
if (process.argv.includes('--reset') || (existsSync(dataDir) && !existsSync(seededMarker))) {
  // Solo se borra la carpeta sintética de la demo (verificación de ruta para no tocar nada más).
  if (!dataDir.endsWith(['.qa-android', 'demo', 'data'].join(sep))) throw new Error('Ruta de demo inesperada');
  rmSync(dataDir, { recursive: true, force: true });
  console.warn('Demo reiniciada: se eliminó ' + dataDir);
}
const dbPath = resolve(dataDir, 'db');
mkdirSync(dbPath, { recursive: true });
const portFile = resolve(dataDir, 'mongo-port.json');
// El replica set guarda host:puerto; se reutiliza el mismo puerto para reabrir la base.
const mongoPort = existsSync(portFile) ? (JSON.parse(readFileSync(portFile, 'utf8')) as { port: number }).port : await choosePort(27817);
if (!(await isFree(mongoPort))) throw new Error(`El puerto ${mongoPort} de la base de demo está ocupado. ¿Hay otra demo abierta?`);
writeFileSync(portFile, JSON.stringify({ port: mongoPort }));

const apiPort = await choosePort(4000),
  webPort = await choosePort(5173);
const webUrl = 'http://' + host + ':' + webPort,
  apiUrl = 'http://' + host + ':' + apiPort + '/api/v1';
process.env.NODE_ENV = 'test';
process.env.PORT = String(apiPort);
// Claves de sesión estables por base de demo (fuera de git): las sesiones sobreviven a reinicios de la demo.
mkdirSync(dataDir, { recursive: true });
const jwtFile = resolve(dataDir, 'jwt.json');
const jwt = existsSync(jwtFile)
  ? (JSON.parse(readFileSync(jwtFile, 'utf8')) as { access: string; refresh: string })
  : { access: randomBytes(48).toString('base64url'), refresh: randomBytes(48).toString('base64url') };
writeFileSync(jwtFile, JSON.stringify(jwt));
process.env.JWT_SECRET = jwt.access;
process.env.JWT_REFRESH_SECRET = jwt.refresh;
process.env.CORS_ORIGINS = webUrl;
process.env.WEB_URL = webUrl;
process.env.VITE_API_URL = apiUrl;
process.env.RESEND_API_KEY = '';
process.env.BOOTSTRAP_TOKEN = '';
process.env.MEDIA_DIR = resolve(dataDir, 'media');
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 60000, dbPath, port: mongoPort, storageEngine: 'wiredTiger' }],
});
process.env.MONGODB_URI = db.getUri('jafora_synthetic_demo');
const { app } = await import('../apps/api/src/app.js');
const { CompanyModel } = await import('../apps/api/src/models/Company.js');
const { BranchModel } = await import('../apps/api/src/models/Branch.js');
const { RoleModel } = await import('../apps/api/src/models/Role.js');
const { UserModel } = await import('../apps/api/src/models/User.js');
const { hashPassword } = await import('../apps/api/src/utils/security.js');
await mongoose.connect(process.env.MONGODB_URI);
await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));

const COMPANY = 'Zapatería Paso Bonito · DEMO';
const accountBase = [
  { email: 'admin.demo@jafora.invalid', username: 'admin_demo', role: 'Administrador', roleName: 'Administrador de zapatería DEMO', first: 'Administración' },
  { email: 'vendedor.demo@jafora.invalid', username: 'vendedor_demo', role: 'Vendedor', roleName: 'Vendedor DEMO', first: 'Ventas' },
  { email: 'inventario.demo@jafora.invalid', username: 'inventario_demo', role: 'Encargado de inventario', roleName: 'Encargado de inventario DEMO', first: 'Inventario' },
  { email: 'consulta.demo@jafora.invalid', username: 'consulta_demo', role: 'Consulta', roleName: 'Consulta DEMO', first: 'Consulta' },
];
// Contraseñas temporales ESTABLES para presentar la demo: se generan una vez por base y se guardan solo en
// .qa-android/demo/data/credenciales-demo.json (excluido de git). Nunca en código, commits ni bitácora.
const credFile = resolve(dataDir, 'credenciales-demo.json');
const savedPasswords = existsSync(credFile) ? (JSON.parse(readFileSync(credFile, 'utf8')) as { cuentas: Array<{ correo: string; contrasena: string }> }).cuentas : [];
const accounts = accountBase.map((a) => ({
  ...a,
  password: savedPasswords.find((x) => x.correo === a.email)?.contrasena ?? 'Demo' + a.role[0] + '-' + randomBytes(9).toString('base64url'),
}));
writeFileSync(
  credFile,
  JSON.stringify(
    {
      aviso: 'Cuentas FICTICIAS de la demo local de JAFORA. Solo funcionan en esta demo (127.0.0.1). No compartir fuera del equipo ni versionar.',
      cuentas: accounts.map((a) => ({ rol: a.role, usuario: a.username, correo: a.email, contrasena: a.password })),
    },
    null,
    2,
  ),
);
const adminPermissions = [
  'users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.create', 'roles.update',
  'companies.read', 'companies.update', 'branches.read', 'branches.create', 'branches.update', 'branches.delete',
  'customers.read', 'customers.create', 'customers.update', 'customers.delete', 'suppliers.read', 'suppliers.create', 'suppliers.update', 'suppliers.delete',
  'products.read', 'products.create', 'products.update', 'products.delete', 'inventory.read', 'inventory.update', 'inventory.transfer',
  'sales.read', 'sales.create', 'sales.cancel', 'sales.return', 'purchases.read', 'purchases.create', 'purchases.receive', 'purchases.cancel',
  'finance.read', 'finance.create', 'reports.read', 'crm.read', 'crm.create', 'crm.update',
];
const rolePermissions: Record<string, string[]> = {
  'Administrador de zapatería DEMO': adminPermissions,
  'Vendedor DEMO': ['products.read', 'inventory.read', 'sales.read', 'sales.create', 'customers.read', 'customers.create', 'reports.read'],
  'Encargado de inventario DEMO': ['products.read', 'products.create', 'products.update', 'inventory.read', 'inventory.update', 'inventory.transfer', 'purchases.read', 'purchases.receive', 'suppliers.read'],
  'Consulta DEMO': ['products.read', 'inventory.read', 'sales.read', 'purchases.read', 'customers.read', 'suppliers.read', 'finance.read', 'reports.read'],
};

let company = await CompanyModel.findOne({ name: COMPANY });
const firstRun = !company;
if (!company) company = await CompanyModel.create({ name: COMPANY, email: 'tienda@jafora.invalid', timezone: 'America/Mexico_City', legalName: 'Paso Bonito Calzado S.A. de C.V. (ficticia)', phone: '246 000 0000' });
const companyId = String(company._id);
let branches = await BranchModel.find({ companyId: company._id }).sort({ createdAt: 1 });
if (!branches.length)
  branches = await BranchModel.create([
    { companyId: company._id, name: 'Centro · DEMO', code: 'DEMO-CENTRO' },
    { companyId: company._id, name: 'Plaza · DEMO', code: 'DEMO-PLAZA' },
  ]);
// Roles y cuentas: se crean si faltan; en cada arranque las contraseñas sintéticas se renuevan.
for (const account of accounts) {
  // Los roles DEMO son sintéticos: sus permisos se sincronizan en cada arranque (p. ej. al añadir products.delete).
  const role =
    (await RoleModel.findOneAndUpdate({ companyId: company._id, name: account.roleName }, { permissions: rolePermissions[account.roleName] }, { returnDocument: 'after' })) ??
    (await RoleModel.create({ companyId: company._id, name: account.roleName, permissions: rolePermissions[account.roleName] }));
  const existing = await UserModel.findOne({ email: account.email });
  if (existing) {
    existing.set({ passwordHash: hashPassword(account.password), isActive: true });
    await existing.save();
  } else
    await UserModel.create({
      username: account.username,
      email: account.email,
      passwordHash: hashPassword(account.password),
      companyId: company._id,
      roleIds: [role._id],
      firstName: account.first,
      lastName: 'DEMO',
    });
}

const server = await new Promise<ReturnType<typeof app.listen>>((accept, reject) => {
  const instance = app.listen(apiPort, host, () => accept(instance));
  instance.once('error', reject);
});
// adb reverse (Android por USB) conecta con localhost del PC, que Windows resuelve como ::1.
// Se escucha también en el loopback IPv6: sigue sin ser accesible desde la red.
const serverV6 = await new Promise<ReturnType<typeof app.listen> | null>((accept) => {
  const instance = app.listen(apiPort, '::1', () => accept(instance));
  instance.once('error', () => accept(null));
});

if (firstRun) await seed();
if (!existsSync(seededMarker)) writeFileSync(seededMarker, JSON.stringify({ seededAt: new Date().toISOString() }));

async function seed() {
  const call = async (method: string, path: string, body?: unknown, token?: string, type = 'application/json') => {
    const response = await fetch(apiUrl + path, {
      method,
      headers: { 'Content-Type': type, 'X-JAFORA-Client': 'mobile', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      ...(body === undefined ? {} : { body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body) }),
    });
    const result = (await response.json()) as { data: Record<string, unknown>; message?: string };
    if (!response.ok) throw new Error(path + ': ' + response.status + ' ' + result.message);
    return result.data;
  };
  const session = await call('POST', '/auth/login', { email: accounts[0]!.email, password: accounts[0]!.password });
  const token = String(session.accessToken);
  const post = (path: string, body: Record<string, unknown>) => call('POST', path, { companyId, ...body }, token);
  const suppliers: Array<Record<string, unknown>> = [];
  for (const [name, email] of [
    ['Distribuidora Horizonte · DEMO', 'horizonte@jafora.invalid'],
    ['Calzado Mayorista del Centro · DEMO', 'mayorista@jafora.invalid'],
    ['Suelas y Pieles Tlaxcala · DEMO', 'pieles@jafora.invalid'],
  ])
    suppliers.push(await post('/suppliers', { name, email, phone: '246 100 00' + suppliers.length }));
  const customers: Array<Record<string, unknown>> = [];
  for (const name of ['Cliente mostrador DEMO', 'María Ejemplo DEMO', 'Luis Ejemplo DEMO', 'Ana Prueba DEMO', 'Jorge Muestra DEMO', 'Escuela Primaria Ficticia DEMO', 'Sofía Ejemplo DEMO', 'Carlos Demo DEMO'])
    customers.push(await post('/customers', { name, email: name.split(' ')[0]!.normalize('NFD').replace(/[^\w]/g, '').toLowerCase() + customers.length + '@cliente.invalid' }));

  // Catálogo sintético: 20 modelos ficticios (marcas inventadas), tallas mexicanas.
  type Style = { name: string; brand: string; model: string; category: string; kind: ShoeKind; price: number; cost: number; sizes: string[]; colors: string[]; demand: number; photo: boolean };
  const r = (a: number, b: number, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => String(a + i * step));
  const styles: Style[] = [
    { name: 'Tenis urbano Nube', brand: 'Paso Nube', model: 'Urbano 01', category: 'Tenis casuales', kind: 'sneaker', price: 899, cost: 420, sizes: r(24, 28), colors: ['Negro', 'Blanco', 'Gris'], demand: 9, photo: true },
    { name: 'Tenis lona Bahía', brand: 'Brisa Clara', model: 'Bahía 02', category: 'Tenis casuales', kind: 'canvas', price: 549, cost: 230, sizes: r(23, 27), colors: ['Marino', 'Rojo'], demand: 6, photo: true },
    { name: 'Tenis plataforma Alba', brand: 'Paso Nube', model: 'Alba 03', category: 'Tenis casuales', kind: 'platform', price: 999, cost: 470, sizes: r(22, 26), colors: ['Blanco', 'Rosa'], demand: 5, photo: true },
    { name: 'Zapatilla Andar', brand: 'Paso Nube', model: 'Andar 04', category: 'Tenis deportivos', kind: 'running', price: 1049, cost: 500, sizes: r(23, 27), colors: ['Blanco', 'Marino'], demand: 7, photo: true },
    { name: 'Corredor Viento', brand: 'Ruta Andina', model: 'Viento 05', category: 'Tenis deportivos', kind: 'running', price: 1349, cost: 650, sizes: r(25, 29), colors: ['Negro', 'Verde'], demand: 4, photo: true },
    { name: 'Entrenador Pulso', brand: 'Ruta Andina', model: 'Pulso 06', category: 'Tenis deportivos', kind: 'running', price: 1199, cost: 560, sizes: r(24, 28), colors: ['Gris', 'Azul'], demand: 3, photo: true },
    { name: 'Bota Sierra', brand: 'Camino Roble', model: 'Sierra 07', category: 'Botas', kind: 'boot', price: 1499, cost: 780, sizes: r(25, 28), colors: ['Café', 'Negro'], demand: 4, photo: true },
    { name: 'Bota vaquera Llano', brand: 'Camino Roble', model: 'Llano 08', category: 'Botas', kind: 'western', price: 1899, cost: 990, sizes: r(25, 29), colors: ['Miel', 'Café'], demand: 1, photo: false },
    { name: 'Botín Chelsea Urbe', brand: 'Camino Roble', model: 'Urbe 09', category: 'Botines', kind: 'chelsea', price: 1299, cost: 640, sizes: r(24, 28), colors: ['Negro', 'Café'], demand: 4, photo: true },
    { name: 'Botín tacón Aurora', brand: 'Brisa Clara', model: 'Aurora 10', category: 'Botines', kind: 'heelboot', price: 1399, cost: 700, sizes: r(22, 26), colors: ['Negro', 'Vino'], demand: 3, photo: true },
    { name: 'Zapato formal Roble', brand: 'Camino Roble', model: 'Clásico 11', category: 'Zapatos formales', kind: 'oxford', price: 1199, cost: 610, sizes: r(25, 28), colors: ['Negro', 'Café'], demand: 5, photo: true },
    { name: 'Mocasín Puerto', brand: 'Camino Roble', model: 'Puerto 12', category: 'Zapatos formales', kind: 'loafer', price: 1099, cost: 520, sizes: r(25, 27), colors: ['Miel', 'Café'], demand: 3, photo: true },
    { name: 'Zapato de vestir Gala', brand: 'Camino Roble', model: 'Gala 13', category: 'Zapatos formales', kind: 'oxford', price: 1449, cost: 720, sizes: r(25, 29), colors: ['Negro'], demand: 2, photo: false },
    { name: 'Sandalia Brisa', brand: 'Brisa Clara', model: 'Verano 14', category: 'Sandalias', kind: 'sandal', price: 549, cost: 240, sizes: r(22, 25), colors: ['Arena', 'Miel'], demand: 6, photo: true },
    { name: 'Sandalia deportiva Oleaje', brand: 'Ruta Andina', model: 'Oleaje 15', category: 'Sandalias', kind: 'sportsandal', price: 649, cost: 300, sizes: r(24, 28), colors: ['Negro', 'Azul'], demand: 3, photo: true },
    { name: 'Flat Luna', brand: 'Brisa Clara', model: 'Luna 16', category: 'Zapatos casuales', kind: 'flat', price: 649, cost: 290, sizes: r(22, 26), colors: ['Negro', 'Beige', 'Rosa'], demand: 5, photo: true },
    { name: 'Escolar Aula', brand: 'Aula Firme', model: 'Aula 17', category: 'Calzado escolar', kind: 'school', price: 699, cost: 320, sizes: r(18, 25), colors: ['Negro'], demand: 8, photo: true },
    { name: 'Escolar Colegio', brand: 'Aula Firme', model: 'Colegio 18', category: 'Calzado escolar', kind: 'maryjane', price: 649, cost: 290, sizes: r(17, 22), colors: ['Negro', 'Marino'], demand: 6, photo: true },
    { name: 'Tenis infantil Saltamontes', brand: 'Pequeño Paso', model: 'Kids 19', category: 'Calzado infantil', kind: 'kids', price: 599, cost: 260, sizes: r(16, 20), colors: ['Azul', 'Rosa'], demand: 6, photo: true },
    { name: 'Tenis infantil Chispa', brand: 'Pequeño Paso', model: 'Chispa 20', category: 'Calzado infantil', kind: 'kids', price: 649, cost: 280, sizes: r(15, 19), colors: ['Rojo', 'Morado'], demand: 4, photo: true },
  ];
  const photoSpecs = styles.flatMap((s, i) => (s.photo ? s.colors.map((color) => ({ key: `m${String(i).padStart(2, '0')}-${s.kind}-${color.normalize('NFD').replace(/[^\w]/g, '').toLowerCase()}`, kind: s.kind, color, model: i })) : []));
  const photos = await ensureDemoPhotos(resolve(output, 'photo-assets'), photoSpecs);
  const variants: Array<{ variantId: string; unitCost: number; price: number; sku: string; model: number; seq: number }> = [];
  let seqN = 0;
  for (const [index, style] of styles.entries()) {
    const code = 'PB-' + String(index + 1).padStart(2, '0');
    const product = await post('/catalog/models', {
      sku: code,
      name: style.name,
      brand: style.brand,
      model: style.model,
      category: style.category,
      description: 'Modelo ficticio para demostración. ' + (style.photo ? 'Fotografía ilustrativa generada por JAFORA.' : 'Sin fotografía: muestra el estado neutro.'),
    });
    for (const color of style.colors)
      for (const size of style.sizes) {
        const sku = code + '-' + size + '-' + color.normalize('NFD').replace(/[^\w]/g, '').toUpperCase().slice(0, 3);
        const variant = await post('/catalog/variants', {
          productId: String(product._id),
          sku,
          barcode: '7501' + String(index + 1).padStart(2, '0') + size.padStart(2, '0') + String(style.colors.indexOf(color)).padStart(2, '0'),
          sizeSystem: 'MX',
          size,
          color,
          price: style.price,
          cost: style.cost,
          minStock: 2,
        });
        variants.push({ variantId: String(variant._id), unitCost: style.cost, price: style.price, sku, model: index, seq: seqN++ });
      }
    // Fotografías: mismo endpoint que usan las personas (validación de contenido incluida).
    for (const [ci, color] of style.colors.entries()) {
      const spec = photoSpecs.find((p) => p.model === index && p.color === color);
      if (!spec) continue;
      const files = photos.get(spec.key)!;
      const photo = await call('POST', `/catalog/models/${product._id}/images?color=${encodeURIComponent(color)}${ci === 0 ? '&primary=1' : ''}`, readFileSync(files.full), token, 'image/jpeg');
      await call('POST', `/catalog/images/${photo._id}/thumbnail`, readFileSync(files.thumb), token, 'image/jpeg');
    }
  }
  // Fechas retroactivas SOLO en esta base sintética, para tendencias realistas.
  const day = 86400000;
  const backdate = async (collection: string, id: unknown, at: Date) => {
    const _id = new mongoose.Types.ObjectId(String(id));
    const set = { $set: { createdAt: at, updatedAt: at } };
    await mongoose.connection.collection(collection).updateOne({ _id }, set);
    await mongoose.connection.collection('financeentries').updateMany({ sourceId: _id }, set);
    await mongoose.connection.collection('inventorymovements').updateMany({ referenceId: _id }, set);
  };
  const stockLeft = new Map<string, number>();
  for (const [index, branch] of branches.entries()) {
    const items = variants
      .map((v) => {
        // Algunas combinaciones agotadas (sin compra) y otras con existencia baja.
        const out = v.seq % 13 === 5 || (index === 1 && v.seq % 7 === 3);
        const quantity = out ? 0 : index === 0 ? 2 + ((v.seq * 7) % 6) : v.seq % 4 === 0 ? 1 : 2 + (v.seq % 3);
        stockLeft.set(branch._id + ':' + v.variantId, quantity);
        return { variantId: v.variantId, unitCost: v.unitCost, quantity };
      })
      .filter((i) => i.quantity > 0);
    for (let part = 0; part < 3; part++) {
      const chunk = items.filter((_, i) => i % 3 === part);
      const purchase = await post('/purchases', { branchId: String(branch._id), supplierId: String(suppliers[part]!._id), idempotencyKey: randomUUID(), items: chunk });
      await backdate('purchases', purchase._id, new Date(Date.now() - (52 - part * 3 - index) * day));
    }
  }
  let seedN = 7;
  const rand = () => (seedN = (seedN * 9301 + 49297) % 233280) / 233280;
  const weighted = variants.flatMap((v) => Array(styles[v.model]!.demand).fill(v) as typeof variants);
  const methods = ['cash', 'card', 'transfer'];
  const sell = async (at: Date, branchIndex?: number) => {
    const branch = branches[branchIndex ?? (rand() < 0.62 ? 0 : 1)]!;
    const lines: Array<{ variantId: string; quantity: number }> = [];
    for (let k = 0; k < (rand() < 0.25 ? 2 : 1); k++) {
      for (let tries = 0; tries < 6; tries++) {
        const v = weighted[Math.floor(rand() * weighted.length)]!;
        const key = branch._id + ':' + v.variantId;
        if ((stockLeft.get(key) ?? 0) > 0 && !lines.some((l) => l.variantId === v.variantId)) {
          stockLeft.set(key, stockLeft.get(key)! - 1);
          lines.push({ variantId: v.variantId, quantity: 1 });
          break;
        }
      }
    }
    if (!lines.length) return;
    const sale = await post('/sales', {
      branchId: String(branch._id),
      ...(rand() < 0.45 ? { customerId: String(customers[Math.floor(rand() * customers.length)]!._id) } : {}),
      idempotencyKey: randomUUID(),
      items: lines,
      discount: rand() < 0.12 ? 50 : 0,
      paymentMethod: methods[Math.floor(rand() * 3)],
    });
    if (at.getTime() < Date.now()) await backdate('sales', sale._id, at);
  };
  for (let n = 0; n < 150; n++) {
    const daysAgo = Math.floor(Math.pow(rand(), 1.25) * 44);
    const at = new Date(Date.now() - daysAgo * day);
    at.setUTCHours(16 + Math.floor(rand() * 9), Math.floor(rand() * 60), 0, 0); // 10:00–18:59 hora del centro
    await sell(at);
  }
  // Dos ventas cerca de medianoche (hora de Ciudad de México) para comprobar el agrupamiento por día local.
  const nearMidnight = new Date(Date.now() - 3 * day);
  nearMidnight.setUTCHours(5, 40, 0, 0); // 23:40 del día anterior en Ciudad de México (UTC-6)
  await sell(nearMidnight, 0);
  await sell(new Date(nearMidnight.getTime() + 40 * 60000), 0); // 00:20 del día siguiente local
  const expenses: Array<[string, number, number]> = [
    ['Renta local Centro', 6500, 40], ['Renta local Plaza', 4800, 38], ['Nómina quincenal', 9200, 30], ['Servicios (luz y agua)', 1350, 24],
    ['Publicidad en redes', 900, 18], ['Nómina quincenal', 9200, 15], ['Papelería y bolsas', 420, 9], ['Renta local Centro', 6500, 10],
  ];
  for (const [category, amount, ago] of expenses) {
    const entry = await post('/finance', { branchId: String(branches[0]!._id), type: 'expense', category: category + ' DEMO', description: 'Gasto ficticio de operación', amount, idempotencyKey: randomUUID() });
    await backdate('financeentries', entry._id, new Date(Date.now() - ago * day));
  }
  for (const [i, subject] of ['Avisar llegada de Bota Sierra talla 27', 'Confirmar apartado de Flat Luna talla 24', 'Cotizar 30 pares de Escolar Aula'].entries())
    await post('/crm/interactions', {
      customerId: String(customers[i + 1]!._id),
      type: i === 1 ? 'call' : 'follow_up',
      subject,
      status: 'open',
      nextActionAt: new Date(Date.now() + (i === 1 ? -1 : 2) * day).toISOString(),
    });
  const order = await post('/purchase-orders', {
    branchId: String(branches[1]!._id),
    supplierId: String(suppliers[0]!._id),
    items: variants.slice(0, 3).map((v) => ({ variantId: v.variantId, unitCost: v.unitCost, quantity: 5 })),
    note: 'Pedido sintético con recepción parcial',
    idempotencyKey: randomUUID(),
  });
  await post('/purchase-orders/' + order._id + '/receive', { lines: [{ line: 0, quantity: 2 }], reason: 'Recepción ficticia de demostración', idempotencyKey: randomUUID() });
  await post('/purchase-orders', {
    branchId: String(branches[0]!._id),
    supplierId: String(suppliers[1]!._id),
    items: variants.filter((v) => v.model === 16).slice(0, 4).map((v) => ({ variantId: v.variantId, unitCost: v.unitCost, quantity: 6 })),
    note: 'Reposición de temporada escolar (pendiente de recibir)',
    idempotencyKey: randomUUID(),
  });
  console.warn(`Demo sembrada: ${styles.length} modelos, ${variants.length} variantes, ${photoSpecs.length} fotografías.`);
}

// --api-only: solo la API (p. ej. pruebas Android en un equipo con poca memoria); no inicia la web.
const apiOnly = process.argv.includes('--api-only');
const web = apiOnly
  ? null
  : await createServer({
  root: resolve('apps/web'),
  configFile: resolve('apps/web/vite.config.ts'),
  server: { port: webPort, host, strictPort: true },
});
await web?.listen();
mkdirSync(output, { recursive: true });
writeFileSync(
  resolve(output, 'session.json'),
  JSON.stringify(
    {
      purpose: 'Synthetic loopback demo only — credenciales locales, no versionar ni compartir',
      pid: process.pid,
      webUrl: apiOnly ? null : webUrl,
      apiOnly,
      apiUrl,
      companyId,
      branchIds: branches.map((b) => String(b._id)),
      dataDir,
      accounts: accounts.map(({ email, username, password, role }) => ({ email, username, password, role })),
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);
console.warn('DEMO READY: ' + webUrl + ' | API ' + apiUrl + ' | base sintética persistente en ' + dataDir);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await web?.close();
  server.close();
  serverV6?.close();
  await mongoose.disconnect();
  await db.stop({ doCleanup: false, force: false });
  process.exit(0);
};
// Parada ordenada en Windows (donde Stop-Process no envía señales): npm run demo:stop crea esta solicitud.
const stopRequest = resolve(output, 'stop.request');
if (existsSync(stopRequest)) rmSync(stopRequest);
setInterval(() => {
  if (existsSync(stopRequest)) {
    rmSync(stopRequest);
    console.warn('Solicitud de parada recibida; cerrando la base de demostración…');
    void stop();
  }
}, 1500).unref();
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
