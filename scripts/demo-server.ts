// Local synthetic demonstration. Never reads an existing database URI.
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer as tcpServer } from 'node:net';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createServer } from 'vite';

const host = '127.0.0.1';
const choosePort = async (first: number) => {
  for (let port = first; port < first + 10; port++) {
    const available = await new Promise<boolean>((accept, reject) => {
      const probe = tcpServer();
      probe.once('error', (error: NodeJS.ErrnoException) =>
        error.code === 'EADDRINUSE' ? accept(false) : reject(error),
      );
      probe.listen(port, host, () => probe.close(() => accept(true)));
    });
    if (available) return port;
  }
  throw new Error('No hay puertos locales libres en el rango de demostración');
};
const apiPort = await choosePort(4000),
  webPort = await choosePort(5173);
const webUrl = 'http://' + host + ':' + webPort,
  apiUrl = 'http://' + host + ':' + apiPort + '/api/v1';
process.env.NODE_ENV = 'test';
process.env.PORT = String(apiPort);
process.env.JWT_SECRET = randomBytes(48).toString('base64url');
process.env.JWT_REFRESH_SECRET = randomBytes(48).toString('base64url');
process.env.CORS_ORIGINS = webUrl;
process.env.WEB_URL = webUrl;
process.env.VITE_API_URL = apiUrl;
process.env.RESEND_API_KEY = '';
process.env.BOOTSTRAP_TOKEN = '';
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 60000 }],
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
const company = await CompanyModel.create({
  name: 'Zapatería Paso Bonito · DEMO',
  email: 'tienda@jafora.invalid',
});
const branches = await BranchModel.create([
  { companyId: company._id, name: 'Centro · DEMO', code: 'DEMO-CENTRO' },
  { companyId: company._id, name: 'Plaza · DEMO', code: 'DEMO-PLAZA' },
]);
const permissions = [
  'users.read',
  'users.create',
  'users.update',
  'roles.read',
  'roles.create',
  'roles.update',
  'companies.read',
  'companies.update',
  'branches.read',
  'branches.create',
  'branches.update',
  'customers.read',
  'customers.create',
  'customers.update',
  'suppliers.read',
  'suppliers.create',
  'suppliers.update',
  'products.read',
  'products.create',
  'products.update',
  'inventory.read',
  'inventory.update',
  'inventory.transfer',
  'sales.read',
  'sales.create',
  'sales.cancel',
  'sales.return',
  'purchases.read',
  'purchases.create',
  'purchases.receive',
  'purchases.cancel',
  'finance.read',
  'finance.create',
  'reports.read',
  'crm.read',
  'crm.create',
  'crm.update',
];
const roles = await RoleModel.create([
  { companyId: company._id, name: 'Administrador de zapatería DEMO', permissions },
  {
    companyId: company._id,
    name: 'Vendedor DEMO',
    permissions: [
      'products.read',
      'inventory.read',
      'sales.read',
      'sales.create',
      'customers.read',
      'customers.create',
      'reports.read',
    ],
  },
]);
const accounts = [
  {
    email: 'admin.demo@jafora.invalid',
    username: 'admin_demo',
    password: 'DemoA-' + randomBytes(9).toString('base64url'),
    role: 'Administrador',
  },
  {
    email: 'vendedor.demo@jafora.invalid',
    username: 'vendedor_demo',
    password: 'DemoV-' + randomBytes(9).toString('base64url'),
    role: 'Vendedor',
  },
];
for (let i = 0; i < accounts.length; i++)
  await UserModel.create({
    username: accounts[i]!.username,
    email: accounts[i]!.email,
    passwordHash: hashPassword(accounts[i]!.password),
    companyId: company._id,
    roleIds: [roles[i]!._id],
    firstName: i === 0 ? 'Administración' : 'Ventas',
    lastName: 'DEMO',
  });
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
const request = async (path: string, body?: unknown, token?: string) => {
  const response = await fetch(apiUrl + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-JAFORA-Client': 'mobile',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = (await response.json()) as { data: Record<string, unknown>; message?: string };
  if (!response.ok) throw new Error(path + ': ' + response.status + ' ' + result.message);
  return result.data;
};
const session = await request('/auth/login', {
  email: accounts[0]!.email,
  password: accounts[0]!.password,
});
const token = String(session.accessToken),
  companyId = String(company._id);
const post = (path: string, body: Record<string, unknown>) =>
  request(path, { companyId, ...body }, token);
const supplier = await post('/suppliers', {
  name: 'Distribuidora Horizonte · DEMO',
  email: 'proveedor@jafora.invalid',
});
const customers = [];
for (const name of ['Cliente mostrador DEMO', 'María Ejemplo DEMO', 'Luis Ejemplo DEMO'])
  customers.push(await post('/customers', { name }));
// Catálogo sintético representativo de una zapatería (marcas y modelos ficticios).
const variants: Array<{ variantId: string; unitCost: number; price: number; sku: string }> = [];
const styles = [
  { name: 'Tenis urbano Nube', brand: 'Paso Nube', model: 'Urbano 01', category: 'Deportivo', price: 899, cost: 420, sizes: ['24', '25', '26', '27', '28'], colors: ['Negro', 'Blanco', 'Gris'] },
  { name: 'Zapato formal Roble', brand: 'Camino Roble', model: 'Clásico 02', category: 'Formal', price: 1199, cost: 610, sizes: ['25', '26', '27', '28'], colors: ['Negro', 'Café'] },
  { name: 'Sandalia Brisa', brand: 'Brisa Clara', model: 'Verano 03', category: 'Casual', price: 549, cost: 240, sizes: ['22', '23', '24', '25'], colors: ['Arena', 'Miel'] },
  { name: 'Bota Sierra', brand: 'Camino Roble', model: 'Sierra 04', category: 'Botas', price: 1499, cost: 780, sizes: ['25', '26', '27', '28'], colors: ['Café', 'Negro'] },
  { name: 'Flat Luna', brand: 'Brisa Clara', model: 'Luna 05', category: 'Casual', price: 649, cost: 290, sizes: ['22', '23', '24', '25', '26'], colors: ['Negro', 'Beige', 'Rosa'] },
  { name: 'Tenis infantil Saltamontes', brand: 'Paso Nube', model: 'Kids 06', category: 'Infantil', price: 599, cost: 260, sizes: ['16', '17', '18', '19', '20'], colors: ['Azul', 'Rosa'] },
  { name: 'Mocasín Puerto', brand: 'Camino Roble', model: 'Puerto 07', category: 'Formal', price: 1099, cost: 520, sizes: ['25', '26', '27'], colors: ['Miel', 'Café'] },
  { name: 'Zapatilla Andar', brand: 'Paso Nube', model: 'Andar 08', category: 'Deportivo', price: 1049, cost: 500, sizes: ['23', '24', '25', '26', '27'], colors: ['Blanco', 'Marino'] },
];
for (const [index, style] of styles.entries()) {
  const product = await post('/catalog/models', {
    sku: 'DEMO-MOD-' + index,
    name: style.name,
    brand: style.brand,
    model: style.model,
    category: style.category,
    description: 'Artículo ficticio para demostración local. Sin fotografía externa.',
  });
  for (const size of style.sizes)
    for (const color of style.colors) {
      const sku = 'DEMO-' + index + '-' + size + '-' + color.toUpperCase().slice(0, 3);
      const variant = await post('/catalog/variants', {
        productId: String(product._id),
        sku,
        barcode: '750' + String(index) + size + String(style.colors.indexOf(color)).padStart(2, '0'),
        sizeSystem: 'MX',
        size,
        color,
        price: style.price,
        cost: style.cost,
        minStock: 2,
      });
      variants.push({ variantId: String(variant._id), unitCost: style.cost, price: style.price, sku });
    }
}
// Fechas retroactivas SOLO en la base efímera de demostración, para tendencias realistas.
const day = 86400000;
const backdate = async (collection: string, id: unknown, at: Date) => {
  const _id = new mongoose.Types.ObjectId(String(id));
  const set = { $set: { createdAt: at, updatedAt: at } };
  await mongoose.connection.collection(collection).updateOne({ _id }, set);
  await mongoose.connection.collection('financeentries').updateMany({ sourceId: _id }, set);
  await mongoose.connection.collection('inventorymovements').updateMany({ referenceId: _id }, set);
};
const stockLeft = new Map<string, number>();
let seed = 7;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
for (const [index, branch] of branches.entries()) {
  const items = variants.map((v, i) => {
    const quantity = index === 0 ? 3 + ((i * 7) % 6) : (i % 4 === 0 ? 1 : 2 + (i % 3));
    stockLeft.set(branch._id + ':' + v.variantId, quantity);
    return { variantId: v.variantId, unitCost: v.unitCost, quantity };
  });
  const purchase = await post('/purchases', {
    branchId: String(branch._id),
    supplierId: String(supplier._id),
    idempotencyKey: randomUUID(),
    items,
  });
  await backdate('purchases', purchase._id, new Date(Date.now() - 34 * day));
}
const methods = ['cash', 'card', 'transfer'];
for (let n = 0; n < 72; n++) {
  const branch = branches[rand() < 0.62 ? 0 : 1]!;
  const lines: Array<{ variantId: string; quantity: number }> = [];
  for (let k = 0; k < (rand() < 0.3 ? 2 : 1); k++) {
    const v = variants[Math.floor(rand() * variants.length)]!;
    const key = branch._id + ':' + v.variantId;
    if ((stockLeft.get(key) ?? 0) > 0 && !lines.some((l) => l.variantId === v.variantId)) {
      stockLeft.set(key, stockLeft.get(key)! - 1);
      lines.push({ variantId: v.variantId, quantity: 1 });
    }
  }
  if (!lines.length) continue;
  const sale = await post('/sales', {
    branchId: String(branch._id),
    ...(rand() < 0.4 ? { customerId: String(customers[Math.floor(rand() * customers.length)]!._id) } : {}),
    idempotencyKey: randomUUID(),
    items: lines,
    discount: rand() < 0.15 ? 50 : 0,
    paymentMethod: methods[Math.floor(rand() * 3)],
  });
  const daysAgo = Math.floor(Math.pow(rand(), 1.3) * 29);
  const at = new Date(Date.now() - daysAgo * day);
  at.setUTCHours(15 + Math.floor(rand() * 9), Math.floor(rand() * 60), 0, 0);
  if (at.getTime() < Date.now()) await backdate('sales', sale._id, at);
}
for (const [i, amount] of [4800, 1200, 350].entries()) {
  const entry = await post('/finance', {
    branchId: String(branches[0]!._id),
    type: 'expense',
    category: ['Renta DEMO', 'Nómina parcial DEMO', 'Servicios DEMO'][i]!,
    description: 'Gasto ficticio de operación',
    amount,
    idempotencyKey: randomUUID(),
  });
  await backdate('financeentries', entry._id, new Date(Date.now() - (20 - i * 8) * day));
}
for (const [i, subject] of ['Avisar llegada de Bota Sierra talla 27', 'Confirmar apartado de Flat Luna talla 24'].entries())
  await post('/crm/interactions', {
    customerId: String(customers[i + 1]!._id),
    type: i ? 'call' : 'follow_up',
    subject,
    status: 'open',
    nextActionAt: new Date(Date.now() + (i ? -1 : 2) * day).toISOString(),
  });
const order = await post('/purchase-orders', {
  branchId: String(branches[1]!._id),
  supplierId: String(supplier._id),
  items: variants.slice(0, 3).map((v) => ({ variantId: v.variantId, unitCost: v.unitCost, quantity: 5 })),
  note: 'Pedido sintético con recepción parcial',
  idempotencyKey: randomUUID(),
});
await post('/purchase-orders/' + order._id + '/receive', {
  lines: [{ line: 0, quantity: 2 }],
  reason: 'Recepción ficticia de demostración',
  idempotencyKey: randomUUID(),
});
const web = await createServer({
  root: resolve('apps/web'),
  configFile: resolve('apps/web/vite.config.ts'),
  server: { port: webPort, host, strictPort: true },
});
await web.listen();
const output = resolve('.qa-android/demo');
mkdirSync(output, { recursive: true });
writeFileSync(
  resolve(output, 'session.json'),
  JSON.stringify(
    {
      purpose: 'Synthetic loopback demo only',
      pid: process.pid,
      webUrl,
      apiUrl,
      companyId,
      branchIds: branches.map((b) => String(b._id)),
      accounts,
      startedAt: new Date().toISOString(),
    },
    null,
    2,
  ),
);
console.warn(
  'DEMO READY: ' + webUrl + ' | API ' + apiUrl + ' | synthetic private replica set only',
);
let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  await web.close();
  server.close();
  serverV6?.close();
  await mongoose.disconnect();
  await db.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
