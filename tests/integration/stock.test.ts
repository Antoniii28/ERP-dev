import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { beforeAll, beforeEach, afterAll, describe, it, expect, vi, afterEach } from 'vitest';
import { CompanyModel } from '../../apps/api/src/models/Company.js';
import { BranchModel } from '../../apps/api/src/models/Branch.js';
import { ProductModel } from '../../apps/api/src/models/Product.js';
import { ProductVariantModel } from '../../apps/api/src/models/ProductVariant.js';
import { VariantStockModel } from '../../apps/api/src/models/VariantStock.js';
import { InventoryMovementModel } from '../../apps/api/src/models/InventoryMovement.js';
import { StockTransferModel } from '../../apps/api/src/models/StockTransfer.js';
import { OperationReceiptModel } from '../../apps/api/src/models/OperationReceipt.js';
import { AuditLogModel } from '../../apps/api/src/models/AuditLog.js';
import { RoleModel } from '../../apps/api/src/models/Role.js';
import { UserModel } from '../../apps/api/src/models/User.js';
let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let security: typeof import('../../apps/api/src/utils/security.js');
beforeAll(async () => {
  db = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
}, 120000);
beforeEach(async () => {
  await Promise.all(Object.values(mongoose.models).map((m) => m.deleteMany({})));
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
async function fixture(
  name = 'A',
  permissions = ['inventory.read', 'inventory.update', 'inventory.transfer'],
) {
  const company = await CompanyModel.create({ name: 'Synthetic ' + name });
  const branch = await BranchModel.create({
    companyId: company._id,
    name: 'Store ' + name,
    code: 'A',
  });
  const other = await BranchModel.create({
    companyId: company._id,
    name: 'Other ' + name,
    code: 'B',
  });
  const role = await RoleModel.create({
    companyId: company._id,
    name: 'Stock ' + name,
    permissions,
  });
  const user = await UserModel.create({
    companyId: company._id,
    username: 'stock' + name,
    email: 'stock' + name + '@example.invalid',
    passwordHash: security.hashPassword('SyntheticPassword123'),
    roleIds: [role._id],
  });
  const parent = await ProductModel.create({
    companyId: company._id,
    sku: 'STYLE',
    name: 'Synthetic shoe',
    kind: 'style',
  });
  const variant = await ProductVariantModel.create({
    companyId: company._id,
    productId: parent._id,
    sku: 'SHOE-24',
    sizeSystem: 'MX',
    size: '24',
    color: 'Black',
    colorKey: 'black',
    price: 100,
    cost: 40,
    minStock: 2,
  });
  return {
    company,
    branch,
    other,
    variant,
    user,
    token: security.createToken(String(user._id), 'access'),
  };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;
const headers = (a: Fixture) => ({ Authorization: 'Bearer ' + a.token });
const adjust = (a: Fixture, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/stock/adjustments')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      branchId: String(a.branch._id),
      variantId: String(a.variant._id),
      mode: 'delta',
      quantity: 10,
      reason: 'Synthetic initial count',
      idempotencyKey: 'adjust-0001',
      ...extra,
    });
const transfer = (a: Fixture, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/stock/transfers')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      fromBranchId: String(a.branch._id),
      toBranchId: String(a.other._id),
      variantId: String(a.variant._id),
      quantity: 4,
      reason: 'Synthetic transfer',
      idempotencyKey: 'transfer-0001',
      ...extra,
    });
const qty = async (a: Fixture, branch = a.branch) =>
  (
    await VariantStockModel.findOne({
      companyId: a.company._id,
      branchId: branch._id,
      variantId: a.variant._id,
    }).lean()
  )?.quantity ?? 0;
describe('Variant inventory transactions', () => {
  it('persists stock, ledger and responsible actor with replay protection', async () => {
    const a = await fixture();
    const first = await adjust(a);
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({
      before: 0,
      after: 10,
      quantity: 10,
      actorId: String(a.user._id),
    });
    expect((await adjust(a)).status).toBe(200);
    expect(await qty(a)).toBe(10);
    expect(await InventoryMovementModel.countDocuments()).toBe(1);
    expect(await AuditLogModel.countDocuments()).toBe(1);
    expect((await adjust(a, { quantity: 11 })).status).toBe(409);
    expect(await qty(a)).toBe(10);
  });
  it('does not oversell stock under simultaneous decrements', async () => {
    const a = await fixture();
    expect((await adjust(a)).status).toBe(201);
    const responses = await Promise.all([
      adjust(a, { quantity: -7, idempotencyKey: 'decrease-001' }),
      adjust(a, { quantity: -7, idempotencyKey: 'decrease-002' }),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await qty(a)).toBe(3);
    expect(await InventoryMovementModel.countDocuments()).toBe(2);
  });
  it('atomically transfers without changing total and prevents duplicate retries', async () => {
    const a = await fixture();
    await adjust(a);
    const result = await transfer(a);
    expect(result.status).toBe(201);
    expect(await qty(a)).toBe(6);
    expect(await qty(a, a.other)).toBe(4);
    expect((await transfer(a)).status).toBe(200);
    expect(await StockTransferModel.countDocuments()).toBe(1);
    const movements = await InventoryMovementModel.find({ referenceType: 'StockTransfer' })
      .sort({ quantity: 1 })
      .lean();
    expect(movements.map((m) => m.quantity)).toEqual([-4, 4]);
    expect(String(movements[0]?.referenceId)).toBe(String(movements[1]?.referenceId));
  });
  it('rolls back transfer, destination and receipt when stock is insufficient', async () => {
    const a = await fixture();
    expect((await transfer(a)).status).toBe(400);
    expect(await qty(a, a.other)).toBe(0);
    expect(await StockTransferModel.countDocuments()).toBe(0);
    expect(await OperationReceiptModel.countDocuments()).toBe(0);
    expect(await InventoryMovementModel.countDocuments()).toBe(0);
  });
  it('rolls back balances and receipt when the audit cannot be persisted', async () => {
    const a = await fixture();
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(new Error('Synthetic audit failure'));
    expect((await adjust(a)).status).toBe(500);
    expect(await qty(a)).toBe(0);
    expect(await InventoryMovementModel.countDocuments()).toBe(0);
    expect(await OperationReceiptModel.countDocuments()).toBe(0);
  });
  it('rejects stale physical counts instead of overwriting intervening operations', async () => {
    const a = await fixture();
    await adjust(a);
    expect(
      (
        await adjust(a, {
          mode: 'absolute',
          quantity: 8,
          expectedQuantity: 0,
          idempotencyKey: 'physical-001',
        })
      ).status,
    ).toBe(409);
    expect(await qty(a)).toBe(10);
    expect(
      (
        await adjust(a, {
          mode: 'absolute',
          quantity: 8,
          expectedQuantity: 10,
          idempotencyKey: 'physical-001',
        })
      ).status,
    ).toBe(201);
    expect(await qty(a)).toBe(8);
  });
  it('rejects cross-tenant company, branch and variant references', async () => {
    const a = await fixture(),
      b = await fixture('B');
    await adjust(a);
    expect((await adjust(a, { companyId: String(b.company._id) })).status).toBe(403);
    expect(
      (await adjust(a, { branchId: String(b.branch._id), idempotencyKey: 'foreign-branch' }))
        .status,
    ).toBe(400);
    expect(
      (await adjust(a, { variantId: String(b.variant._id), idempotencyKey: 'foreign-variant' }))
        .status,
    ).toBe(400);
    expect((await transfer(a, { toBranchId: String(b.branch._id) })).status).toBe(400);
    expect(await qty(a)).toBe(10);
    expect(await qty(b)).toBe(0);
  });
  it('enforces transfer permission independently from adjustment and read', async () => {
    const a = await fixture('A', ['inventory.read']);
    expect((await adjust(a)).status).toBe(403);
    expect((await transfer(a)).status).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/stock/balances')
          .query({ companyId: String(a.company._id), branchId: String(a.branch._id) })
          .set(headers(a))
      ).status,
    ).toBe(200);
  });
  it('validates reasons, nonzero integers, item exclusivity and absolute preconditions', async () => {
    const a = await fixture();
    for (const extra of [
      { reason: ' ' },
      { quantity: 1.2 },
      { quantity: 0 },
      { mode: 'absolute', quantity: 5 },
      { productId: String(a.variant.productId) },
      { idempotencyKey: 'x' },
    ]) {
      expect((await adjust(a, extra)).status).toBe(400);
    }
    expect((await transfer(a, { toBranchId: String(a.branch._id) })).status).toBe(400);
    expect(await InventoryMovementModel.countDocuments()).toBe(0);
  });
  it('lists inactive holdings and scoped ledger without exposing costs to stock clerks', async () => {
    const a = await fixture();
    await adjust(a);
    await ProductVariantModel.updateOne({ _id: a.variant._id }, { $set: { isActive: false } });
    const result = await request(app)
      .get('/api/v1/stock/balances')
      .set(headers(a))
      .query({ branchId: String(a.branch._id) });
    expect(result.status).toBe(200);
    expect(result.body.data.items).toHaveLength(1);
    expect(result.body.data.items[0]).toMatchObject({ quantity: 10, isActive: false });
    expect(result.body.data.items[0]).not.toHaveProperty('cost');
    const ledger = await request(app)
      .get('/api/v1/stock/movements')
      .set(headers(a))
      .query({ branchId: String(a.branch._id) });
    expect(ledger.status).toBe(200);
    expect(ledger.body.data.total).toBe(1);
    expect((await adjust(a, { idempotencyKey: 'inactive-001' })).status).toBe(400);
  });
});

