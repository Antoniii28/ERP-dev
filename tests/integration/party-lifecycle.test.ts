// Archivar, reactivar y eliminar clientes y proveedores de forma segura.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

// Permite simular un fallo de la bitácora DENTRO de la transacción para comprobar el rollback.
const failAudit = { on: false };
vi.mock('../../apps/api/src/services/auditService.js', async (original) => {
  const real = await original<typeof import('../../apps/api/src/services/auditService.js')>();
  return {
    ...real,
    writeAudit: vi.fn(async (...args: Parameters<typeof real.writeAudit>) => {
      if (failAudit.on && args[1]) throw new Error('Fallo simulado de la bitácora');
      return real.writeAudit(...args);
    }),
  };
});

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let M: {
  Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
  Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
  User: typeof import('../../apps/api/src/models/User.js').UserModel;
  Customer: typeof import('../../apps/api/src/models/Customer.js').CustomerModel;
  Supplier: typeof import('../../apps/api/src/models/Supplier.js').SupplierModel;
  Sale: typeof import('../../apps/api/src/models/Sale.js').SaleModel;
  Purchase: typeof import('../../apps/api/src/models/Purchase.js').PurchaseModel;
  Order: typeof import('../../apps/api/src/models/PurchaseOrder.js').PurchaseOrderModel;
  Crm: typeof import('../../apps/api/src/models/CrmInteraction.js').CrmInteractionModel;
  Audit: typeof import('../../apps/api/src/models/AuditLog.js').AuditLogModel;
};
let security: typeof import('../../apps/api/src/utils/security.js');
const auth = (t: string) => ({ Authorization: 'Bearer ' + t });
const FULL = ['customers.read', 'customers.update', 'customers.delete', 'suppliers.read', 'suppliers.update', 'suppliers.delete'];
const oid = () => new mongoose.Types.ObjectId();

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  M = {
    Company: (await import('../../apps/api/src/models/Company.js')).CompanyModel,
    Role: (await import('../../apps/api/src/models/Role.js')).RoleModel,
    User: (await import('../../apps/api/src/models/User.js')).UserModel,
    Customer: (await import('../../apps/api/src/models/Customer.js')).CustomerModel,
    Supplier: (await import('../../apps/api/src/models/Supplier.js')).SupplierModel,
    Sale: (await import('../../apps/api/src/models/Sale.js')).SaleModel,
    Purchase: (await import('../../apps/api/src/models/Purchase.js')).PurchaseModel,
    Order: (await import('../../apps/api/src/models/PurchaseOrder.js')).PurchaseOrderModel,
    Crm: (await import('../../apps/api/src/models/CrmInteraction.js')).CrmInteractionModel,
    Audit: (await import('../../apps/api/src/models/AuditLog.js')).AuditLogModel,
  };
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
}, 120000);
afterEach(async () => {
  failAudit.on = false;
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

let seq = 0;
async function tenant(permissions = FULL) {
  const n = ++seq;
  const company = await M.Company.create({ name: 'Zapatería sintética ' + n });
  const role = await M.Role.create({ name: 'Rol ' + n, companyId: company._id, permissions });
  const user = await M.User.create({ username: 'contacto' + n, email: `contacto${n}@example.invalid`, passwordHash: security.hashPassword('SyntheticPassword123'), companyId: company._id, roleIds: [role._id] });
  return { companyId: company._id, token: security.createToken(String(user._id), 'access'), userId: user._id };
}
type Tenant = Awaited<ReturnType<typeof tenant>>;
const customer = (t: Tenant, name = 'Cliente sintético') => M.Customer.create({ companyId: t.companyId, name });
const supplier = (t: Tenant, name = 'Proveedor sintético') => M.Supplier.create({ companyId: t.companyId, name });
const del = (t: Tenant, path: string) => request(app).delete('/api/v1' + path).set(auth(t.token));

describe('clientes', () => {
  it('sin historial: se elimina definitivamente y queda en la bitácora', async () => {
    const a = await tenant();
    const c = await customer(a);
    const use = await request(app).get(`/api/v1/customers/${c._id}/usage`).set(auth(a.token));
    expect(use.body.data).toEqual({ ventas: 0, seguimientos: 0, eliminable: true, motivos: [] });
    const res = await del(a, `/customers/${c._id}`);
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('«Cliente sintético» eliminado');
    expect(await M.Customer.countDocuments({ _id: c._id })).toBe(0);
    expect(await M.Audit.findOne({ action: 'customer.delete', entityId: c._id }).lean()).toMatchObject({ metadata: { name: 'Cliente sintético' } });
  });

  it('con ventas y seguimientos: 409 con el motivo, nada se borra y el intento queda en la bitácora', async () => {
    const a = await tenant();
    const c = await customer(a);
    const sale = await M.Sale.create({ companyId: a.companyId, branchId: oid(), customerId: c._id, items: [{ productId: oid(), quantity: 1, unitPrice: 500, subtotal: 500 }], total: 500 });
    const crm = await M.Crm.create({ companyId: a.companyId, customerId: c._id, subject: 'Llamada de seguimiento' });
    const res = await del(a, `/customers/${c._id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toBe('No se puede eliminar este cliente: tiene 1 venta y 1 seguimiento. Archívalo para ocultarlo sin perder su historial.');
    // Integridad: el cliente y TODO lo relacionado sigue intacto (no hay borrado en cascada).
    expect(await M.Customer.countDocuments({ _id: c._id })).toBe(1);
    expect(await M.Sale.findById(sale._id).lean()).toMatchObject({ customerId: c._id, total: 500 });
    expect(await M.Crm.countDocuments({ _id: crm._id })).toBe(1);
    expect(await M.Audit.findOne({ action: 'customer.delete.blocked' }).lean()).toMatchObject({ metadata: { motivos: ['1 venta', '1 seguimiento'] } });
    expect(await M.Audit.countDocuments({ action: 'customer.delete' })).toBe(0);
  });

  it('archivar y reactivar conservan el registro y sus datos', async () => {
    const a = await tenant();
    const c = await M.Customer.create({ companyId: a.companyId, name: 'Cliente frecuente', email: 'cliente@example.invalid' });
    const off = await request(app).patch(`/api/v1/customers/${c._id}`).set(auth(a.token)).send({ isActive: false });
    expect(off.status).toBe(200);
    expect(await M.Customer.findById(c._id).lean()).toMatchObject({ isActive: false, email: 'cliente@example.invalid' });
    expect((await request(app).patch(`/api/v1/customers/${c._id}`).set(auth(a.token)).send({ isActive: true })).status).toBe(200);
    expect((await M.Customer.findById(c._id).lean())!.isActive).toBe(true);
    expect(await M.Audit.countDocuments({ action: 'customer.update', entityId: c._id })).toBe(2);
  });
});

describe('proveedores', () => {
  it('sin historial: se elimina definitivamente', async () => {
    const a = await tenant();
    const s = await supplier(a);
    const res = await del(a, `/suppliers/${s._id}`);
    expect(res.status).toBe(200);
    expect(await M.Supplier.countDocuments({ _id: s._id })).toBe(0);
    expect(await M.Audit.countDocuments({ action: 'supplier.delete', entityId: s._id })).toBe(1);
  });

  it('con compras y órdenes: 409, sin borrado en cascada', async () => {
    const a = await tenant();
    const s = await supplier(a);
    const purchase = await M.Purchase.create({ companyId: a.companyId, branchId: oid(), supplierId: s._id, items: [{ productId: oid(), quantity: 2, unitCost: 100, subtotal: 200 }], total: 200 });
    const order = await M.Order.create({ companyId: a.companyId, branchId: oid(), supplierId: s._id, actorId: a.userId, items: [{ productId: oid(), sku: 'X-1', label: 'Línea', quantity: 1, unitCost: 100, subtotal: 100 }], total: 100 });
    const use = await request(app).get(`/api/v1/suppliers/${s._id}/usage`).set(auth(a.token));
    expect(use.body.data).toEqual({ compras: 1, ordenes: 1, eliminable: false, motivos: ['1 compra', '1 orden de compra'] });
    const res = await del(a, `/suppliers/${s._id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/Archívalo/);
    expect(await M.Supplier.countDocuments({ _id: s._id })).toBe(1);
    expect(await M.Purchase.countDocuments({ _id: purchase._id, supplierId: s._id })).toBe(1);
    expect(await M.Order.countDocuments({ _id: order._id, supplierId: s._id })).toBe(1);
  });

  it('archivar y reactivar', async () => {
    const a = await tenant();
    const s = await supplier(a);
    expect((await request(app).patch(`/api/v1/suppliers/${s._id}`).set(auth(a.token)).send({ isActive: false })).status).toBe(200);
    expect((await M.Supplier.findById(s._id).lean())!.isActive).toBe(false);
    expect((await request(app).patch(`/api/v1/suppliers/${s._id}`).set(auth(a.token)).send({ isActive: true })).status).toBe(200);
  });
});

describe('seguridad y errores', () => {
  it('sin permiso de eliminar: 403 y el registro sigue', async () => {
    const a = await tenant(['customers.read', 'customers.update', 'suppliers.read', 'suppliers.update']);
    const c = await customer(a);
    const s = await supplier(a);
    expect((await del(a, `/customers/${c._id}`)).status).toBe(403);
    expect((await del(a, `/suppliers/${s._id}`)).status).toBe(403);
    expect(await M.Customer.countDocuments({ _id: c._id })).toBe(1);
    expect(await M.Supplier.countDocuments({ _id: s._id })).toBe(1);
  });

  it('inexistente: 404; identificador inválido: 400', async () => {
    const a = await tenant();
    expect((await del(a, `/customers/${oid()}`)).status).toBe(404);
    expect((await del(a, `/suppliers/${oid()}`)).status).toBe(404);
    expect((await request(app).get(`/api/v1/customers/${oid()}/usage`).set(auth(a.token))).status).toBe(404);
    expect((await del(a, '/customers/no-es-un-id')).status).toBe(400);
  });

  it('otra empresa no puede consultar ni eliminar (404) y el registro sigue', async () => {
    const a = await tenant();
    const b = await tenant();
    const c = await customer(a);
    const s = await supplier(a);
    expect((await request(app).get(`/api/v1/customers/${c._id}/usage`).set(auth(b.token))).status).toBe(404);
    expect((await del(b, `/customers/${c._id}`)).status).toBe(404);
    expect((await del(b, `/suppliers/${s._id}`)).status).toBe(404);
    // Pedir explícitamente la empresa ajena tampoco funciona.
    expect((await request(app).delete(`/api/v1/customers/${c._id}`).query({ companyId: String(a.companyId) }).set(auth(b.token))).status).toBe(403);
    expect(await M.Customer.countDocuments({ _id: c._id })).toBe(1);
    expect(await M.Supplier.countDocuments({ _id: s._id })).toBe(1);
  });

  it('si falla la bitácora dentro de la transacción, la eliminación se revierte', async () => {
    const a = await tenant();
    const c = await customer(a);
    failAudit.on = true;
    const res = await del(a, `/customers/${c._id}`);
    expect(res.status).toBe(500);
    expect(await M.Customer.countDocuments({ _id: c._id })).toBe(1);
    failAudit.on = false;
    expect((await del(a, `/customers/${c._id}`)).status).toBe(200);
  });
});
