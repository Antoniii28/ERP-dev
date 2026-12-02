import type { NextFunction, Request, Response } from 'express';
import { AuthorizationError, AuthenticationError, ValidationError } from './errorHandler.js';
import { SessionModel } from '../models/Session.js';
import { UserModel } from '../models/User.js';
import { verifyToken } from '../utils/security.js';
import {
  effectiveRoles,
  ensureActiveCompany,
  isPlatformAdmin,
  type ActiveRole,
  type Actor,
} from '../services/authorizationService.js';
import { isValidObjectId } from 'mongoose';

export interface AuthRequest extends Request {
  auth?: Actor;
}

export const authenticate = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  try {
    const [scheme, token, extra] = req.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token || extra) throw new AuthenticationError();
    const payload = verifyToken(token, 'access');
    if (!isValidObjectId(payload.sub)) throw new AuthenticationError();
    const user = await UserModel.findById(payload.sub)
      .select('+sessionVersion')
      .populate('roleIds', 'permissions isActive companyId')
      .lean();
    if (!user || !user.isActive || payload.ver !== (user.sessionVersion ?? 0))
      throw new AuthenticationError();
    // Sesión del dispositivo: si se cerró o revocó, su token de acceso deja de valer de inmediato.
    if (payload.sid && !(await SessionModel.exists({ _id: payload.sid, userId: payload.sub, revokedAt: null })))
      throw new AuthenticationError('Sesión cerrada');
    const companyId = user.companyId ? String(user.companyId) : undefined;
    await ensureActiveCompany(companyId, true);
    const roles = effectiveRoles(user.roleIds as unknown as ActiveRole[], companyId);
    req.auth = {
      userId: payload.sub,
      permissions: [...new Set(roles.flatMap((role) => role.permissions))],
      companyId,
      ...(payload.sid ? { sessionId: payload.sid } : {}),
    };
    if (!companyId && !isPlatformAdmin(req.auth))
      throw new AuthorizationError('La cuenta necesita una empresa asignada');
    next();
  } catch (error) {
    next(error);
  }
};

export const requirePermission =
  (permission: string) =>
  (req: AuthRequest, _res: Response, next: NextFunction): void => {
    const permissions = req.auth?.permissions ?? [];
    if (!permissions.includes('*') && !permissions.includes(permission))
      return next(new AuthorizationError());
    next();
  };

export const requireAnyPermission =
  (permissions: string[]) =>
  (req: AuthRequest, _res: Response, next: NextFunction): void => {
    if (
      !req.auth?.permissions.some(
        (permission) => permission === '*' || permissions.includes(permission),
      )
    )
      return next(new AuthorizationError());
    next();
  };

export const scopedCompanyId = (req: AuthRequest, requested?: unknown): string | undefined => {
  const assigned = req.auth?.companyId;
  if (!assigned && !isPlatformAdmin(req.auth))
    throw new AuthorizationError('Se requiere contexto de empresa');
  if (requested !== undefined && typeof requested !== 'string')
    throw new ValidationError('Empresa no válida');
  const requestedId = requested ? String(requested) : undefined;
  if (assigned && requestedId && assigned !== requestedId)
    throw new AuthorizationError('No tienes acceso a esta empresa');
  return assigned ?? requestedId;
};