const tradePermissions = [
  'inventory.read',
  'inventory.update',
  'inventory.transfer',
  'sales.read',
  'sales.create',
  'sales.cancel',
  'sales.return',
  'purchases.read',
  'purchases.create',
  'purchases.cancel',
];
const buy = (a: Fixture, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/purchases')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      branchId: String(a.branch._id),
      items: [{ variantId: String(a.variant._id), quantity: 10, unitCost: 40 }],
      idempotencyKey: 'purchase-0001',
      ...extra,
    });
const sell = (a: Fixture, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/sales')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      branchId: String(a.branch._id),
      items: [{ variantId: String(a.variant._id), quantity: 3 }],
      discount: 0.01,
      paymentMethod: 'card',
      idempotencyKey: 'sale-000001',
      ...extra,
    });
const reverse = (a: Fixture, id: string, action = 'cancel', extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/sales/' + id + '/' + action)
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      reason: 'Synthetic reversal',
      idempotencyKey: 'reverse-' + action,
      ...extra,
    });
describe('Multiline variant commerce', () => {
  it('receives multiple purchase lines and atomically sells legacy and variant stock with snapshots', async () => {
    const a = await fixture('A', tradePermissions);
    const legacy = await ProductModel.create({
      companyId: a.company._id,
      sku: 'LEGACY',
      name: 'Existing item',
      price: 20,
      cost: 10,
    });
    const purchase = await buy(a, {
      items: [
        { variantId: String(a.variant._id), quantity: 10, unitCost: 40 },
        { productId: String(legacy._id), quantity: 2, unitCost: 10 },
      ],
    });
    expect(purchase.status).toBe(201);
    expect(purchase.body.data.total).toBe(420);
    const sale = await sell(a, {
      items: [
        { variantId: String(a.variant._id), quantity: 2 },
        { productId: String(legacy._id), quantity: 1 },
      ],
      discount: 10,
    });
    expect(sale.status).toBe(201);
    expect(sale.body.data.total).toBe(210);
    expect(sale.body.data.items[0]).toMatchObject({
      sku: 'SHOE-24',
      size: '24',
      color: 'Black',
      quantity: 2,
    });
    expect(await qty(a)).toBe(8);
    expect(await InventoryMovementModel.countDocuments()).toBe(4);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    const entries = await FinanceEntryModel.find().lean();
    expect(entries.map((e) => e.amount).sort((x, y) => x - y)).toEqual([210, 420]);
  });
  it('does not duplicate a retried purchase or sale', async () => {
    const a = await fixture('A', tradePermissions);
    expect((await buy(a)).status).toBe(201);
    expect((await buy(a)).status).toBe(200);
    expect((await sell(a)).status).toBe(201);
    expect((await sell(a)).status).toBe(200);
    expect(await qty(a)).toBe(7);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    expect(await SaleModel.countDocuments()).toBe(1);
    expect((await sell(a, { discount: 2 })).status).toBe(409);
    expect(await qty(a)).toBe(7);
  });
  it('rejects excess stock on any line and rolls back all other lines, finance and ledger', async () => {
    const a = await fixture('A', tradePermissions);
    await buy(a);
    const second = await ProductVariantModel.create({
      companyId: a.company._id,
      productId: a.variant.productId,
      sku: 'SHOE-25',
      sizeSystem: 'MX',
      size: '25',
      color: 'Black',
      colorKey: 'black',
      price: 100,
    });
    const sale = await sell(a, {
      items: [
        { variantId: String(a.variant._id), quantity: 2 },
        { variantId: String(second._id), quantity: 1 },
      ],
    });
    expect(sale.status).toBe(400);
    expect(await qty(a)).toBe(10);
    expect(await InventoryMovementModel.countDocuments()).toBe(1);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    expect(await SaleModel.countDocuments()).toBe(0);
  });
  it('refunds discounted partial quantities exactly in cents and prevents over-return', async () => {
    const a = await fixture('A', tradePermissions);
    await buy(a);
    const sale = await sell(a);
    expect(sale.status).toBe(201);
    for (let index = 0; index < 3; index++) {
      const returned = await reverse(a, sale.body.data._id, 'returns', {
        returns: [{ line: 0, quantity: 1 }],
        idempotencyKey: 'partial-' + index,
      });
      expect(returned.status).toBe(200);
    }
    expect(await qty(a)).toBe(10);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    const refunds = await FinanceEntryModel.find({ sourceType: 'sale_refund' }).lean();
    expect(refunds.map((e) => Math.round(e.amount * 100)).reduce((a, b) => a + b, 0)).toBe(29999);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    expect((await SaleModel.findById(sale.body.data._id).lean())?.refundedTotal).toBe(299.99);
    expect(
      (
        await reverse(a, sale.body.data._id, 'returns', {
          returns: [{ line: 0, quantity: 1 }],
          idempotencyKey: 'partial-extra',
        })
      ).status,
    ).toBe(400);
  });
  it('cancels remaining quantities after a partial return and makes cancellation idempotent', async () => {
    const a = await fixture('A', tradePermissions);
    await buy(a);
    const sale = await sell(a);
    expect(
      (await reverse(a, sale.body.data._id, 'returns', { returns: [{ line: 0, quantity: 1 }] }))
        .status,
    ).toBe(200);
    expect((await reverse(a, sale.body.data._id)).status).toBe(200);
    expect((await reverse(a, sale.body.data._id)).status).toBe(200);
    expect(await qty(a)).toBe(10);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    const saved = await SaleModel.findById(sale.body.data._id).lean();
    expect(saved?.status).toBe('cancelled');
    expect(saved?.refundedTotal).toBe(299.99);
  });
  it('requires available stock to cancel a received purchase and compensates expenses', async () => {
    const a = await fixture('A', tradePermissions);
    const purchase = await buy(a);
    const sale = await sell(a);
    const cancel = () =>
      request(app)
        .post('/api/v1/purchases/' + purchase.body.data._id + '/cancel')
        .set(headers(a))
        .send({
          companyId: String(a.company._id),
          reason: 'Synthetic purchase cancellation',
          idempotencyKey: 'cancel-purchase',
        });
    expect((await cancel()).status).toBe(400);
    expect(await qty(a)).toBe(7);
    await reverse(a, sale.body.data._id);
    expect((await cancel()).status).toBe(200);
    expect(await qty(a)).toBe(0);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    expect(
      (await FinanceEntryModel.findOne({ sourceType: 'purchase_cancel' }).lean())?.amount,
    ).toBe(400);
  });
  it('rejects foreign items, missing reversal permission, duplicate lines and invalid discounts', async () => {
    const a = await fixture('A', tradePermissions),
      b = await fixture('B');
    await buy(a);
    expect(
      (
        await sell(a, {
          items: [{ variantId: String(b.variant._id), quantity: 1 }],
          idempotencyKey: 'foreign-sale',
        })
      ).status,
    ).toBe(400);
    expect((await sell(a, { discount: 301 })).status).toBe(400);
    expect((await sell(a, { discount: 0.001 })).status).toBe(400);
    expect(
      (
        await sell(a, {
          items: [
            { variantId: String(a.variant._id), quantity: 1 },
            { variantId: String(a.variant._id), quantity: 1 },
          ],
        })
      ).status,
    ).toBe(400);
    const sale = await sell(a);
    expect(sale.status).toBe(201);
    const noPermission = await fixture('C', ['sales.read']);
    expect((await reverse(noPermission, sale.body.data._id)).status).toBe(403);
    expect(await qty(a)).toBe(7);
  });
  it('rolls back a reversal if financial persistence fails', async () => {
    const a = await fixture('A', tradePermissions);
    await buy(a);
    const sale = await sell(a);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    vi.spyOn(FinanceEntryModel, 'create').mockRejectedValueOnce(
      new Error('Synthetic refund failure'),
    );
    expect((await reverse(a, sale.body.data._id)).status).toBe(500);
    expect(await qty(a)).toBe(7);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    expect((await SaleModel.findById(sale.body.data._id).lean())?.status).toBe('completed');
  });
});

