// Local-only E2E fixture. Never uses an existing MongoDB URI or real data.
import { randomBytes } from 'node:crypto';
import { resolve } from 'node:path';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createServer } from 'vite';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomBytes(48).toString('base64url');
process.env.JWT_REFRESH_SECRET = randomBytes(48).toString('base64url');
process.env.CORS_ORIGINS = 'http://127.0.0.1:5178';
process.env.WEB_URL = 'http://127.0.0.1:5178';
process.env.VITE_API_URL = 'http://127.0.0.1:4610/api/v1';
delete process.env.RESEND_API_KEY;
delete process.env.BOOTSTRAP_TOKEN;
// Fotografías de las pruebas en una carpeta temporal propia (nunca en el almacenamiento real).
process.env.MEDIA_DIR = (await import('node:fs')).mkdtempSync((await import('node:path')).join((await import('node:os')).tmpdir(), 'jafora-e2e-media-'));
const db = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
  instanceOpts: [{ launchTimeout: 60000 }],
});
process.env.MONGODB_URI = db.getUri();
const { app } = await import('../apps/api/src/app.js');
const { CompanyModel } = await import('../apps/api/src/models/Company.js');
const { BranchModel } = await import('../apps/api/src/models/Branch.js');
const { ProductModel } = await import('../apps/api/src/models/Product.js');
const { InventoryModel } = await import('../apps/api/src/models/Inventory.js');
const { RoleModel } = await import('../apps/api/src/models/Role.js');
const { UserModel } = await import('../apps/api/src/models/User.js');
const { hashPassword } = await import('../apps/api/src/utils/security.js');
await mongoose.connect(db.getUri());
await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).init()));
const company = await CompanyModel.create({ name: 'Zapateria sintetica E2E' });
const branch = await BranchModel.create({
  companyId: company._id,
  name: 'Sucursal de prueba',
  code: 'E2E',
});
const product = await ProductModel.create({
  companyId: company._id,
  sku: 'E2E-SHOE',
  name: 'Calzado sintetico E2E',
  price: 100,
  cost: 40,
  minStock: 2,
});
await InventoryModel.create({
  companyId: company._id,
  branchId: branch._id,
  productId: product._id,
  quantity: 10,
});
const seller = await RoleModel.create({
  name: 'Vendedor E2E',
  companyId: company._id,
  permissions: ['sales.read', 'sales.create', 'inventory.read', 'reports.read'],
});
const admin = await RoleModel.create({ name: 'Plataforma E2E', permissions: ['*'] });
for (const [username, role, companyId] of [
  ['seller', seller, company._id],
  ['admin', admin, null],
] as const) {
  await UserModel.create({
    username,
    email: username + '@e2e.invalid',
    passwordHash: hashPassword('SyntheticE2E123'),
    roleIds: [role._id],
    companyId,
  });
}
const server = app.listen(4610, '127.0.0.1');
const web = await createServer({
  root: resolve('apps/web'),
  configFile: resolve('apps/web/vite.config.ts'),
  server: { port: 5178, host: '127.0.0.1', strictPort: true },
});
await web.listen();
console.warn('Isolated E2E API/Web ready on loopback; synthetic database only.');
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
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
