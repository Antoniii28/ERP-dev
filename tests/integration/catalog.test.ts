import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Product: typeof import('../../apps/api/src/models/Product.js').ProductModel;
let Variant: typeof import('../../apps/api/src/models/ProductVariant.js').ProductVariantModel;
let Reservation: typeof import('../../apps/api/src/models/SkuReservation.js').SkuReservationModel;
let security: typeof import('../../apps/api/src/utils/security.js');
const headers = (token: string) => ({ Authorization: 'Bearer ' + token });
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ CompanyModel: Company } = await import('../../apps/api/src/models/Company.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  ({ ProductModel: Product } = await import('../../apps/api/src/models/Product.js'));
  ({ ProductVariantModel: Variant } = await import('../../apps/api/src/models/ProductVariant.js'));
  ({ SkuReservationModel: Reservation } =
    await import('../../apps/api/src/models/SkuReservation.js'));
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
}, 120000);
beforeEach(async () => {
  await Promise.all([Product.syncIndexes(), Variant.syncIndexes(), Reservation.syncIndexes()]);
});
afterEach(async () => {
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
async function tenant(
  name = 'A',
  permissions = [
    'products.read',
    'products.create',
    'products.update',
    'inventory.update',
    'sales.create',
  ],
) {
  const company = await Company.create({ name: 'Synthetic company ' + name });
  const role = await Role.create({ name: 'Catalog ' + name, companyId: company._id, permissions });
  const user = await User.create({
    username: 'catalog' + name,
    email: 'catalog' + name + '@example.invalid',
    passwordHash: security.hashPassword('SyntheticPassword123'),
    companyId: company._id,
    roleIds: [role._id],
  });
  return { company, token: security.createToken(String(user._id), 'access') };
}
type Tenant = Awaited<ReturnType<typeof tenant>>;
async function model(a: Tenant, extra: Record<string, unknown> = {}) {
  const result = await request(app)
    .post('/api/v1/catalog/models')
    .set(headers(a.token))
    .send({
      companyId: String(a.company._id),
      sku: 'STYLE-1',
      name: 'Calzado sintetico',
      brand: 'Marca de prueba',
      model: 'Modelo uno',
      category: 'Casual',
      ...extra,
    });
  expect(result.status).toBe(201);
  return result.body.data as { _id: string; companyId: string };
}
const payload = (a: Tenant, p: { _id: string }, extra: Record<string, unknown> = {}) => ({
  companyId: String(a.company._id),
  productId: p._id,
  sku: 'SKU-24-NEGRO',
  sizeSystem: 'MX',
  size: '24',
  color: 'Negro',
  price: 1499.9,
  cost: 750,
  minStock: 2,
  ...extra,
});
const createVariant = (a: Tenant, p: { _id: string }, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/catalog/variants')
    .set(headers(a.token))
    .send(payload(a, p, extra));
describe('Footwear catalog and variants', () => {
  it('persists an additive style without converting legacy products', async () => {
    const a = await tenant();
    const legacy = await Product.create({
      companyId: a.company._id,
      sku: 'LEGACY',
      name: 'Existing product',
      price: 100,
    });
    const p = await model(a, { imageUrls: ['https://example.invalid/shoe.jpg'] });
    expect((await Product.findById(p._id))!.kind).toBe('style');
    expect((await Product.findById(legacy._id))!.kind).toBe('legacy');
    expect((await Product.findById(p._id))!.imageUrls).toEqual([
      'https://example.invalid/shoe.jpg',
    ]);
    const list = await request(app).get('/api/v1/products').set(headers(a.token));
    expect(list.body.data.map((x: { sku: string }) => x.sku)).toEqual(['LEGACY']);
  });
  it('persists talla, color, barcode, prices and model relationship', async () => {
    const a = await tenant(),
      p = await model(a);
    const result = await createVariant(a, p, { barcode: '1234567890123' });
    expect(result.status).toBe(201);
    const stored = await Variant.findById(result.body.data._id);
    expect(stored).toMatchObject({
      sku: 'SKU-24-NEGRO',
      sizeSystem: 'MX',
      size: '24',
      color: 'Negro',
      price: 1499.9,
      cost: 750,
      minStock: 2,
      barcode: '1234567890123',
    });
    expect(String(stored!.productId)).toBe(p._id);
  });
  it('enforces normalized size and color combinations and rolls back SKU reservations', async () => {
    const a = await tenant(),
      p = await model(a);
    expect(
      (await createVariant(a, p, { sku: 'ONE', size: '24.50', color: ' negro ' })).status,
    ).toBe(201);
    expect((await createVariant(a, p, { sku: 'TWO', size: '24.5', color: 'NEGRO' })).status).toBe(
      409,
    );
    expect(await Reservation.countDocuments({ sku: 'TWO' })).toBe(0);
    expect(await Variant.countDocuments()).toBe(1);
  });
  it('prevents duplicate barcodes but permits missing barcodes', async () => {
    const a = await tenant(),
      p = await model(a);
    expect((await createVariant(a, p, { barcode: '12345678', sku: 'ONE' })).status).toBe(201);
    expect(
      (await createVariant(a, p, { barcode: '12345678', sku: 'TWO', size: '25' })).status,
    ).toBe(409);
    expect((await createVariant(a, p, { barcode: null, sku: 'THREE', size: '26' })).status).toBe(
      201,
    );
    expect((await createVariant(a, p, { barcode: null, sku: 'FOUR', size: '27' })).status).toBe(
      201,
    );
  });
  it('normalizes SKU case and rejects duplicates', async () => {
    const a = await tenant(),
      p = await model(a);
    expect((await createVariant(a, p, { sku: ' shoe-1 ' })).status).toBe(201);
    expect((await createVariant(a, p, { sku: 'SHOE-1', size: '25' })).status).toBe(409);
  });
  it('allows identical SKU and barcode in separate companies', async () => {
    const a = await tenant('A'),
      b = await tenant('B'),
      pa = await model(a),
      pb = await model(b);
    expect((await createVariant(a, pa, { barcode: '12345678' })).status).toBe(201);
    expect((await createVariant(b, pb, { barcode: '12345678' })).status).toBe(201);
    const list = await request(app).get('/api/v1/catalog/variants').set(headers(a.token));
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(1);
    expect(list.body.data.items[0].companyId).toBe(String(a.company._id));
  });
  it('rejects foreign parents and foreign tenant selection', async () => {
    const a = await tenant('A'),
      b = await tenant('B'),
      p = await model(b);
    expect((await createVariant(a, p)).status).toBe(400);
    expect((await createVariant(a, p, { companyId: String(b.company._id) })).status).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/catalog/variants?companyId=' + b.company._id)
          .set(headers(a.token))
      ).status,
    ).toBe(403);
  });
  it('rejects foreign updates and cannot reassociate variant parents', async () => {
    const a = await tenant('A'),
      b = await tenant('B'),
      p = await model(b),
      created = await createVariant(b, p);
    expect(created.status).toBe(201);
    expect(
      (
        await request(app)
          .patch('/api/v1/catalog/variants/' + created.body.data._id)
          .set(headers(a.token))
          .send({ price: 1 })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(app)
          .patch('/api/v1/catalog/variants/' + created.body.data._id)
          .set(headers(b.token))
          .send({ productId: new mongoose.Types.ObjectId().toString() })
      ).status,
    ).toBe(400);
    expect((await Variant.findById(created.body.data._id))!.price).toBe(1499.9);
  });
  it('rejects legacy parents and inactive model creation', async () => {
    const a = await tenant(),
      legacy = await Product.create({ companyId: a.company._id, sku: 'OLD', name: 'Legacy' });
    expect((await createVariant(a, { _id: String(legacy._id) })).status).toBe(400);
    const p = await model(a);
    await Product.updateOne({ _id: p._id }, { isActive: false });
    expect((await createVariant(a, p)).status).toBe(400);
  });
  it('keeps price and cost unchanged when deactivating a variant', async () => {
    const a = await tenant(),
      p = await model(a),
      created = await createVariant(a, p);
    expect(created.status).toBe(201);
    expect(
      (
        await request(app)
          .patch('/api/v1/catalog/variants/' + created.body.data._id)
          .set(headers(a.token))
          .send({ isActive: false })
      ).status,
    ).toBe(200);
    expect((await Variant.findById(created.body.data._id))!.price).toBe(1499.9);
    expect((await Variant.findById(created.body.data._id))!.cost).toBe(750);
    const active = await request(app).get('/api/v1/catalog/variants').set(headers(a.token));
    expect(active.body.data.total).toBe(0);
    expect(
      (await request(app).get('/api/v1/catalog/variants?active=all').set(headers(a.token))).body
        .data.total,
    ).toBe(1);
  });
  it('enforces RBAC on list, create and update', async () => {
    const a = await tenant('limited', ['reports.read']);
    expect((await request(app).get('/api/v1/catalog/models').set(headers(a.token))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/catalog/variants').set(headers(a.token))).status).toBe(
      403,
    );
    expect(
      (await request(app).post('/api/v1/catalog/models').set(headers(a.token)).send({})).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch('/api/v1/catalog/variants/' + new mongoose.Types.ObjectId())
          .set(headers(a.token))
          .send({ price: 1 })
      ).status,
    ).toBe(403);
  });
  it('supports bounded pagination and escaped literal searches', async () => {
    const a = await tenant();
    await model(a, { name: 'Modelo [a+b]' });
    await model(a, { sku: 'STYLE-2', name: 'Otro modelo' });
    const first = await request(app)
      .get('/api/v1/catalog/models?limit=1&page=1')
      .set(headers(a.token));
    const second = await request(app)
      .get('/api/v1/catalog/models?limit=1&page=2')
      .set(headers(a.token));
    expect(first.body.data.total).toBe(2);
    expect(second.body.data.items[0]._id).not.toBe(first.body.data.items[0]._id);
    const literal = await request(app)
      .get('/api/v1/catalog/models?q=' + encodeURIComponent('[a+b]'))
      .set(headers(a.token));
    expect(literal.body.data.total).toBe(1);
    expect(
      (
        await request(app)
          .get('/api/v1/catalog/models?q=' + encodeURIComponent('.*'))
          .set(headers(a.token))
      ).body.data.total,
    ).toBe(0);
    expect(
      (await request(app).get('/api/v1/catalog/models?limit=101').set(headers(a.token))).status,
    ).toBe(400);
  });
  it('rejects invalid prices, sizes, systems and photo protocols', async () => {
    const a = await tenant(),
      p = await model(a);
    for (const extra of [
      { price: -1 },
      { cost: 1.005 },
      { size: 'INVALID' },
      { size: '0' },
      { sizeSystem: 'OTHER' },
      { imageUrl: 'javascript:alert(1)' },
      { minStock: 1.5 },
    ]) {
      expect((await createVariant(a, p, extra)).status).toBe(400);
    }
    expect(await Variant.countDocuments()).toBe(0);
  });
  it('keeps SKU unique across legacy products and variants, including historical identifiers', async () => {
    const a = await tenant(),
      p = await model(a);
    await Product.create({ companyId: a.company._id, sku: 'LEGACY', name: 'Existing' });
    expect((await createVariant(a, p, { sku: 'LEGACY' })).status).toBe(409);
    const created = await createVariant(a, p, { sku: 'VARIANT' });
    expect(created.status).toBe(201);
    expect(
      (
        await request(app)
          .post('/api/v1/products')
          .set(headers(a.token))
          .send({ companyId: String(a.company._id), sku: 'VARIANT', name: 'Collision' })
      ).status,
    ).toBe(409);
    expect(
      (
        await request(app)
          .patch('/api/v1/catalog/variants/' + created.body.data._id)
          .set(headers(a.token))
          .send({ sku: 'RENAMED' })
      ).status,
    ).toBe(200);
    expect((await createVariant(a, p, { sku: 'VARIANT', size: '25' })).status).toBe(409);
  });
  it('prevents selling or setting legacy stock on a variant model parent', async () => {
    const a = await tenant(),
      p = await model(a);
    const { BranchModel } = await import('../../apps/api/src/models/Branch.js');
    const { InventoryModel } = await import('../../apps/api/src/models/Inventory.js');
    const branch = await BranchModel.create({
      companyId: a.company._id,
      name: 'Test',
      code: 'TEST',
    });
    const body = {
      companyId: String(a.company._id),
      branchId: String(branch._id),
      productId: p._id,
      quantity: 1,
    };
    expect(
      (await request(app).put('/api/v1/inventory').set(headers(a.token)).send(body)).status,
    ).toBe(400);
    await InventoryModel.create({ ...body, quantity: 10 });
    expect((await request(app).post('/api/v1/sales').set(headers(a.token)).send(body)).status).toBe(
      400,
    );
    expect((await InventoryModel.findOne({ productId: p._id }))!.quantity).toBe(10);
  });

  it('does not treat a style parent as a sellable low-stock item',async()=>{
    const a=await tenant('stock',['products.create','products.read','reports.read']);
    await model(a);
    const response=await request(app).get('/api/v1/dashboard/summary').set(headers(a.token));
    expect(response.status).toBe(200);
    expect(response.body.data.lowStock).toHaveLength(0);
  });
});
