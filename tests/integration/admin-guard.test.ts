// Protección del último administrador activo de cada empresa (validada en la API).
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Audit: typeof import('../../apps/api/src/models/AuditLog.js').AuditLogModel;
let security: typeof import('../../apps/api/src/utils/security.js');
const auth = (t: string) => ({ Authorization: 'Bearer ' + t });
const SELLER = ['sales.read', 'sales.create'];
// Un administrador real incluye los permisos que delega (regla existente: no se administran permisos superiores a los propios).
const ADMIN = ['users.read', 'users.create', 'users.update', 'roles.read', 'roles.create', 'roles.update', ...SELLER];

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ CompanyModel: Company } = await import('../../apps/api/src/models/Company.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  ({ AuditLogModel: Audit } = await import('../../apps/api/src/models/AuditLog.js'));
  security = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
  await Promise.all([Company.init(), Role.init(), User.init(), Audit.init()]);
}, 120000);
afterEach(async () => {
  await Company.deleteMany({});
  await Role.deleteMany({});
  await User.deleteMany({});
  await Audit.deleteMany({});
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

let seq = 0;
type Id = mongoose.Types.ObjectId | string;
const person = async (companyId: Id | null, roleIds: Id[], name = 'u') => {
  const n = ++seq;
  const user = await User.create({ username: name + n, email: `${name}${n}@example.invalid`, passwordHash: security.hashPassword('SyntheticPassword123'), companyId, roleIds });
  return { id: String(user._id), token: security.createToken(String(user._id), 'access') };
};
/** Empresa con N administradores y un vendedor. */
const company = async (admins: number) => {
  const c = await Company.create({ name: 'Zapatería sintética ' + ++seq });
  const adminRole = await Role.create({ name: 'Administrador', companyId: c._id, permissions: ADMIN });
  const sellerRole = await Role.create({ name: 'Vendedor', companyId: c._id, permissions: SELLER });
  const list = [];
  for (let i = 0; i < admins; i++) list.push(await person(c._id, [adminRole._id], 'admin'));
  const seller = await person(c._id, [sellerRole._id], 'vendedor');
  return { id: String(c._id), adminRole: String(adminRole._id), sellerRole: String(sellerRole._id), admins: list, seller };
};
const platform = async () => {
  const role = await Role.create({ name: 'Plataforma ' + ++seq, companyId: null, permissions: ['*'] });
  return person(null, [role._id], 'plataforma');
};
const patchUser = (token: string, id: string, body: object) => request(app).patch('/api/v1/users/' + id).set(auth(token)).send(body);
const patchRole = (token: string, id: string, body: object) => request(app).patch('/api/v1/roles/' + id).set(auth(token)).send(body);
const isActive = async (id: string) => (await User.findById(id).lean())!.isActive;

describe('empresa con un solo administrador', () => {
  it('no se puede desactivar al último administrador (ni siquiera la plataforma) y queda en la bitácora', async () => {
    const c = await company(1);
    const p = await platform();
    const res = await patchUser(p.token, c.admins[0]!.id, { isActive: false });
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ success: false, code: 'LAST_ADMIN' });
    expect(res.body.message).toMatch(/se quedaría sin administradores activos/);
    expect(await isActive(c.admins[0]!.id)).toBe(true);
    const log = await Audit.findOne({ action: 'security.admin_guard.blocked' }).lean();
    expect(log).toMatchObject({ companyId: new mongoose.Types.ObjectId(c.id), entityType: 'User', metadata: { operation: 'user.deactivate', reason: 'LAST_ADMIN' } });
  });

  it('el administrador no puede desactivarse a sí mismo', async () => {
    const c = await company(1);
    const res = await patchUser(c.admins[0]!.token, c.admins[0]!.id, { isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('SELF_LOCKOUT');
    expect(await isActive(c.admins[0]!.id)).toBe(true);
  });

  it('no se puede cambiar el rol del último administrador por uno sin capacidad administrativa', async () => {
    const c = await company(1);
    const p = await platform();
    const res = await patchUser(p.token, c.admins[0]!.id, { roleIds: [c.sellerRole] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LAST_ADMIN');
    expect((await User.findById(c.admins[0]!.id).lean())!.roleIds.map(String)).toEqual([c.adminRole]);
  });

  it('no se puede desactivar el rol Administrador ni quitarle los permisos que administran', async () => {
    const c = await company(1);
    const deactivate = await patchRole(c.admins[0]!.token, c.adminRole, { isActive: false });
    expect(deactivate.status).toBe(409);
    expect(deactivate.body.code).toBe('LAST_ADMIN');
    const strip = await patchRole(c.admins[0]!.token, c.adminRole, { permissions: ADMIN.filter((p) => p !== 'roles.update') });
    expect(strip.status).toBe(409);
    const role = await Role.findById(c.adminRole).lean();
    expect(role).toMatchObject({ isActive: true });
    expect(role!.permissions).toContain('roles.update');
    expect(await Audit.countDocuments({ action: 'security.admin_guard.blocked', entityType: 'Role' })).toBe(2);
  });

  it('operaciones seguras siguen permitidas: desactivar al vendedor, editar el nombre del rol o añadir permisos', async () => {
    const c = await company(1);
    const a = c.admins[0]!;
    expect((await patchUser(a.token, c.seller.id, { isActive: false })).status).toBe(200);
    expect(await isActive(c.seller.id)).toBe(false);
    expect((await patchUser(a.token, c.seller.id, { isActive: true })).status).toBe(200);
    expect((await patchRole(a.token, c.adminRole, { name: 'Administración' })).status).toBe(200);
    expect((await patchRole(a.token, c.sellerRole, { isActive: false })).status).toBe(200);
  });
});

describe('empresa con dos administradores', () => {
  it('se puede desactivar a otro administrador; después ya no se puede desactivar al que queda', async () => {
    const c = await company(2);
    const [a, b] = c.admins as [{ id: string; token: string }, { id: string; token: string }];
    expect((await patchUser(a.token, b.id, { isActive: false })).status).toBe(200);
    expect(await isActive(b.id)).toBe(false);
    const p = await platform();
    expect((await patchUser(p.token, a.id, { isActive: false })).body.code).toBe('LAST_ADMIN');
    // Reactivar al segundo vuelve a permitirlo.
    expect((await patchUser(a.token, b.id, { isActive: true })).status).toBe(200);
    expect((await patchUser(p.token, a.id, { isActive: false })).status).toBe(200);
  });

  it('se puede cambiar el rol de otro administrador, pero nadie puede quitarse a sí mismo la capacidad administrativa', async () => {
    const c = await company(2);
    const [a, b] = c.admins as [{ id: string; token: string }, { id: string; token: string }];
    const self = await patchUser(a.token, a.id, { roleIds: [c.sellerRole] });
    expect(self.status).toBe(409);
    expect(self.body.code).toBe('SELF_LOCKOUT');
    expect(self.body.message).toMatch(/perderías tu propia capacidad/);
    expect((await patchUser(a.token, b.id, { roleIds: [c.sellerRole] })).status).toBe(200);
    // A conserva su capacidad.
    expect((await request(app).get('/api/v1/users').set(auth(a.token))).status).toBe(200);
  });

  it('quitar permisos al rol que ambos comparten dejaría a la empresa sin administradores', async () => {
    const c = await company(2);
    const res = await patchRole(c.admins[0]!.token, c.adminRole, { permissions: ['users.read', 'roles.read'] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LAST_ADMIN');
  });

  it('si otra persona administra con un rol distinto, el rol Administrador sí puede desactivarse (por la plataforma)', async () => {
    const c = await company(1);
    const backup = await Role.create({ name: 'Gerencia', companyId: c.id, permissions: ADMIN });
    const manager = await person(c.id, [backup._id], 'gerente');
    const p = await platform();
    expect((await patchRole(p.token, c.adminRole, { isActive: false })).status).toBe(200);
    // Ahora el único administrador es el gerente: su rol ya no se puede desactivar.
    expect((await patchRole(p.token, String(backup._id), { isActive: false })).body.code).toBe('LAST_ADMIN');
    expect(await isActive(manager.id)).toBe(true);
  });

  it('dos administradores que se desactivan mutuamente al mismo tiempo: solo uno lo logra', async () => {
    const c = await company(2);
    const [a, b] = c.admins as [{ id: string; token: string }, { id: string; token: string }];
    const results = await Promise.all([patchUser(a.token, b.id, { isActive: false }), patchUser(b.token, a.id, { isActive: false })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const active = (await Promise.all([isActive(a.id), isActive(b.id)])).filter(Boolean);
    expect(active).toHaveLength(1);
  });
});

describe('aislamiento entre empresas', () => {
  it('un administrador no puede desactivar usuarios ni roles de otra empresa', async () => {
    const x = await company(2);
    const y = await company(1);
    const user = await patchUser(x.admins[0]!.token, y.admins[0]!.id, { isActive: false });
    expect(user.status).toBeGreaterThanOrEqual(400);
    expect(user.status).toBeLessThan(500);
    const role = await patchRole(x.admins[0]!.token, y.adminRole, { isActive: false });
    expect(role.status).toBe(403);
    expect(await isActive(y.admins[0]!.id)).toBe(true);
    expect((await Role.findById(y.adminRole).lean())!.isActive).toBe(true);
  });

  it('los administradores de otra empresa no cuentan: la empresa Y sigue protegida aunque X tenga varios', async () => {
    const x = await company(3);
    const y = await company(1);
    const p = await platform();
    expect((await patchUser(p.token, y.admins[0]!.id, { isActive: false })).body.code).toBe('LAST_ADMIN');
    expect((await patchUser(p.token, x.admins[0]!.id, { isActive: false })).status).toBe(200);
  });
});
