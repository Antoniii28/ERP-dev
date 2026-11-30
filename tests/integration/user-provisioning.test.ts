// Alta de usuarios de empresa: roles base por empresa, administradores de EMPRESA (no de plataforma),
// rechazo de roles globales y de usuarios sin rol, y aislamiento entre empresas.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Audit: typeof import('../../apps/api/src/models/AuditLog.js').AuditLogModel;
let security: typeof import('../../apps/api/src/utils/security.js');
const auth = (t: string) => ({ Authorization: 'Bearer ' + t });
const PASSWORD = 'ClaveSintetica123';

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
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

/** Igual que producción: el dueño es una cuenta de plataforma con el rol global «*». */
const platformOwner = async () => {
  const role = await Role.create({ name: 'Administrador', companyId: null, permissions: ['*'] });
  const u = await User.create({ username: 'dueno', email: 'dueno@example.invalid', passwordHash: security.hashPassword(PASSWORD), companyId: null, roleIds: [role._id] });
  return { token: security.createToken(String(u._id), 'access'), globalRole: String(role._id) };
};
const newCompany = async (token: string, name: string) => {
  const res = await request(app).post('/api/v1/companies').set(auth(token)).send({ name });
  expect(res.status).toBe(201);
  return String(res.body.data._id);
};
const rolesOf = async (companyId: string) => Role.find({ companyId }).lean();
const roleId = async (companyId: string, name: string) => String((await Role.findOne({ companyId, name }).lean())!._id);
const createUser = (token: string, body: Record<string, unknown>) => request(app).post('/api/v1/users').set(auth(token)).send(body);
const login = async (email: string) => {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password: PASSWORD });
  expect(res.status).toBe(200);
  return res.body.data as { accessToken: string; user: { companyId?: string; roles: Array<{ name: string; permissions: string[] }> } };
};

describe('roles base por empresa', () => {
  it('una empresa nueva nace con sus 4 roles base, ninguno con «*», y queda en la bitácora', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería Demo JAFORA');
    const roles = await rolesOf(companyId);
    expect(roles.map((r) => r.name).sort()).toEqual(['Administrador de empresa', 'Consulta', 'Encargado de inventario', 'Vendedor']);
    expect(roles.every((r) => !r.permissions.includes('*') && String(r.companyId) === companyId)).toBe(true);
    const admin = roles.find((r) => r.name === 'Administrador de empresa')!;
    expect(admin.permissions).toEqual(expect.arrayContaining(['users.update', 'roles.update', 'sales.create', 'reports.read']));
    expect(admin.permissions).not.toContain('companies.create');
    expect(await Audit.countDocuments({ action: 'role.create', companyId })).toBe(4);
  });

  it('POST /roles/base crea solo los que faltan y no toca roles existentes', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería A');
    await Role.deleteOne({ companyId, name: 'Consulta' });
    await Role.updateOne({ companyId, name: 'Vendedor' }, { permissions: ['sales.read'] });
    const first = await request(app).post('/api/v1/roles/base').set(auth(owner.token)).send({ companyId });
    expect(first.status).toBe(201);
    expect(first.body.data).toMatchObject({ created: ['Consulta'] });
    expect((await Role.findOne({ companyId, name: 'Vendedor' }).lean())!.permissions).toEqual(['sales.read']);
    const again = await request(app).post('/api/v1/roles/base').set(auth(owner.token)).send({ companyId });
    expect(again.status).toBe(200);
    expect(again.body.data.created).toEqual([]);
  });
});

