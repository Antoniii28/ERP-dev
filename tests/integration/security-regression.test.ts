import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let U: typeof import('../../apps/api/src/models/User.js').UserModel;
let R: typeof import('../../apps/api/src/models/Role.js').RoleModel;
let C: typeof import('../../apps/api/src/models/Company.js').CompanyModel;
let K: typeof import('../../apps/api/src/models/Customer.js').CustomerModel;
let security: typeof import('../../apps/api/src/utils/security.js');
let authService: typeof import('../../apps/api/src/services/authService.js');
const password = 'SyntheticPassword123';
const auth = (token: string) => ({ Authorization: 'Bearer ' + token });

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    instanceOpts: [{ launchTimeout: 60000 }],
  });
  process.env.MONGODB_URI = db.getUri();
  process.env.NODE_ENV = 'test';
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ UserModel: U } = await import('../../apps/api/src/models/User.js'));
  ({ RoleModel: R } = await import('../../apps/api/src/models/Role.js'));
  ({ CompanyModel: C } = await import('../../apps/api/src/models/Company.js'));
  ({ CustomerModel: K } = await import('../../apps/api/src/models/Customer.js'));
  security = await import('../../apps/api/src/utils/security.js');
  authService = await import('../../apps/api/src/services/authService.js');
  await mongoose.connect(db.getUri());
}, 120000);
afterEach(async () => {
  // Only this private replica set is ever connected in this test process.
  if (mongoose.connection.db) await mongoose.connection.db.dropDatabase();
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

async function fixture(
  permissions = [
    'users.read',
    'users.update',
    'users.create',
    'roles.read',
    'roles.create',
    'roles.update',
    'customers.read',
  ],
) {
  const company = await C.create({ name: 'Synthetic shoe store' });
  const role = await R.create({ name: 'Delegated manager', companyId: company._id, permissions });
  const user = await U.create({
    username: 'manager',
    email: 'manager@example.invalid',
    passwordHash: security.hashPassword(password),
    companyId: company._id,
    roleIds: [role._id],
  });
  return { company, role, user, token: security.createToken(String(user._id), 'access') };
}
async function platform() {
  const role = await R.create({ name: 'Platform', permissions: ['*'] });
  const user = await U.create({
    username: 'platform',
    email: 'platform@example.invalid',
    passwordHash: security.hashPassword(password),
    roleIds: [role._id],
  });
  return { role, user, token: security.createToken(String(user._id), 'access') };
}
async function login(email: string) {
  return request(app)
    .post('/api/v1/auth/login')
    .set('X-JAFORA-Client', 'mobile')
    .send({ email, password });
}

describe('Gate-0 security regressions', () => {
  it('blocks assigning a global administrator role to a tenant user', async () => {
    const a = await fixture();
    const p = await platform();
    const response = await request(app)
      .patch('/api/v1/users/' + a.user._id)
      .set(auth(a.token))
      .send({ roleIds: [String(p.role._id)] });
    expect(response.status).toBe(403);
    expect((await U.findById(a.user._id))!.roleIds.map(String)).toEqual([String(a.role._id)]);
    expect((await request(app).get('/api/v1/finance').set(auth(a.token))).status).toBe(403);
  });
  it('does not expose global roles to a tenant', async () => {
    const a = await fixture();
    await platform();
    const response = await request(app).get('/api/v1/roles').set(auth(a.token));
    expect(response.status).toBe(200);
    expect(response.body.data).toHaveLength(1);
  });
  it('blocks creating or editing roles above delegated permissions', async () => {
    const a = await fixture();
    for (const permissions of [['*'], ['finance.read']]) {
      expect(
        (
          await request(app)
            .post('/api/v1/roles')
            .set(auth(a.token))
            .send({ name: 'Escalation', permissions })
        ).status,
      ).toBe(403);
      expect(
        (
          await request(app)
            .patch('/api/v1/roles/' + a.role._id)
            .set(auth(a.token))
            .send({ permissions })
        ).status,
      ).toBe(403);
    }
  });
  it('prevents delegated managers changing privileged accounts', async () => {
    const a = await fixture();
    const privileged = await R.create({
      name: 'Finance',
      companyId: a.company._id,
      permissions: ['finance.read'],
    });
    const target = await U.create({
      username: 'finance',
      email: 'finance@example.invalid',
      passwordHash: security.hashPassword(password),
      companyId: a.company._id,
      roleIds: [privileged._id],
    });
    expect(
      (
        await request(app)
          .patch('/api/v1/users/' + target._id)
          .set(auth(a.token))
          .send({ password: 'AttackerPassword123' })
      ).status,
    ).toBe(403);
  });
  it('allows safe delegation and preserves roles in unrelated profile patches', async () => {
    const a = await fixture();
    const safe = await R.create({
      name: 'Reader',
      companyId: a.company._id,
      permissions: ['customers.read'],
    });
    const created = await request(app)
      .post('/api/v1/users')
      .set(auth(a.token))
      .send({
        username: 'reader',
        email: 'reader@example.invalid',
        password,
        roleIds: [String(safe._id)],
      });
    expect(created.status).toBe(201);
    expect(String(created.body.data.companyId)).toBe(String(a.company._id));
    expect(
      (
        await request(app)
          .patch('/api/v1/users/' + created.body.data._id)
          .set(auth(a.token))
          .send({ firstName: 'Updated' })
      ).status,
    ).toBe(200);
    expect((await U.findById(created.body.data._id))!.roleIds.map(String)).toEqual([
      String(safe._id),
    ]);
  });
  it('requires explicit company provisioning from platform and isolates the resulting user', async () => {
    const p = await platform();
    const a = await C.create({ name: 'Company A' }),
      b = await C.create({ name: 'Company B' });
    const role = await R.create({
      name: 'Reader',
      companyId: a._id,
      permissions: ['customers.read'],
    });
    const body = {
      username: 'reader',
      email: 'reader@example.invalid',
      password,
      roleIds: [String(role._id)],
    };
    expect((await request(app).post('/api/v1/users').set(auth(p.token)).send(body)).status).toBe(
      400,
    );
    const created = await request(app)
      .post('/api/v1/users')
      .set(auth(p.token))
      .send({ ...body, companyId: String(a._id) });
    expect(created.status).toBe(201);
    await K.create([
      { companyId: a._id, name: 'Client A' },
      { companyId: b._id, name: 'Client B' },
    ]);
    const token = security.createToken(created.body.data._id, 'access');
    const list = await request(app).get('/api/v1/customers').set(auth(token));
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(
      (
        await request(app)
          .get('/api/v1/customers?companyId=' + b._id)
          .set(auth(token))
      ).status,
    ).toBe(403);
  });
  it('rejects unassigned non-platform legacy accounts', async () => {
    const role = await R.create({ name: 'Unscoped', permissions: ['customers.read'] });
    const user = await U.create({
      username: 'unassigned',
      email: 'unassigned@example.invalid',
      passwordHash: security.hashPassword(password),
      roleIds: [role._id],
    });
    expect(
      (
        await request(app)
          .get('/api/v1/customers')
          .set(auth(security.createToken(String(user._id), 'access')))
      ).status,
    ).toBe(403);
  });
  it('immediately removes permissions of an inactive role', async () => {
    const a = await fixture();
    expect((await request(app).get('/api/v1/customers').set(auth(a.token))).status).toBe(200);
    await R.updateOne({ _id: a.role._id }, { isActive: false });
    expect((await request(app).get('/api/v1/customers').set(auth(a.token))).status).toBe(403);
  });
  it('rejects inactive companies for access, login and refresh', async () => {
    const a = await fixture();
    const session = await login(a.user.email);
    expect(session.status).toBe(200);
    await C.updateOne({ _id: a.company._id }, { isActive: false });
    expect(
      (await request(app).get('/api/v1/customers').set(auth(session.body.data.accessToken))).status,
    ).toBe(401);
    expect((await login(a.user.email)).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session.body.data.refreshToken })
      ).status,
    ).toBe(401);
  });
  it('invalidates access and refresh after logout', async () => {
    const a = await fixture();
    const session = await login(a.user.email);
    expect(session.status).toBe(200);
    expect(
      (await request(app).post('/api/v1/auth/logout').set(auth(session.body.data.accessToken)))
        .status,
    ).toBe(200);
    expect(
      (await request(app).get('/api/v1/auth/me').set(auth(session.body.data.accessToken))).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session.body.data.refreshToken })
      ).status,
    ).toBe(401);
  });
  it('rotates refresh tokens once, including concurrent replay', async () => {
    const a = await fixture();
    const session = await login(a.user.email);
    const body = { refreshToken: session.body.data.refreshToken };
    const results = await Promise.all([
      request(app).post('/api/v1/auth/refresh').set('X-JAFORA-Client', 'mobile').send(body),
      request(app).post('/api/v1/auth/refresh').set('X-JAFORA-Client', 'mobile').send(body),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual([200, 401]);
    expect(results.find((x) => x.status === 200)!.body.data.refreshToken).not.toBe(
      body.refreshToken,
    );
  });
  it('consumes a password reset once under concurrency and revokes old sessions', async () => {
    const a = await fixture();
    const session = await login(a.user.email);
    const reset = await authService.createPasswordReset(a.user.email);
    expect(reset).not.toBeNull();
    const results = await Promise.all(
      [
        authService.resetPassword(reset!.token, 'NewPasswordOne123'),
        authService.resetPassword(reset!.token, 'NewPasswordTwo123'),
      ].map((p) =>
        p.then(
          () => true,
          () => false,
        ),
      ),
    );
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(
      (await request(app).get('/api/v1/auth/me').set(auth(session.body.data.accessToken))).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session.body.data.refreshToken })
      ).status,
    ).toBe(401);
    await expect(authService.resetPassword(reset!.token, 'NewPassword123')).rejects.toThrow();
  });
  it('denies expired reset tokens and does not store the plain token', async () => {
    const a = await fixture();
    const reset = await authService.createPasswordReset(a.user.email);
    const stored = await U.findById(a.user._id).select('+passwordResetTokenHash');
    expect(stored!.passwordResetTokenHash).toBe(security.hashToken(reset!.token));
    expect(stored!.passwordResetTokenHash).not.toBe(reset!.token);
    await U.updateOne({ _id: a.user._id }, { passwordResetExpiresAt: new Date(0) });
    await expect(authService.resetPassword(reset!.token, 'NewPassword123')).rejects.toThrow();
  });
  it('allows commercial lookups without unrelated organization permissions', async () => {
    const a = await fixture(['sales.create']);
    expect((await request(app).get('/api/v1/companies').set(auth(a.token))).status).toBe(403);
    const lookups = await request(app).get('/api/v1/operations/lookups').set(auth(a.token));
    expect(lookups.status).toBe(200);
    expect(lookups.body.data.companies.map((x: { _id: string }) => x._id)).toEqual([
      String(a.company._id),
    ]);
  });

  it('rejects untrusted browser origins on cookie authentication endpoints', async () => {
    expect(
      (
        await request(app)
          .post('/api/v1/auth/login')
          .set('Origin', 'https://untrusted.example')
          .send({ email: 'nobody@example.invalid', password })
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .set('Origin', 'https://untrusted.example')
          .send({})
      ).status,
    ).toBe(403);
  });
  it('revokes credentials after an administrative password change', async () => {
    const a = await fixture();
    const p = await platform();
    const session = await login(a.user.email);
    expect(session.status).toBe(200);
    const changed = await request(app)
      .patch('/api/v1/users/' + a.user._id)
      .set(auth(p.token))
      .send({ password: 'ChangedPassword123' });
    expect(changed.status).toBe(200);
    expect(
      (await request(app).get('/api/v1/auth/me').set(auth(session.body.data.accessToken))).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: session.body.data.refreshToken })
      ).status,
    ).toBe(401);
  });

  it('allows only platform administrators to assign an unscoped legacy user to a company', async () => {
    const a = await fixture();
    const p = await platform();
    const role = await R.create({ name: 'Legacy reader', permissions: ['customers.read'] });
    const target = await U.create({
      username: 'legacy',
      email: 'legacy@example.invalid',
      passwordHash: security.hashPassword(password),
      roleIds: [role._id],
    });
    const body = { companyId: String(a.company._id), roleIds: [String(a.role._id)] };
    expect(
      (
        await request(app)
          .patch('/api/v1/users/' + target._id + '/company')
          .set(auth(a.token))
          .send(body)
      ).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch('/api/v1/users/' + target._id + '/company')
          .set(auth(p.token))
          .send(body)
      ).status,
    ).toBe(200);
    expect(String((await U.findById(target._id))!.companyId)).toBe(String(a.company._id));
    expect(
      (
        await request(app)
          .patch('/api/v1/users/' + target._id + '/company')
          .set(auth(p.token))
          .send(body)
      ).status,
    ).toBe(400);
  });
});