const orderPermissions = [...tradePermissions, 'purchases.receive'];
const placeOrder = (a: Fixture, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/purchase-orders')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      branchId: String(a.branch._id),
      items: [{ variantId: String(a.variant._id), quantity: 10, unitCost: 40 }],
      idempotencyKey: 'order-000001',
      ...extra,
    });
const receiveOrder = (a: Fixture, id: string, extra: Record<string, unknown> = {}) =>
  request(app)
    .post('/api/v1/purchase-orders/' + id + '/receive')
    .set(headers(a))
    .send({
      companyId: String(a.company._id),
      lines: [{ line: 0, quantity: 4 }],
      reason: 'Synthetic receipt',
      idempotencyKey: 'receive-0001',
      ...extra,
    });
describe('Purchase orders and partial receiving', () => {
  it('creates an order without stock or finance and receives only delivered quantities', async () => {
    const a = await fixture('A', orderPermissions),
      order = await placeOrder(a);
    expect(order.status).toBe(201);
    expect(await qty(a)).toBe(0);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    expect(await FinanceEntryModel.countDocuments()).toBe(0);
    const first = await receiveOrder(a, order.body.data._id);
    expect(first.status).toBe(201);
    expect(first.body.data.total).toBe(160);
    expect(await qty(a)).toBe(4);
    expect((await receiveOrder(a, order.body.data._id)).status).toBe(200);
    expect(await qty(a)).toBe(4);
    const { PurchaseOrderModel } = await import('../../apps/api/src/models/PurchaseOrder.js');
    expect((await PurchaseOrderModel.findById(order.body.data._id).lean())?.status).toBe('partial');
    expect(
      (
        await receiveOrder(a, order.body.data._id, {
          lines: [{ line: 0, quantity: 6 }],
          idempotencyKey: 'receive-0002',
        })
      ).status,
    ).toBe(201);
    expect(await qty(a)).toBe(10);
    expect((await PurchaseOrderModel.findById(order.body.data._id).lean())?.status).toBe(
      'received',
    );
    expect(
      (await receiveOrder(a, order.body.data._id, { idempotencyKey: 'receive-extra' })).status,
    ).toBe(400);
  });
  it('prevents concurrent over-receiving and duplicate lines', async () => {
    const a = await fixture('A', orderPermissions),
      order = await placeOrder(a),
      id = order.body.data._id;
    expect(
      (
        await receiveOrder(a, id, {
          lines: [
            { line: 0, quantity: 1 },
            { line: 0, quantity: 1 },
          ],
        })
      ).status,
    ).toBe(400);
    const results = await Promise.all([
      receiveOrder(a, id, { lines: [{ line: 0, quantity: 7 }], idempotencyKey: 'delivery-one' }),
      receiveOrder(a, id, { lines: [{ line: 0, quantity: 7 }], idempotencyKey: 'delivery-two' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await qty(a)).toBe(7);
  });
  it('rolls back receipt, order counters and stock on financial failure', async () => {
    const a = await fixture('A', orderPermissions),
      order = await placeOrder(a);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    vi.spyOn(FinanceEntryModel, 'create').mockRejectedValueOnce(
      new Error('Synthetic receipt failure'),
    );
    expect((await receiveOrder(a, order.body.data._id)).status).toBe(500);
    expect(await qty(a)).toBe(0);
    const { PurchaseOrderModel } = await import('../../apps/api/src/models/PurchaseOrder.js');
    expect(
      (await PurchaseOrderModel.findById(order.body.data._id).lean())?.items[0]?.receivedQuantity,
    ).toBe(0);
  });
  it('cancels only the outstanding order and preserves received merchandise', async () => {
    const a = await fixture('A', orderPermissions),
      order = await placeOrder(a);
    await receiveOrder(a, order.body.data._id);
    const response = await request(app)
      .post('/api/v1/purchase-orders/' + order.body.data._id + '/cancel')
      .set(headers(a))
      .send({
        companyId: String(a.company._id),
        reason: 'Close undelivered remainder',
        idempotencyKey: 'cancel-order',
      });
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('cancelled');
    expect(await qty(a)).toBe(4);
    expect(
      (await receiveOrder(a, order.body.data._id, { idempotencyKey: 'after-cancel' })).status,
    ).toBe(400);
  });
  it('reopens received quantities when an associated purchase receipt is cancelled', async () => {
    const a = await fixture('A', orderPermissions),
      order = await placeOrder(a),
      receipt = await receiveOrder(a, order.body.data._id);
    const cancelled = await request(app)
      .post('/api/v1/purchases/' + receipt.body.data._id + '/cancel')
      .set(headers(a))
      .send({
        companyId: String(a.company._id),
        reason: 'Reject received merchandise',
        idempotencyKey: 'reject-receipt',
      });
    expect(cancelled.status).toBe(200);
    expect(await qty(a)).toBe(0);
    const { PurchaseOrderModel } = await import('../../apps/api/src/models/PurchaseOrder.js');
    const saved = await PurchaseOrderModel.findById(order.body.data._id).lean();
    expect(saved?.status).toBe('ordered');
    expect(saved?.items[0]?.receivedQuantity).toBe(0);
  });
  it('enforces receiving permissions and tenant scope for order access', async () => {
    const a = await fixture('A', orderPermissions),
      b = await fixture('B', orderPermissions),
      order = await placeOrder(a);
    expect((await receiveOrder(b, order.body.data._id)).status).toBe(400);
    const reader = await fixture('C', ['purchases.read']);
    expect((await receiveOrder(reader, order.body.data._id)).status).toBe(403);
    expect((await placeOrder(reader)).status).toBe(403);
    const list = await request(app)
      .get('/api/v1/purchase-orders')
      .set(headers(b))
      .query({ branchId: String(b.branch._id) });
    expect(list.status).toBe(200);
    expect(list.body.data.total).toBe(0);
    expect(
      (
        await request(app)
          .get('/api/v1/purchase-orders')
          .set(headers(b))
          .query({ companyId: String(a.company._id), branchId: String(a.branch._id) })
      ).status,
    ).toBe(403);
  });
});

describe('Footwear executive reporting', () => {
  it('includes variant stock by branch and reports net quantities and money after a partial return', async () => {
    const a = await fixture('A', [...orderPermissions, 'reports.read']);
    await buy(a);
    const sale = await sell(a);
    await reverse(a, sale.body.data._id, 'returns', { returns: [{ line: 0, quantity: 1 }] });
    const response = await request(app)
      .get('/api/v1/reports/summary')
      .set(headers(a))
      .query({ branchId: String(a.branch._id) });
    expect(response.status).toBe(200);
    expect(response.body.data.summary.salesTotal).toBeCloseTo(199.99, 2);
    expect(response.body.data.topProducts[0]).toMatchObject({
      sku: 'SHOE-24',
      quantity: 2,
      total: 199.99,
    });
    expect(response.body.data.byBranch).toHaveLength(1);
    expect(response.body.data.byBranch[0]).toMatchObject({
      branchId: String(a.branch._id),
      sales: 1,
      purchaseTotal: 400,
    });
    expect(response.body.data.inventory).toMatchObject({
      variants: 1,
      inventoryUnits: 8,
      lowStock: 0,
    });
    const dashboard = await request(app).get('/api/v1/dashboard/summary').set(headers(a));
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.data.kpis).toMatchObject({ products: 1, inventoryUnits: 8, lowStock: 1 });
    expect(dashboard.body.data.lowStock[0].branchId).toBe(String(a.other._id));
  });
  it('excludes cancelled documents and only counts received purchases, not orders', async () => {
    const a = await fixture('A', [...orderPermissions, 'reports.read']),
      order = await placeOrder(a);
    const before = await request(app).get('/api/v1/reports/summary').set(headers(a));
    expect(before.body.data.summary.purchaseTotal).toBe(0);
    const receipt = await receiveOrder(a, order.body.data._id);
    const sale = await sell(a);
    await reverse(a, sale.body.data._id);
    const report = await request(app).get('/api/v1/reports/summary').set(headers(a));
    expect(report.status).toBe(200);
    expect(report.body.data.summary).toMatchObject({ salesTotal: 0, purchaseTotal: 160 });
    expect(report.body.data.topProducts).toHaveLength(0);
    await request(app)
      .post('/api/v1/purchases/' + receipt.body.data._id + '/cancel')
      .set(headers(a))
      .send({
        companyId: String(a.company._id),
        reason: 'Synthetic cancellation',
        idempotencyKey: 'report-cancel',
      });
    const after = await request(app).get('/api/v1/reports/summary').set(headers(a));
    expect(after.body.data.summary.purchaseTotal).toBe(0);
    expect(after.body.data.summary.balance).toBeCloseTo(0, 2);
  });
  it('filters document dates in UTC and rejects malformed ranges and foreign branches', async () => {
    const a = await fixture('A', [...orderPermissions, 'reports.read']),
      b = await fixture('B');
    await buy(a);
    await sell(a);
    const empty = await request(app)
      .get('/api/v1/reports/summary')
      .set(headers(a))
      .query({ from: '2000-01-01', to: '2000-01-02' });
    expect(empty.status).toBe(200);
    expect(empty.body.data.summary.salesTotal).toBe(0);
    expect(empty.body.data.inventory.inventoryUnits).toBe(7);
    for (const query of [
      { from: '2026-02-30' },
      { from: 'bad' },
      { from: '2026-02-01', to: '2026-01-01' },
      { branchId: String(b.branch._id) },
    ]) {
      expect(
        (await request(app).get('/api/v1/reports/summary').set(headers(a)).query(query)).status,
      ).toBe(400);
    }
    expect(
      (
        await request(app)
          .get('/api/v1/reports/summary')
          .set(headers(a))
          .query({ companyId: String(b.company._id) })
      ).status,
    ).toBe(403);
  });
  it('provides report-only filter lookups and denies report access without permission', async () => {
    const a = await fixture('A', ['reports.read']),
      b = await fixture('B');
    const lookups = await request(app).get('/api/v1/reports/lookups').set(headers(a));
    expect(lookups.status).toBe(200);
    expect(lookups.body.data.companies).toHaveLength(1);
    expect(lookups.body.data.branches).toHaveLength(2);
    expect((await request(app).get('/api/v1/reports/summary').set(headers(b))).status).toBe(403);
  });
});

describe('Master record lifecycle', () => {
  it('persists customer and supplier deactivation and excludes inactive records from operation lookups', async () => {
    const a = await fixture('A', [
      ...orderPermissions,
      'customers.create',
      'customers.read',
      'customers.update',
      'suppliers.create',
      'suppliers.read',
      'suppliers.update',
    ]);
    for (const resource of ['customers', 'suppliers']) {
      const created = await request(app)
        .post('/api/v1/' + resource)
        .set(headers(a))
        .send({
          companyId: String(a.company._id),
          name: 'Synthetic ' + resource,
          email: 'record@example.invalid',
        });
      expect(created.status).toBe(201);
      const changed = await request(app)
        .patch('/api/v1/' + resource + '/' + created.body.data._id)
        .set(headers(a))
        .send({ isActive: false });
      expect(changed.status).toBe(200);
      expect(changed.body.data.isActive).toBe(false);
      const all = await request(app)
        .get('/api/v1/' + resource)
        .set(headers(a));
      expect(all.body.data).toHaveLength(1);
      const lookups = await request(app).get('/api/v1/operations/lookups').set(headers(a));
      expect(lookups.body.data[resource]).toHaveLength(0);
    }
  });
  it('does not create or edit master records when audit persistence fails', async () => {
    const a = await fixture('A', ['customers.create', 'customers.read', 'customers.update']);
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(
      new Error('Synthetic master audit failure'),
    );
    expect(
      (
        await request(app)
          .post('/api/v1/customers')
          .set(headers(a))
          .send({ companyId: String(a.company._id), name: 'Synthetic customer' })
      ).status,
    ).toBe(500);
    const { CustomerModel } = await import('../../apps/api/src/models/Customer.js');
    expect(await CustomerModel.countDocuments()).toBe(0);
    vi.restoreAllMocks();
    const saved = await CustomerModel.create({
      companyId: a.company._id,
      name: 'Original customer',
    });
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(
      new Error('Synthetic update audit failure'),
    );
    expect(
      (
        await request(app)
          .patch('/api/v1/customers/' + saved._id)
          .set(headers(a))
          .send({ name: 'Changed customer', isActive: false })
      ).status,
    ).toBe(500);
    expect((await CustomerModel.findById(saved._id).lean())?.name).toBe('Original customer');
    expect((await CustomerModel.findById(saved._id).lean())?.isActive).toBe(true);
  });
});

describe('Manual finance retry safety', () => {
  it('commits one financial entry and audit for concurrent retries and rejects changed payloads', async () => {
    const a = await fixture('A', ['finance.create']);
    const body = {
      companyId: String(a.company._id),
      branchId: String(a.branch._id),
      type: 'expense',
      category: 'Synthetic reconciliation',
      amount: 12.34,
      idempotencyKey: 'finance-key-0001',
    };
    const post = (extra: Record<string, unknown> = {}) =>
      request(app)
        .post('/api/v1/finance')
        .set(headers(a))
        .send({ ...body, ...extra });
    const results = await Promise.all([post(), post()]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    expect(await FinanceEntryModel.countDocuments()).toBe(1);
    expect(await AuditLogModel.countDocuments()).toBe(1);
    expect((await post({ amount: 15 })).status).toBe(409);
    expect((await FinanceEntryModel.findOne().lean())?.amount).toBe(12.34);
  });
  it('rolls back an untraceable manual entry and permits retry after the failure', async () => {
    const a = await fixture('A', ['finance.create']);
    const post = () =>
      request(app)
        .post('/api/v1/finance')
        .set(headers(a))
        .send({
          companyId: String(a.company._id),
          branchId: String(a.branch._id),
          type: 'income',
          category: 'Synthetic correction',
          amount: 10,
          idempotencyKey: 'finance-key-0002',
        });
    vi.spyOn(AuditLogModel, 'create').mockRejectedValueOnce(
      new Error('Synthetic finance audit failure'),
    );
    expect((await post()).status).toBe(500);
    const { FinanceEntryModel } = await import('../../apps/api/src/models/FinanceEntry.js');
    expect(await FinanceEntryModel.countDocuments()).toBe(0);
    expect(await OperationReceiptModel.countDocuments()).toBe(0);
    vi.restoreAllMocks();
    expect((await post()).status).toBe(201);
    expect(await FinanceEntryModel.countDocuments()).toBe(1);
  });
});

describe('Paginated PDF report delivery', () => {
  const parsePdf = (
    res: import('superagent').Response,
    cb: (error: Error | null, body: Buffer) => void,
  ) => {
    const chunks: Buffer[] = [];
    res.on('data', (c) => chunks.push(Buffer.from(c)));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
    res.on('error', (e) => cb(e, Buffer.alloc(0)));
  };
  it('renders all five report types without changing scope or authorizing another tenant', async () => {
    const a = await fixture('PDF', ['reports.read']),
      b = await fixture('Foreign', ['reports.read']);
    for (const type of ['executive', 'sales', 'purchases', 'inventory', 'finance']) {
      const r = await request(app)
        .get('/api/v1/reports/summary/pdf?type=' + type)
        .set(headers(a))
        .buffer(true)
        .parse(parsePdf);
      expect(r.status).toBe(200);
      expect(r.headers['content-type']).toContain('application/pdf');
      expect(r.body.toString('latin1')).toContain('Synthetic PDF');
      expect(r.body.toString('latin1')).not.toContain('Synthetic Foreign');
    }
    expect(
      (await request(app).get('/api/v1/reports/summary/pdf?type=unknown').set(headers(a))).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .get('/api/v1/reports/summary/pdf?companyId=' + b.company._id)
          .set(headers(a))
      ).status,
    ).toBe(403);
  });
  it('paginates the 50-document detail with repeated headers while totals cover all filtered documents', async () => {
    const a = await fixture('Long', ['reports.read']);
    const { SaleModel } = await import('../../apps/api/src/models/Sale.js');
    const saved = await SaleModel.insertMany(
      Array.from({ length: 60 }, () => ({
        companyId: a.company._id,
        branchId: a.branch._id,
        items: [
          {
            productId: a.variant.productId,
            variantId: a.variant._id,
            sku: 'PDF-SHOE',
            quantity: 1,
            unitPrice: 10,
            subtotal: 10,
          },
        ],
        total: 10,
      })),
    );
    const report = await request(app).get('/api/v1/reports/summary').set(headers(a));
    expect(report.body.data.summary.salesTotal).toBe(600);
    expect(report.body.data.sales).toHaveLength(50);
    const r = await request(app)
      .get('/api/v1/reports/summary/pdf?type=sales')
      .set(headers(a))
      .buffer(true)
      .parse(parsePdf);
    expect(r.status).toBe(200);
    const pdf = r.body.toString('latin1');
    if (process.env.JAFORA_CAPTURE_PDF === '1') {
      const fs = await import('node:fs');
      fs.mkdirSync('.qa-android/redesign', { recursive: true });
      fs.writeFileSync('.qa-android/redesign/long-sales.pdf', r.body);
    }
    const pageCount = Number(pdf.match(/\/Count (\d+)/)?.[1]);
    expect(pageCount).toBeGreaterThan(1);
    expect(pdf).toContain('Ventas totales: $ 600.00');
    expect(pdf).toContain(String(saved[59]!._id));
    expect(pdf).not.toContain(String(saved[0]!._id));
    expect(pdf.match(/Documento \/ estado/g)?.length).toBe(pageCount);
  });
});
