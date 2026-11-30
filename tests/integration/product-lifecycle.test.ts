// Archivar, reactivar y eliminar productos de forma segura (modelos de calzado y productos del registro anterior).
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let M: {
  Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
  Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
  User: typeof import('../../apps/api/src/models/User.js').UserModel;
  Product: typeof import('../../apps/api/src/models/Product.js').ProductModel;
  Variant: typeof import('../../apps/api/src/models/ProductVariant.js').ProductVariantModel;
  Image: typeof import('../../apps/api/src/models/ProductImage.js').ProductImageModel;
  Reservation: typeof import('../../apps/api/src/models/SkuReservation.js').SkuReservationModel;
  Sale: typeof import('../../apps/api/src/models/Sale.js').SaleModel;
  Audit: typeof import('../../apps/api/src/models/AuditLog.js').AuditLogModel;
};
let security: typeof import('../../apps/api/src/utils/security.js');
const mediaDir = mkdtempSync(join(tmpdir(), 'jafora-lifecycle-media-'));
const auth = (t: string) => ({ Authorization: 'Bearer ' + t });

const png = () => {
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc(body), 8 + data.length);
    return out;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(100, 0);
  ihdr.writeUInt32BE(80, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.alloc(301 * 80))), chunk('IEND', Buffer.alloc(0))]);
};

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  process.env.MEDIA_DIR = mediaDir;
  ({ app } = await import('../../apps/api/src/app.js'));
  M = {
    Company: (await import('../../apps/api/src/models/Company.js')).CompanyModel,
    Role: (await import('../../apps/api/src/models/Role.js')).RoleModel,
    User: (await import('../../apps/api/src/models/User.js')).UserModel,
    Product: (await import('../../apps/api/src/models/Product.js')).ProductModel,
    Variant: (await import('../../apps/api/src/models/ProductVariant.js')).ProductVariantModel,
    Image: (await import('../../apps/api/src/models/ProductImage.js')).ProductImageModel,
    Reservation: (await import('../../apps/api/src/models/SkuReservation.js')).SkuReservationModel,
    Sale: (await import('../../apps/api/src/models/Sale.js')).SaleModel,
    Audit: (await import('../../apps/api/src/models/AuditLog.js')).AuditLogModel,
  };
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
}, 120000);
afterEach(async () => {
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
  rmSync(mediaDir, { recursive: true, force: true });
});

let seq = 0;
async function tenant(permissions = ['products.read', 'products.create', 'products.update', 'products.delete']) {
  const n = ++seq;
  const company = await M.Company.create({ name: 'Zapatería sintética ' + n });
  const role = await M.Role.create({ name: 'Rol ' + n, companyId: company._id, permissions });
  const user = await M.User.create({
    username: 'vida' + n,
    email: 'vida' + n + '@example.invalid',
    passwordHash: security.hashPassword('SyntheticPassword123'),
    companyId: company._id,
    roleIds: [role._id],
  });
  return { companyId: String(company._id), token: security.createToken(String(user._id), 'access') };
}
type Tenant = Awaited<ReturnType<typeof tenant>>;
async function styleWithVariantAndPhoto(a: Tenant, sku = 'MANGO-1') {
  const m = await request(app).post('/api/v1/catalog/models').set(auth(a.token)).send({ companyId: a.companyId, sku, name: 'Modelo de prueba mango', brand: 'Prueba', model: 'Uno', category: 'Pruebas' });
  expect(m.status).toBe(201);
  const v = await request(app).post('/api/v1/catalog/variants').set(auth(a.token)).send({ companyId: a.companyId, productId: m.body.data._id, sku: sku + '-25-NEG', sizeSystem: 'MX', size: '25', color: 'Negro', price: 999, cost: 400 });
  expect(v.status).toBe(201);
  const img = await request(app).post(`/api/v1/catalog/models/${m.body.data._id}/images`).set(auth(a.token)).set('Content-Type', 'image/png').send(png());
  expect(img.status).toBe(201);
  return { id: m.body.data._id as string, variantId: v.body.data._id as string };
}
const files = (companyId: string) => {
  try {
    return readdirSync(join(mediaDir, companyId.toLowerCase()));
  } catch {
    return [];
  }
};

