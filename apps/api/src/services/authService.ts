import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { RoleModel } from '../models/Role.js';
import { SessionModel } from '../models/Session.js';
import { UserModel } from '../models/User.js';
import {
  AuthenticationError,
  AuthorizationError,
  ValidationError,
} from '../middlewares/errorHandler.js';
import {
  createToken,
  hashPassword,
  hashToken,
  verifyPassword,
  verifyToken,
} from '../utils/security.js';
import { effectiveRoles, ensureActiveCompany, type ActiveRole } from './authorizationService.js';

const publicUser = async (userId: string) => {
  const user = await UserModel.findById(userId)
    .populate('roleIds', 'name permissions isActive companyId')
    .lean();
  if (!user?.isActive) throw new AuthenticationError();
  const companyId = user.companyId ? String(user.companyId) : undefined;
  await ensureActiveCompany(companyId, true);
  const roles = effectiveRoles(user.roleIds as unknown as ActiveRole[], companyId);
  if (!companyId && !roles.some((role) => role.permissions.includes('*')))
    throw new AuthorizationError('La cuenta necesita una empresa asignada');
  return {
    id: String(user._id),
    username: user.username,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    companyId,
    roles: roles.map((role) => ({ name: role.name ?? '', permissions: role.permissions })),
    isActive: user.isActive,
  };
};

const REFRESH_TTL_MS = 604800 * 1000;
export type SessionContext = { client?: 'web' | 'mobile'; label?: string };

/** Revoca todas las sesiones del usuario (cambio de contraseña, desactivación, cambio de roles). */
export const revokeAllSessions = async (userId: string | mongoose.Types.ObjectId, session?: mongoose.ClientSession) => {
  await SessionModel.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() }, { session });
};

/**
 * Crea una sesión NUEVA para este dispositivo sin tocar las demás (varias sesiones simultáneas).
 * `passwordHash` evita emitir tokens si la contraseña cambió entre la verificación y este punto.
 */
const issueTokens = async (userId: string, passwordHash?: string, ctx: SessionContext = {}) => {
  const user = await UserModel.findOne({ _id: userId, isActive: true, ...(passwordHash ? { passwordHash } : {}) }).select('+sessionVersion');
  if (!user) throw new AuthenticationError();
  const version = user.sessionVersion ?? 0;
  const sid = new mongoose.Types.ObjectId();
  const refreshToken = createToken(userId, 'refresh', version, String(sid));
  await SessionModel.create({
    _id: sid,
    userId,
    tokenHash: hashToken(refreshToken),
    client: ctx.client ?? 'web',
    label: (ctx.label ?? '').slice(0, 160),
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  return { accessToken: createToken(userId, 'access', version, String(sid)), refreshToken };
};

export const bootstrapAdmin = async (input: {
  username: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
}) => {
  const userId = await mongoose.connection.transaction(async (session) => {
    if (await UserModel.exists({}).session(session))
      throw new ValidationError('La inicialización ya fue realizada');
    const [role] = await RoleModel.create(
      [
        {
          name: 'Administrador',
          description: 'Administrador inicial de JAFORA ERP',
          permissions: ['*'],
        },
      ],
      { session },
    );
    const [user] = await UserModel.create(
      [
        {
          username: input.username,
          email: input.email,
          passwordHash: hashPassword(input.password),
          firstName: input.firstName ?? '',
          lastName: input.lastName ?? '',
          roleIds: [role!._id],
        },
      ],
      { session },
    );
    return String(user!._id);
  });
  return { user: await publicUser(userId), ...(await issueTokens(userId)) };
};

export const login = async (email: string, password: string, ctx: SessionContext = {}) => {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user?.isActive || !verifyPassword(password, user.passwordHash))
    throw new AuthenticationError('Correo o contraseña incorrectos');
  return {
    user: await publicUser(String(user._id)),
    ...(await issueTokens(String(user._id), user.passwordHash, ctx)),
  };
};
export const refresh = async (refreshToken: string, ctx: SessionContext = {}) => {
  const payload = verifyToken(refreshToken, 'refresh');
  const data = await publicUser(payload.sub);
  const user = await UserModel.findById(payload.sub).select('+sessionVersion +refreshTokenHash').lean();
  if (!user?.isActive || (user.sessionVersion ?? 0) !== payload.ver) throw new AuthenticationError('Sesión inválida');
  if (!payload.sid) {
    // Token anterior a las sesiones múltiples: se valida contra el hash único del usuario y se migra a una sesión.
    if (!user.refreshTokenHash || user.refreshTokenHash !== hashToken(refreshToken)) throw new AuthenticationError('Sesión inválida');
    const migrated = await UserModel.updateOne({ _id: payload.sub, refreshTokenHash: hashToken(refreshToken) }, { $unset: { refreshTokenHash: 1 } });
    if (!migrated.modifiedCount) throw new AuthenticationError('Sesión inválida');
    return { user: data, ...(await issueTokens(payload.sub, undefined, ctx)) };
  }
  const nextToken = createToken(payload.sub, 'refresh', payload.ver, payload.sid);
  // Rotación atómica: solo el refresh token vigente de ESTA sesión la renueva.
  const rotated = await SessionModel.findOneAndUpdate(
    { _id: payload.sid, userId: payload.sub, revokedAt: null, tokenHash: hashToken(refreshToken) },
    { tokenHash: hashToken(nextToken), prevTokenHash: hashToken(refreshToken), rotatedAt: new Date(), lastUsedAt: new Date(), expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
  );
  if (!rotated) {
    // Dos pestañas renovando a la vez: el token recién rotado llega segundos después. No es un robo.
    const race = await SessionModel.exists({ _id: payload.sid, userId: payload.sub, revokedAt: null, prevTokenHash: hashToken(refreshToken), rotatedAt: { $gt: new Date(Date.now() - 30000) } });
    if (!race)
      // Un refresh token ya rotado que se vuelve a usar fuera de ese margen indica posible robo: se revoca la sesión.
      await SessionModel.updateOne({ _id: payload.sid, userId: payload.sub, revokedAt: null }, { revokedAt: new Date() });
    throw new AuthenticationError('Sesión inválida');
  }
  return {
    user: data,
    accessToken: createToken(payload.sub, 'access', payload.ver, payload.sid),
    refreshToken: nextToken,
  };
};
/** Cierra solo la sesión de este dispositivo. Sin sesión (token anterior), se limpia el refresh único. */
export const logout = async (userId: string, sessionId?: string) => {
  if (sessionId) await SessionModel.updateOne({ _id: sessionId, userId }, { revokedAt: new Date() });
  else await UserModel.updateOne({ _id: userId }, { $unset: { refreshTokenHash: 1 } });
};
export const listSessions = async (userId: string, currentId?: string) =>
  (await SessionModel.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastUsedAt: -1 }).lean()).map((s) => ({
    id: String(s._id),
    client: s.client,
    label: s.label,
    createdAt: s.createdAt,
    lastUsedAt: s.lastUsedAt,
    current: String(s._id) === currentId,
  }));
