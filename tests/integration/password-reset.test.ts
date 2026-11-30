// Recuperación de contraseña por HTTP, de la solicitud al cambio efectivo.
// El proveedor de correo (Resend) se sustituye por un doble que captura el enlace: nunca se envía un correo real.
import mongoose from 'mongoose';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const sent: Array<{ to: string; resetUrl: string }> = [];
vi.mock('../../apps/api/src/services/emailService.js', () => ({
  sendPasswordResetEmail: vi.fn(async (msg: { to: string; name: string; resetUrl: string }) => {
    sent.push({ to: msg.to, resetUrl: msg.resetUrl });
  }),
}));

let db: MongoMemoryReplSet;
let app: typeof import('../../apps/api/src/app.js').app;
let User: typeof import('../../apps/api/src/models/User.js').UserModel;
const GENERIC = 'Si existe una cuenta activa con ese correo, recibirás instrucciones para restablecer tu contraseña';
const settle = () => new Promise((r) => setTimeout(r, 50));

beforeAll(async () => {
  db = await MongoMemoryReplSet.create({ replSet: { count: 1 }, instanceOpts: [{ launchTimeout: 60000 }] });
  process.env.NODE_ENV = 'test';
  process.env.MONGODB_URI = db.getUri();
  process.env.WEB_URL = 'https://web.example.invalid';
  ({ app } = await import('../../apps/api/src/app.js'));
  ({ UserModel: User } = await import('../../apps/api/src/models/User.js'));
  const { CompanyModel } = await import('../../apps/api/src/models/Company.js');
  const { RoleModel } = await import('../../apps/api/src/models/Role.js');
  const { hashPassword } = await import('../../apps/api/src/utils/security.js');
  await mongoose.connect(db.getUri());
  const company = await CompanyModel.create({ name: 'Zapatería sintética de recuperación' });
  const role = await RoleModel.create({ name: 'Vendedor', companyId: company._id, permissions: ['sales.read'] });
  await User.create({
    username: 'recupera',
    email: 'recupera@example.invalid',
    passwordHash: hashPassword('ClaveOriginal123'),
    companyId: company._id,
    roleIds: [role._id],
  });
}, 120000);
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});

describe('recuperación de contraseña (HTTP)', () => {
  it('flujo completo: solicitud, enlace de un solo uso, cambio efectivo y sesiones anteriores revocadas', async () => {
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'recupera@example.invalid', password: 'ClaveOriginal123' });
    expect(login.status).toBe(200);
    const oldAccess = login.body.data.accessToken as string;
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer ' + oldAccess)).status).toBe(200);

    // 1) Correo inexistente: misma respuesta y ningún envío (no revela qué cuentas existen).
    const unknown = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'nadie@example.invalid' });
    await settle();
    expect(unknown.status).toBe(200);
    expect(unknown.body.message).toBe(GENERIC);
    expect(sent).toHaveLength(0);

    // 2) Correo existente (en mayúsculas): misma respuesta, un envío con enlace a la web.
    const known = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'RECUPERA@example.invalid' });
    await settle();
    expect(known.status).toBe(200);
    expect(known.body.message).toBe(GENERIC);
    expect(JSON.stringify(known.body)).not.toMatch(/token/i);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('recupera@example.invalid');
    const url = new URL(sent[0]!.resetUrl);
    expect(url.origin + url.pathname).toBe('https://web.example.invalid/reset-password');
    const token = url.searchParams.get('token')!;
    expect(token.length).toBeGreaterThanOrEqual(40);

    // El token no se guarda en texto plano.
    const stored = await User.findOne({ email: 'recupera@example.invalid' }).select('+passwordResetTokenHash +passwordHash').lean();
    expect(stored!.passwordResetTokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored!.passwordResetTokenHash).not.toBe(token);
    expect(stored!.passwordHash).not.toContain('ClaveOriginal123');

    // 3) Cambio de contraseña con el enlace.
    const reset = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'ClaveNueva456' });
    expect(reset.status).toBe(200);
    expect(reset.body.message).toBe('Contraseña actualizada correctamente');

    // Las sesiones abiertas antes del cambio dejan de valer.
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer ' + oldAccess)).status).toBe(401);
    // La contraseña anterior ya no entra; la nueva sí.
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'recupera@example.invalid', password: 'ClaveOriginal123' })).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/login').send({ email: 'recupera@example.invalid', password: 'ClaveNueva456' })).status).toBe(200);

    // 4) El mismo enlace no se puede reutilizar.
    const reuse = await request(app).post('/api/v1/auth/reset-password').send({ token, password: 'OtraClave789' });
    expect(reuse.status).toBe(400);
    expect(reuse.body.message).toBe('El enlace de recuperación es inválido o ha expirado');

    // 5) Un token inventado se rechaza con el mismo mensaje.
    const forged = await request(app).post('/api/v1/auth/reset-password').send({ token: 'x'.repeat(43), password: 'OtraClave789' });
    expect(forged.status).toBe(400);
    expect(forged.body.message).toBe('El enlace de recuperación es inválido o ha expirado');

    // 6) Límite: solicitud y cambio comparten 5 intentos por 15 minutos e IP; el sexto se rechaza.
    const limited = await request(app).post('/api/v1/auth/forgot-password').send({ email: 'recupera@example.invalid' });
    expect(limited.status).toBe(429);
    await settle();
    expect(sent).toHaveLength(1);
  });
});
