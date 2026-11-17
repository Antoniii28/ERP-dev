import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { RoleModel } from '../models/Role.js';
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

const issueTokens = async (userId: string, passwordHash?: string) => {
  const user = await UserModel.findOneAndUpdate(
    { _id: userId, isActive: true, ...(passwordHash ? { passwordHash } : {}) },
    { $inc: { sessionVersion: 1 }, $unset: { refreshTokenHash: 1 } },
    { returnDocument: 'after' },
  ).select('+sessionVersion');
  if (!user) throw new AuthenticationError();
  const version = user.sessionVersion;
  const refreshToken = createToken(userId, 'refresh', version);
  const saved = await UserModel.updateOne(
    { _id: userId, sessionVersion: version, isActive: true },
    { refreshTokenHash: hashToken(refreshToken) },
  );
  if (!saved.matchedCount) throw new AuthenticationError();
  return { accessToken: createToken(userId, 'access', version), refreshToken };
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

export const login = async (email: string, password: string) => {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user?.isActive || !verifyPassword(password, user.passwordHash))
    throw new AuthenticationError('Correo o contraseña incorrectos');
  return {
    user: await publicUser(String(user._id)),
    ...(await issueTokens(String(user._id), user.passwordHash)),
  };
};
export const refresh = async (refreshToken: string) => {
  const payload = verifyToken(refreshToken, 'refresh');
  const data = await publicUser(payload.sub);
  const nextToken = createToken(payload.sub, 'refresh', payload.ver);
  const updated = await UserModel.findOneAndUpdate(
    {
      _id: payload.sub,
      isActive: true,
      sessionVersion: payload.ver,
      refreshTokenHash: hashToken(refreshToken),
    },
    { refreshTokenHash: hashToken(nextToken) },
    { returnDocument: 'after' },
  );
  if (!updated) throw new AuthenticationError('Sesión inválida');
  return {
    user: data,
    accessToken: createToken(payload.sub, 'access', payload.ver),
    refreshToken: nextToken,
  };
};
export const logout = async (userId: string) => {
  await UserModel.updateOne(
    { _id: userId },
    { $inc: { sessionVersion: 1 }, $unset: { refreshTokenHash: 1 } },
  );
};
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
  return {
    userId: String(user._id),
    companyId: user.companyId ? String(user.companyId) : undefined,
  };
};
export const getCurrentUser = publicUser;