describe('alta de usuarios de empresa', () => {
  it('la plataforma crea un ADMINISTRADOR DE EMPRESA: administra su empresa, no la plataforma', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería Demo JAFORA');
    const other = await newCompany(owner.token, 'Otra zapatería');
    const res = await createUser(owner.token, { username: 'admin_emp', email: 'admin.emp@example.invalid', password: PASSWORD, companyId, roleIds: [await roleId(companyId, 'Administrador de empresa')], confirmPassword: PASSWORD });
    expect(res.status).toBe(201);
    expect(String(res.body.data.companyId)).toBe(companyId);
    // La confirmación de contraseña nunca se guarda.
    const stored = await User.findById(res.body.data._id).lean();
    expect(stored).not.toHaveProperty('confirmPassword');
    const session = await login('admin.emp@example.invalid');
    expect(session.user.companyId).toBe(companyId);
    expect(session.user.roles.flatMap((r) => r.permissions)).not.toContain('*');
    const t = session.accessToken;
    // Administra usuarios y roles de SU empresa…
    expect((await request(app).get('/api/v1/users').set(auth(t))).body.data.every((u: { companyId: string }) => u.companyId === companyId)).toBe(true);
    expect((await request(app).get('/api/v1/roles').set(auth(t))).body.data.every((r: { companyId: string }) => r.companyId === companyId)).toBe(true);
    // …pero no es de plataforma: no crea empresas ni actúa sobre otra.
    expect((await request(app).post('/api/v1/companies').set(auth(t)).send({ name: 'Intento' })).status).toBe(403);
    expect((await request(app).post('/api/v1/roles/base').set(auth(t)).send({ companyId: other })).status).toBe(403);
    expect((await createUser(t, { username: 'usuario_x', email: 'x@example.invalid', password: PASSWORD, companyId: other, roleIds: [await roleId(other, 'Vendedor')] })).status).toBe(403);
    // Y da de alta a un vendedor de su empresa.
    const seller = await createUser(t, { username: 'vendedor1', email: 'vendedor1@example.invalid', password: PASSWORD, roleIds: [await roleId(companyId, 'Vendedor')] });
    expect(seller.status).toBe(201);
    expect(String(seller.body.data.companyId)).toBe(companyId);
    // No puede asignar un rol de otra empresa a su usuario.
    expect((await createUser(t, { username: 'usuario_y', email: 'y@example.invalid', password: PASSWORD, roleIds: [await roleId(other, 'Vendedor')] })).status).toBe(403);
  });

  it('rechaza el rol global de plataforma para un usuario de empresa', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería B');
    const res = await createUser(owner.token, { username: 'usuario_z', email: 'z@example.invalid', password: PASSWORD, companyId, roleIds: [owner.globalRole] });
    expect(res.status).toBe(403);
    expect(await User.countDocuments({ email: 'z@example.invalid' })).toBe(0);
  });

  it('rechaza crear un usuario de empresa sin roles (antes se creaba una cuenta sin permisos) y quitarle todos los roles', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería C');
    const res = await createUser(owner.token, { username: 'sinrol', email: 'sinrol@example.invalid', password: PASSWORD, companyId, roleIds: [] });
    expect(res.status).toBe(400);
    expect(res.body.message).toBe('Asigna al menos un rol de la empresa al usuario');
    expect(await User.countDocuments({ email: 'sinrol@example.invalid' })).toBe(0);
    const ok = await createUser(owner.token, { username: 'conrol', email: 'conrol@example.invalid', password: PASSWORD, companyId, roleIds: [await roleId(companyId, 'Vendedor')] });
    expect(ok.status).toBe(201);
    const strip = await request(app).patch('/api/v1/users/' + ok.body.data._id).set(auth(owner.token)).send({ roleIds: [] });
    expect(strip.status).toBe(400);
  });

  it('respeta la contraseña mínima y la protección del último administrador de la empresa', async () => {
    const owner = await platformOwner();
    const companyId = await newCompany(owner.token, 'Zapatería D');
    expect((await createUser(owner.token, { username: 'corta', email: 'corta@example.invalid', password: 'corta', companyId, roleIds: [await roleId(companyId, 'Vendedor')] })).status).toBe(400);
    const admin = await createUser(owner.token, { username: 'unico', email: 'unico@example.invalid', password: PASSWORD, companyId, roleIds: [await roleId(companyId, 'Administrador de empresa')] });
    expect(admin.status).toBe(201);
    const res = await request(app).patch('/api/v1/users/' + admin.body.data._id).set(auth(owner.token)).send({ isActive: false });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe('LAST_ADMIN');
  });
});
