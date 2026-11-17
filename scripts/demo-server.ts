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
const variants: Array<{ variantId: string; unitCost: number }> = [];
for (const [index, style] of [
  {
    name: 'Tenis urbano Nube',
    brand: 'Paso Nube',
    model: 'Urbano 01',
    category: 'Deportivo',
    price: 899,
    cost: 420,
  },
  {
    name: 'Zapato formal Roble',
    brand: 'Camino Roble',
    model: 'Clásico 02',
    category: 'Formal',
    price: 1199,
    cost: 610,
  },
  {
    name: 'Sandalia Brisa',
    brand: 'Brisa Clara',
    model: 'Verano 03',
    category: 'Casual',
    price: 549,
    cost: 240,
  },
].entries()) {
  const product = await post('/catalog/models', {
    sku: 'DEMO-MOD-' + index,
    name: style.name,
    brand: style.brand,
    model: style.model,
    category: style.category,
    description: 'Artículo ficticio para demostración local. Sin fotografía externa.',
  });
  for (const size of ['24', '26'])
    for (const color of ['Negro', 'Arena']) {
      const variant = await post('/catalog/variants', {
        productId: String(product._id),
        sku: 'DEMO-' + index + '-' + size + '-' + color.toUpperCase(),
        barcode: 'DEMO' + index + size + color.toUpperCase(),
        sizeSystem: 'MX',
        size,
        color,
        price: style.price,
        cost: style.cost,
        minStock: 3,
      });
      variants.push({ variantId: String(variant._id), unitCost: style.cost });
    }
}
for (const [index, branch] of branches.entries())
  await post('/purchases', {
    branchId: String(branch._id),
    supplierId: String(supplier._id),
    idempotencyKey: randomUUID(),
    items: variants.map((v, i) => ({ ...v, quantity: index === 0 ? 8 : i % 3 === 0 ? 2 : 5 })),
  });
for (let i = 0; i < 3; i++)
  await post('/sales', {
    branchId: String(branches[0]!._id),
    customerId: String(customers[i]!._id),
    idempotencyKey: randomUUID(),
    items: [
      { variantId: variants[i * 3]!.variantId, quantity: 1 },
      { variantId: variants[i * 3 + 1]!.variantId, quantity: 1 },
    ],
    discount: i === 1 ? 50 : 0,
    paymentMethod: i === 0 ? 'cash' : i === 1 ? 'card' : 'transfer',
  });
await post('/finance', {
  branchId: String(branches[0]!._id),
  type: 'expense',
  category: 'Servicios DEMO',
  description: 'Gasto ficticio de operación',
  amount: 350,
  idempotencyKey: randomUUID(),
});
const order = await post('/purchase-orders', {
  branchId: String(branches[1]!._id),
  supplierId: String(supplier._id),
  items: variants.slice(0, 3).map((v) => ({ ...v, quantity: 5 })),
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
  await mongoose.disconnect();
  await db.stop();
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