export const revokeSession = async (userId: string, sessionId: string) => {
  if (!mongoose.isValidObjectId(sessionId)) throw new ValidationError('Sesión no válida');
  const r = await SessionModel.updateOne({ _id: sessionId, userId, revokedAt: null }, { revokedAt: new Date() });
  return r.modifiedCount > 0;
};
export const revokeOtherSessions = async (userId: string, currentId?: string) =>
  (await SessionModel.updateMany({ userId, revokedAt: null, ...(currentId ? { _id: { $ne: currentId } } : {}) }, { revokedAt: new Date() })).modifiedCount;
export const createPasswordReset = async (email: string) => {
  const user = await UserModel.findOne({ email: email.toLowerCase(), isActive: true });
  if (!user) return null;
  try {
    await ensureActiveCompany(user.companyId ? String(user.companyId) : undefined);
  } catch {
    return null;
  }
  const token = randomBytes(32).toString('base64url');
  await UserModel.updateOne(
    { _id: user._id, isActive: true },
    {
      passwordResetTokenHash: hashToken(token),
      passwordResetExpiresAt: new Date(Date.now() + 1800000),
    },
  );
  return {
    token,
    userId: String(user._id),
    companyId: user.companyId ? String(user.companyId) : undefined,
    email: user.email,
    name: user.firstName || user.username,
  };
};
export const resetPassword = async (token: string, password: string) => {
  const filter = {
    passwordResetTokenHash: hashToken(token),
    passwordResetExpiresAt: { $gt: new Date() },
    isActive: true,
  };
  const candidate = await UserModel.findOne(filter);
  if (!candidate) throw new ValidationError('El enlace de recuperación es inválido o ha expirado');
  await ensureActiveCompany(candidate.companyId ? String(candidate.companyId) : undefined);
  const user = await UserModel.findOneAndUpdate(
    { ...filter, _id: candidate._id },
    {
      $set: { passwordHash: hashPassword(password) },
      $inc: { sessionVersion: 1 },
      $unset: { refreshTokenHash: 1, passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
    },
    { returnDocument: 'after' },
  );
  if (!user) throw new ValidationError('El enlace de recuperación es inválido o ha expirado');
  await revokeAllSessions(user._id);
  return {
    userId: String(user._id),
    companyId: user.companyId ? String(user.companyId) : undefined,
  };
};
export const getCurrentUser = publicUser;