describe('ciclo de vida de productos', () => {
  it('un modelo sin historial se elimina con sus variantes, fotos, reservas de SKU y archivos; queda en auditoría', async () => {
    const a = await tenant();
    const { id } = await styleWithVariantAndPhoto(a);
    const use = await request(app).get(`/api/v1/catalog/models/${id}/usage`).set(auth(a.token));
    expect(use.status).toBe(200);
    expect(use.body.data).toMatchObject({ variantes: 1, fotografias: 1, ventas: 0, existencias: 0, eliminable: true, motivos: [] });
    expect(files(a.companyId).length).toBeGreaterThan(0);

    const del = await request(app).delete(`/api/v1/catalog/models/${id}`).set(auth(a.token));
    expect(del.status).toBe(200);
    expect(del.body.message).toBe('«Modelo de prueba mango» eliminado');
    expect(await M.Product.countDocuments({ _id: id })).toBe(0);
    expect(await M.Variant.countDocuments({ productId: id })).toBe(0);
    expect(await M.Image.countDocuments({ productId: id })).toBe(0);
    expect(await M.Reservation.countDocuments({ companyId: a.companyId })).toBe(0);
    expect(files(a.companyId)).toHaveLength(0);
    const log = await M.Audit.findOne({ action: 'catalog.model.delete' }).lean();
    expect(log?.metadata).toMatchObject({ sku: 'MANGO-1', name: 'Modelo de prueba mango', variantes: 1, fotografias: 1 });
    // El SKU vuelve a estar disponible.
    expect((await request(app).post('/api/v1/catalog/models').set(auth(a.token)).send({ companyId: a.companyId, sku: 'MANGO-1', name: 'Otro', brand: 'B', model: 'M', category: 'C' })).status).toBe(201);
  });

  it('con ventas no se elimina (409) y sugiere archivar; archivar y reactivar conservan todo', async () => {
    const a = await tenant();
    const { id, variantId } = await styleWithVariantAndPhoto(a);
    await M.Sale.create({ companyId: a.companyId, branchId: new mongoose.Types.ObjectId(), items: [{ productId: id, variantId, quantity: 1, unitPrice: 999, subtotal: 999 }], total: 999 });
    const use = await request(app).get(`/api/v1/catalog/models/${id}/usage`).set(auth(a.token));
    expect(use.body.data).toMatchObject({ ventas: 1, eliminable: false, motivos: ['1 venta'] });
    const del = await request(app).delete(`/api/v1/catalog/models/${id}`).set(auth(a.token));
    expect(del.status).toBe(409);
    expect(del.body.message).toBe('No se puede eliminar: tiene 1 venta. Archívalo para ocultarlo sin perder el historial.');
    expect(await M.Product.countDocuments({ _id: id })).toBe(1);
    expect(await M.Variant.countDocuments({ productId: id })).toBe(1);

    const archive = await request(app).patch(`/api/v1/catalog/models/${id}`).set(auth(a.token)).send({ isActive: false });
    expect(archive.status).toBe(200);
    const actives = await request(app).get('/api/v1/catalog/models').set(auth(a.token)).query({ companyId: a.companyId, active: 'true' });
    expect(actives.body.data.items).toHaveLength(0);
    const archived = await request(app).get('/api/v1/catalog/models').set(auth(a.token)).query({ companyId: a.companyId, active: 'false' });
    expect(archived.body.data.items.map((m: { _id: string }) => m._id)).toEqual([id]);
    expect((await request(app).patch(`/api/v1/catalog/models/${id}`).set(auth(a.token)).send({ isActive: true })).status).toBe(200);
    expect(await M.Image.countDocuments({ productId: id })).toBe(1);
  });

  it('sin el permiso products.delete no se elimina (403); otra empresa no puede ver ni borrar (404)', async () => {
    const a = await tenant();
    const { id } = await styleWithVariantAndPhoto(a);
    const editor = await tenant(['products.read', 'products.update']);
    // El editor es de otra empresa: ni siquiera encuentra el modelo.
    expect((await request(app).get(`/api/v1/catalog/models/${id}/usage`).set(auth(editor.token))).status).toBe(404);
    const other = await tenant();
    expect((await request(app).delete(`/api/v1/catalog/models/${id}`).set(auth(other.token))).status).toBe(404);
    // Misma empresa sin products.delete.
    const role = await M.Role.create({ name: 'Editor', companyId: a.companyId, permissions: ['products.read', 'products.update'] });
    const user = await M.User.create({ username: 'editor', email: 'editor@example.invalid', passwordHash: security.hashPassword('SyntheticPassword123'), companyId: a.companyId, roleIds: [role._id] });
    const t = security.createToken(String(user._id), 'access');
    expect((await request(app).get(`/api/v1/catalog/models/${id}/usage`).set(auth(t))).status).toBe(200);
    expect((await request(app).delete(`/api/v1/catalog/models/${id}`).set(auth(t))).status).toBe(403);
    expect(await M.Product.countDocuments({ _id: id })).toBe(1);
  });

  it('producto del registro anterior: se elimina si no tiene historial y se protege si lo tiene', async () => {
    const a = await tenant();
    const free = await M.Product.create({ companyId: a.companyId, sku: 'MANGO', name: 'mango', price: 10, cost: 5 });
    const used = await M.Product.create({ companyId: a.companyId, sku: 'PERA', name: 'pera', price: 10, cost: 5 });
    await M.Sale.create({ companyId: a.companyId, branchId: new mongoose.Types.ObjectId(), items: [{ productId: used._id, quantity: 2, unitPrice: 10, subtotal: 20 }], total: 20 });
    expect((await request(app).get(`/api/v1/products/${free._id}/usage`).set(auth(a.token))).body.data.eliminable).toBe(true);
    // La ruta de modelos no toca productos del registro anterior.
    expect((await request(app).delete(`/api/v1/catalog/models/${free._id}`).set(auth(a.token))).status).toBe(404);
    const del = await request(app).delete(`/api/v1/products/${free._id}`).set(auth(a.token));
    expect(del.status).toBe(200);
    expect(await M.Product.countDocuments({ _id: free._id })).toBe(0);
    const blocked = await request(app).delete(`/api/v1/products/${used._id}`).set(auth(a.token));
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/1 venta/);
    expect(await M.Product.countDocuments({ _id: used._id })).toBe(1);
  });
});
