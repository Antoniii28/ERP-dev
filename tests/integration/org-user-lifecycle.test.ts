// Eliminación segura de usuarios, sucursales y empresas: solo sin actividad/relaciones; nunca en cascada.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let Branch: typeof import('../../apps/api/src/models/Branch.js').BranchModel;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Sale: typeof import('../../apps/api/src/models/Sale.js').SaleModel;
let VariantStock: typeof import('../../apps/api/src/models/VariantStock.js').VariantStockModel;
let Audit: typeof import('../../apps/api/src/models/AuditLog.js').AuditLogModel;
let security: typeof import('../../apps/api/src/utils/security.js');
const auth = (t: string) => ({ Authorization: 'Bearer ' + t });
const oid = () => new mongoose.Types.ObjectId();
const ADMIN = ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.update', 'branches.read', 'branches.delete', 'sales.read'];

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ CompanyModel: Company } = await import('../../apps/api/src/models/Company.js'));
  ({ BranchModel: Branch } = await import('../../apps/api/src/models/Branch.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  ({ SaleModel: Sale } = await import('../../apps/api/src/models/Sale.js'));
  ({ VariantStockModel: VariantStock } = await import('../../apps/api/src/models/VariantStock.js'));
  ({ AuditLogModel: Audit } = await import('../../apps/api/src/models/AuditLog.js'));
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
}, 120000);
afterEach(async () => {
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

let seq = 0;
type Id = mongoose.Types.ObjectId | string;
const person = async (companyId: Id | null, roleIds: Id[]) => {
  const n = ++seq;
  const u = await User.create({ username: 'persona' + n, email: `persona${n}@example.invalid`, passwordHash: security.hashPassword('SyntheticPassword123'), companyId, roleIds });
  return { id: String(u._id), token: security.createToken(String(u._id), 'access') };
};
const company = async () => {
  const c = await Company.create({ name: 'Empresa sintética ' + ++seq });
  const admin = await Role.create({ name: 'Administrador de empresa', companyId: c._id, permissions: ADMIN });
  const seller = await Role.create({ name: 'Vendedor', companyId: c._id, permissions: ['sales.read'] });
  return { id: String(c._id), admin: String(admin._id), seller: String(seller._id) };
};
const platform = async () => {
  const r = await Role.create({ name: 'Plataforma ' + ++seq, companyId: null, permissions: ['*'] });
  return { ...(await person(null, [r._id])), role: String(r._id) };
};
const del = (t: string, path: string) => request(app).delete('/api/v1' + path).set(auth(t));

describe('eliminar usuarios', () => {
  it('cuenta sin actividad: se elimina y queda en la bitácora con usuario y correo', async () => {
    const c = await company();
    const a = await person(c.id, [c.admin]);
    const s = await person(c.id, [c.seller]);
    const use = await request(app).get(`/api/v1/users/${s.id}/usage`).set(auth(a.token));
    expect(use.body.data).toEqual({ eliminable: true, motivos: [] });
    const res = await del(a.token, `/users/${s.id}`);
    expect(res.status).toBe(200);
    expect(await User.countDocuments({ _id: s.id })).toBe(0);
    expect(await Audit.findOne({ action: 'user.delete', entityId: s.id }).lean()).toMatchObject({ metadata: { username: expect.stringMatching(/^persona/), email: expect.stringContaining('@example.invalid') } });
  });

  it('con ventas a su nombre: 409 y se recomienda desactivar; la venta conserva su autor', async () => {
    const c = await company();
    const a = await person(c.id, [c.admin]);
    const s = await person(c.id, [c.seller]);
    const sale = await Sale.create({ companyId: c.id, branchId: oid(), actorId: s.id, items: [{ productId: oid(), quantity: 1, unitPrice: 60, subtotal: 60 }], total: 60 });
    const res = await del(a.token, `/users/${s.id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/1 venta.*Desactívalo/);
    expect(await User.countDocuments({ _id: s.id })).toBe(1);
    expect(String((await Sale.findById(sale._id).lean())!.actorId)).toBe(s.id);
  });

  it('protecciones: no a sí mismo, no al último administrador, sí a un segundo administrador', async () => {
    const c = await company();
    const a = await person(c.id, [c.admin]);
    expect((await del(a.token, `/users/${a.id}`)).body.code).toBe('SELF_LOCKOUT');
    const p = await platform();
    const last = await del(p.token, `/users/${a.id}`);
    expect(last.status).toBe(409);
    expect(last.body.code).toBe('LAST_ADMIN');
    const b = await person(c.id, [c.admin]);
    expect((await del(a.token, `/users/${b.id}`)).status).toBe(200);
    expect(await User.countDocuments({ _id: a.id })).toBe(1);
  });

  it('plataforma: no se elimina al último administrador de plataforma; una empresa no ve cuentas de plataforma', async () => {
    const p = await platform();
    const q = await person(null, [p.role]);
    const c = await company();
    const a = await person(c.id, [c.admin]);
    expect((await del(a.token, `/users/${q.id}`)).status).toBe(404);
    expect((await del(p.token, `/users/${q.id}`)).status).toBe(200);
    // Ahora p es el único: otro administrador de plataforma no existe para eliminarlo, y él no puede eliminarse a sí mismo.
    expect((await del(p.token, `/users/${p.id}`)).body.code).toBe('SELF_LOCKOUT');
  });

  it('sin permiso users.delete: 403; otra empresa: 404', async () => {
    const c = await company();
    const d = await company();
    const sinPermiso = await Role.create({ name: 'Editor', companyId: c.id, permissions: ['users.read', 'users.update', 'sales.read'] });
    const e = await person(c.id, [sinPermiso._id]);
    const s = await person(c.id, [c.seller]);
    expect((await del(e.token, `/users/${s.id}`)).status).toBe(403);
    const other = await person(d.id, [d.admin]);
    expect((await del(other.token, `/users/${s.id}`)).status).toBe(404);
    expect(await User.countDocuments({ _id: s.id })).toBe(1);
  });
});

describe('eliminar sucursales y empresas', () => {
  it('sucursal sin historial se elimina (con filas de existencias en cero); con una venta, 409', async () => {
    const c = await company();
    const a = await person(c.id, [c.admin]);
    const empty = await Branch.create({ companyId: c.id, name: 'Sucursal Centro', code: 'CEN' });
    await VariantStock.create({ companyId: c.id, branchId: empty._id, productId: oid(), variantId: oid(), quantity: 0 });
    expect((await del(a.token, `/branches/${empty._id}`)).status).toBe(200);
    expect(await Branch.countDocuments({ _id: empty._id })).toBe(0);
    expect(await VariantStock.countDocuments({ branchId: empty._id })).toBe(0);
    const used = await Branch.create({ companyId: c.id, name: 'Norte', code: 'NOR' });
    await Sale.create({ companyId: c.id, branchId: used._id, items: [{ productId: oid(), quantity: 1, unitPrice: 10, subtotal: 10 }], total: 10 });
    const res = await del(a.token, `/branches/${used._id}`);
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/1 venta.*Desactívala/);
    const stocked = await Branch.create({ companyId: c.id, name: 'Sur', code: 'SUR' });
    await VariantStock.create({ companyId: c.id, branchId: stocked._id, productId: oid(), variantId: oid(), quantity: 3 });
    expect((await del(a.token, `/branches/${stocked._id}`)).status).toBe(409);
    const d = await company();
    const other = await person(d.id, [d.admin]);
    expect((await del(other.token, `/branches/${used._id}`)).status).toBe(404);
  });

  it('empresa vacía (solo roles) se elimina con sus roles; con un usuario, 409 y nada cambia; empresa no-plataforma: 403', async () => {
    const p = await platform();
    const empty = await company();
    const ok = await del(p.token, `/companies/${empty.id}`);
    expect(ok.status).toBe(200);
    expect(await Company.countDocuments({ _id: empty.id })).toBe(0);
    expect(await Role.countDocuments({ companyId: empty.id })).toBe(0);
    expect(await Audit.findOne({ action: 'company.delete' }).lean()).toMatchObject({ metadata: { rolesEliminados: 2 } });
    const used = await company();
    const a = await person(used.id, [used.admin]);
    const blocked = await del(p.token, `/companies/${used.id}`);
    expect(blocked.status).toBe(409);
    expect(blocked.body.message).toMatch(/1 usuario/);
    expect(await Role.countDocuments({ companyId: used.id })).toBe(2);
    expect((await del(a.token, `/companies/${used.id}`)).status).toBe(403);
  });
});
