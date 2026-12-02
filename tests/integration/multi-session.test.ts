// Varias sesiones por cuenta (web + Android): independientes, con rotación de refresh token y revocación.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let Company: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let Role: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
let Session: typeof import('../../apps/api/src/models/Session.js').SessionModel;
let security: typeof import('../../apps/api/src/utils/security.js');
const PASSWORD = 'ClaveSintetica123';
const bearer = (t: string) => ({ Authorization: 'Bearer ' + t });
const MOBILE = { 'X-JAFORA-Client': 'mobile', 'User-Agent': 'okhttp/4.12.0' };

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ CompanyModel: Company } = await import('../../apps/api/src/models/Company.js'));
  ({ RoleModel: Role } = await import('../../apps/api/src/models/Role.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  ({ SessionModel: Session } = await import('../../apps/api/src/models/Session.js'));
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
const setup = async () => {
  const c = await Company.create({ name: 'Zapatería sintética ' + ++seq });
  const admin = await Role.create({ name: 'Administrador de empresa', companyId: c._id, permissions: ['users.read', 'users.update', 'roles.update', 'sales.read'] });
  const seller = await Role.create({ name: 'Vendedor', companyId: c._id, permissions: ['sales.read'] });
  const mk = async (r: mongoose.Types.ObjectId) => {
    const n = ++seq;
    return User.create({ username: 'cuenta' + n, email: `cuenta${n}@example.invalid`, passwordHash: security.hashPassword(PASSWORD), companyId: c._id, roleIds: [r] });
  };
  return { admin: await mk(admin._id), seller: await mk(seller._id) };
};
/** Web: cookie httpOnly (agente con cookies). Android: refresh token en el cuerpo. */
const loginWeb = async (email: string) => {
  const agent = request.agent(app);
  const r = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
  expect(r.status).toBe(200);
  expect(r.body.data.refreshToken).toBeUndefined();
  return { agent, access: r.body.data.accessToken as string };
};
const loginMobile = async (email: string) => {
  const r = await request(app).post('/api/v1/auth/login').set(MOBILE).send({ email, password: PASSWORD });
  expect(r.status).toBe(200);
  return { access: r.body.data.accessToken as string, refresh: r.body.data.refreshToken as string };
};
const me = (access: string) => request(app).get('/api/v1/auth/me').set(bearer(access));
const refreshMobile = (token: string) => request(app).post('/api/v1/auth/refresh').set(MOBILE).send({ refreshToken: token });

describe('sesiones simultáneas web + Android', () => {
  it('iniciar sesión en Android NO cierra la web (y viceversa); cada una se renueva por separado', async () => {
    const { seller } = await setup();
    const web = await loginWeb(seller.email);
    const mobile = await loginMobile(seller.email);
    const web2 = await loginWeb(seller.email); // segundo navegador
    for (const t of [web.access, mobile.access, web2.access]) expect((await me(t)).status).toBe(200);
    expect(await Session.countDocuments({ userId: seller._id, revokedAt: null })).toBe(3);
    // Renovación web por cookie y Android por cuerpo, ambas válidas.
    const rw = await web.agent.post('/api/v1/auth/refresh').send({});
    expect(rw.status).toBe(200);
    const rm = await refreshMobile(mobile.refresh);
    expect(rm.status).toBe(200);
    expect(rm.body.data.refreshToken).not.toBe(mobile.refresh);
    expect((await me(rm.body.data.accessToken)).status).toBe(200);
    expect((await me(web2.access)).status).toBe(200);
  });

  it('carrera entre pestañas: el token anterior dentro de 30 s da 401 pero NO revoca la sesión', async () => {
    const { seller } = await setup();
    const mobile = await loginMobile(seller.email);
    const rotated = await refreshMobile(mobile.refresh);
    expect((await refreshMobile(mobile.refresh)).status).toBe(401);
    expect((await refreshMobile(rotated.body.data.refreshToken)).status).toBe(200);
  });

  it('reutilizar un refresh token ya rotado (fuera del margen) revoca SOLO esa sesión (posible robo)', async () => {
    const { seller } = await setup();
    const web = await loginWeb(seller.email);
    const mobile = await loginMobile(seller.email);
    const rotated = await refreshMobile(mobile.refresh);
    expect(rotated.status).toBe(200);
    await Session.updateMany({ userId: seller._id }, { rotatedAt: new Date(Date.now() - 60000) });
    const reuse = await refreshMobile(mobile.refresh);
    expect(reuse.status).toBe(401);
    // La sesión Android queda revocada (también su token nuevo); la web sigue.
    expect((await refreshMobile(rotated.body.data.refreshToken)).status).toBe(401);
    expect((await me(rotated.body.data.accessToken)).status).toBe(401);
    expect((await me(web.access)).status).toBe(200);
  });

  it('cerrar sesión en un dispositivo no cierra los demás', async () => {
    const { seller } = await setup();
    const web = await loginWeb(seller.email);
    const mobile = await loginMobile(seller.email);
    expect((await web.agent.post('/api/v1/auth/logout').set(bearer(web.access))).status).toBe(200);
    expect((await me(web.access)).status).toBe(401);
    expect((await web.agent.post('/api/v1/auth/refresh').send({})).status).toBe(401);
    expect((await me(mobile.access)).status).toBe(200);
    expect((await refreshMobile(mobile.refresh)).status).toBe(200);
  });

  it('lista de sesiones, cerrar una concreta y cerrar todas las demás', async () => {
    const { seller } = await setup();
    const web = await loginWeb(seller.email);
    const mobile = await loginMobile(seller.email);
    const other = await loginWeb(seller.email);
    const list = await request(app).get('/api/v1/auth/sessions').set(bearer(web.access));
    expect(list.body.data).toHaveLength(3);
    expect(list.body.data.filter((s: { current: boolean }) => s.current)).toHaveLength(1);
    expect(list.body.data.map((s: { client: string }) => s.client).sort()).toEqual(['mobile', 'web', 'web']);
    expect(JSON.stringify(list.body.data)).not.toMatch(/tokenHash/);
    const mobileSession = list.body.data.find((s: { client: string }) => s.client === 'mobile');
    expect((await request(app).delete('/api/v1/auth/sessions/' + mobileSession.id).set(bearer(web.access))).status).toBe(200);
    expect((await me(mobile.access)).status).toBe(401);
    const others = await request(app).post('/api/v1/auth/sessions/revoke-others').set(bearer(web.access));
    expect(others.body.data.revoked).toBe(1);
    expect((await me(other.access)).status).toBe(401);
    expect((await me(web.access)).status).toBe(200);
  });

  it('cambiar la contraseña, desactivar la cuenta o revocar desde administración cierra TODAS las sesiones', async () => {
    const { admin, seller } = await setup();
    const adminWeb = await loginWeb(admin.email);
    const patch = (body: object) => request(app).patch('/api/v1/users/' + seller._id).set(bearer(adminWeb.access)).send(body);
    let web = await loginWeb(seller.email);
    let mobile = await loginMobile(seller.email);
    expect((await patch({ password: 'OtraClave456' })).status).toBe(200);
    expect((await me(web.access)).status).toBe(401);
    expect((await me(mobile.access)).status).toBe(401);
    expect((await refreshMobile(mobile.refresh)).status).toBe(401);
    await User.updateOne({ _id: seller._id }, { passwordHash: security.hashPassword(PASSWORD) });
    web = await loginWeb(seller.email);
    mobile = await loginMobile(seller.email);
    const revoke = await request(app).post(`/api/v1/users/${seller._id}/sessions/revoke`).set(bearer(adminWeb.access));
    expect(revoke.status).toBe(200);
    expect((await me(web.access)).status).toBe(401);
    expect((await refreshMobile(mobile.refresh)).status).toBe(401);
    mobile = await loginMobile(seller.email);
    expect((await patch({ isActive: false })).status).toBe(200);
    expect((await me(mobile.access)).status).toBe(401);
    expect((await refreshMobile(mobile.refresh)).status).toBe(401);
    // El administrador no se vio afectado.
    expect((await me(adminWeb.access)).status).toBe(200);
  });

  it('otra empresa no puede revocar las sesiones de un usuario ajeno', async () => {
    const a = await setup();
    const b = await setup();
    const bAdmin = await loginWeb(b.admin.email);
    const mobile = await loginMobile(a.seller.email);
    expect((await request(app).post(`/api/v1/users/${a.seller._id}/sessions/revoke`).set(bearer(bAdmin.access))).status).toBe(400);
    expect((await me(mobile.access)).status).toBe(200);
    // Tampoco puede cerrar una sesión ajena por su identificador.
    const session = await Session.findOne({ userId: a.seller._id }).lean();
    expect((await request(app).delete('/api/v1/auth/sessions/' + session!._id).set(bearer(bAdmin.access))).body.data.revoked).toBe(false);
    expect((await me(mobile.access)).status).toBe(200);
  });

  it('un refresh token anterior a las sesiones múltiples se migra una sola vez (nadie pierde la sesión al desplegar)', async () => {
    const { seller } = await setup();
    const legacy = security.createToken(String(seller._id), 'refresh', 0);
    await User.updateOne({ _id: seller._id }, { refreshTokenHash: security.hashToken(legacy) });
    const migrated = await refreshMobile(legacy);
    expect(migrated.status).toBe(200);
    expect((await me(migrated.body.data.accessToken)).status).toBe(200);
    expect(await Session.countDocuments({ userId: seller._id })).toBe(1);
    expect((await refreshMobile(legacy)).status).toBe(401);
    expect((await refreshMobile(migrated.body.data.refreshToken)).status).toBe(200);
  });
});
