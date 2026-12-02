import type { NextFunction, Response } from 'express';
import { isValidObjectId, type ClientSession } from 'mongoose';
import type { AuthRequest } from '../middlewares/auth.js';
import { AuthorizationError, ValidationError } from '../middlewares/errorHandler.js';
import { RoleModel } from '../models/Role.js';
import { UserModel } from '../models/User.js';
import { CompanyModel } from '../models/Company.js';
import { hashPassword } from '../utils/security.js';
import { writeAudit } from '../services/auditService.js';
import { AdminGuardError, withAdminGuard } from '../services/adminGuard.js';
import { revokeAllSessions } from '../services/authService.js';
import {
  assertDelegable,
  ensureActiveCompany,
  isPlatformAdmin,
  validateRoleAssignment,
} from '../services/authorizationService.js';

const publicFields =
  '-passwordHash -refreshTokenHash -passwordResetTokenHash -passwordResetExpiresAt -sessionVersion';
export const listUsers = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const users = await UserModel.find(req.auth?.companyId ? { companyId: req.auth.companyId } : {})
      .populate('roleIds', 'name permissions')
      .select(publicFields)
      .lean();
    res.json({ success: true, data: users, message: 'Usuarios obtenidos' });
  } catch (e) {
    next(e);
  }
};
export const userLookups = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    const companies = await CompanyModel.find({
      isActive: true,
      ...(actor.companyId ? { _id: actor.companyId } : {}),
    })
      .select('name')
      .lean();
    const roles = await RoleModel.find({
      isActive: true,
      ...(actor.companyId ? { companyId: actor.companyId } : {}),
    })
      .select('name companyId permissions')
      .lean();
    res.json({
      success: true,
      data: {
        companies,
        roles: roles.filter(
          (role) =>
            isPlatformAdmin(actor) ||
            role.permissions.every((p) => p !== '*' && actor.permissions.includes(p)),
        ),
      },
      message: 'Catálogos de usuarios obtenidos',
    });
  } catch (e) {
    next(e);
  }
};
export const createUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    const {
      username,
      email,
      password,
      firstName = '',
      lastName = '',
      roleIds = [],
      platformAccount = false,
    } = req.body;
    if (platformAccount && !isPlatformAdmin(actor)) throw new AuthorizationError();
    if (actor.companyId && req.body.companyId && req.body.companyId !== actor.companyId)
      throw new AuthorizationError();
    const companyId = platformAccount ? null : (actor.companyId ?? req.body.companyId);
    if (!platformAccount && (!companyId || !isValidObjectId(companyId)))
      throw new ValidationError('Selecciona la empresa del usuario');
    await ensureActiveCompany(companyId ?? undefined);
    if (await UserModel.exists({ email: email.toLowerCase() }))
      throw new ValidationError('El correo ya está registrado');
    // Un usuario de empresa sin roles entra pero no puede hacer nada: se exige al menos uno.
    if (companyId && !roleIds.length) throw new ValidationError('Asigna al menos un rol de la empresa al usuario');
    await validateRoleAssignment(actor, roleIds, companyId);
    const user = await UserModel.create({
      username,
      email,
      passwordHash: hashPassword(password),
      firstName,
      lastName,
      roleIds,
      companyId,
    });
    await writeAudit({
      actorId: actor.userId,
      companyId,
      action: 'user.create',
      entityType: 'User',
      entityId: user._id,
    });
    const created = await UserModel.findById(user._id)
      .populate('roleIds', 'name permissions')
      .select(publicFields)
      .lean();
    res.status(201).json({ success: true, data: created, message: 'Usuario creado' });
  } catch (e) {
    next(e);
  }
};
export const updateUser = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    if (!isValidObjectId(req.params.id)) throw new ValidationError('Usuario no válido');
    const filter = {
      _id: req.params.id,
      ...(actor.companyId ? { companyId: actor.companyId } : {}),
    };
    const target = await UserModel.findOne(filter).lean();
    if (!target) throw new ValidationError('El usuario no existe');
    const currentRoles = await RoleModel.find({ _id: { $in: target.roleIds } }).lean();
    assertDelegable(
      actor,
      currentRoles.flatMap((role) => role.permissions),
    );
    const targetCompany = target.companyId ? String(target.companyId) : null;
    // Company reassignment is a separate administrative operation; never implicit in profile editing.
    if (req.body.companyId !== undefined && req.body.companyId !== targetCompany)
      throw new AuthorizationError('No se permite reasignar empresa desde la edición de perfil');
    const updates: Record<string, unknown> = {};
    for (const key of ['username', 'firstName', 'lastName', 'isActive'] as const)
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    if (req.body.email !== undefined) {
      const email = req.body.email.toLowerCase();
      if (await UserModel.exists({ email, _id: { $ne: target._id } }))
        throw new ValidationError('El correo ya está registrado');
      updates.email = email;
    }
    if (req.body.roleIds !== undefined) {
      if (targetCompany && !req.body.roleIds.length) throw new ValidationError('Asigna al menos un rol de la empresa al usuario');
      await validateRoleAssignment(actor, req.body.roleIds, targetCompany);
      updates.roleIds = req.body.roleIds;
    }
    if (req.body.password !== undefined) updates.passwordHash = hashPassword(req.body.password);
    const invalidate =
      req.body.password !== undefined ||
      req.body.isActive !== undefined ||
      req.body.roleIds !== undefined;
    if (req.body.isActive === false && String(target._id) === actor.userId) {
      await writeAudit({ actorId: actor.userId, companyId: targetCompany, action: 'security.admin_guard.blocked', entityType: 'User', entityId: target._id, metadata: { operation: 'user.deactivate.self', reason: 'SELF_LOCKOUT' } });
      throw new AdminGuardError('No puedes desactivar tu propia cuenta. Pide a otro administrador que lo haga.', 'SELF_LOCKOUT');
    }
    const apply = (session?: ClientSession) =>
      UserModel.findOneAndUpdate(
        filter,
        {
          $set: updates,
          ...(invalidate
            ? {
                $inc: { sessionVersion: 1 },
                $unset: { refreshTokenHash: 1, passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
              }
            : {}),
        },
        { returnDocument: 'after', runValidators: true, session },
      )
        .populate('roleIds', 'name permissions')
        .select(publicFields)
        .lean();
    // Desactivar o cambiar roles puede dejar a la empresa sin administradores: se valida en el servidor.
    const affectsAdmins = targetCompany && (req.body.isActive === false || req.body.roleIds !== undefined);
    const user = affectsAdmins
      ? await withAdminGuard(
          { actorId: actor.userId, actorCompanyId: actor.companyId, companyId: targetCompany, operation: req.body.isActive === false ? 'user.deactivate' : 'user.roles', entityType: 'User', entityId: String(target._id) },
          (session) => apply(session),
        )
      : await apply();
    await writeAudit({
      actorId: actor.userId,
      companyId: targetCompany,
      action: 'user.update',
      entityType: 'User',
      entityId: target._id,
      metadata: { fields: Object.keys(updates) },
    });
    // Contraseña, desactivación o roles: además del cambio de versión, se cierran sus sesiones abiertas.
    if (invalidate) await revokeAllSessions(target._id);
    res.json({ success: true, data: user, message: 'Usuario actualizado' });
  } catch (e) {
    next(e);
  }
};

export const assignUserCompany = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    if (!isPlatformAdmin(actor) || String(req.params.id) === actor.userId)
      throw new AuthorizationError('Se requiere otro administrador de plataforma');
    if (!isValidObjectId(req.params.id) || !isValidObjectId(req.body.companyId))
      throw new ValidationError('Usuario o empresa no válidos');
    await ensureActiveCompany(req.body.companyId);
    await validateRoleAssignment(actor, req.body.roleIds, req.body.companyId);
    const user = await UserModel.findOneAndUpdate(
      { _id: req.params.id, companyId: null },
      {
        $set: { companyId: req.body.companyId, roleIds: req.body.roleIds },
        $inc: { sessionVersion: 1 },
        $unset: { refreshTokenHash: 1, passwordResetTokenHash: 1, passwordResetExpiresAt: 1 },
      },
      { returnDocument: 'after', runValidators: true },
    )
      .select(publicFields)
      .lean();
    if (!user) throw new ValidationError('El usuario no existe o ya tiene una empresa asignada');
    await writeAudit({
      actorId: actor.userId,
      companyId: req.body.companyId,
      action: 'user.company.assign',
      entityType: 'User',
      entityId: user._id,
    });
    await revokeAllSessions(user._id);
    res.json({ success: true, data: user, message: 'Empresa asignada y sesiones revocadas' });
  } catch (e) {
    next(e);
  }
};

/** Cierra todas las sesiones de un usuario (p. ej. teléfono extraviado). Mismas reglas de alcance y delegación. */
export const revokeUserSessions = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    if (!isValidObjectId(req.params.id)) throw new ValidationError('Usuario no válido');
    const target = await UserModel.findOne({ _id: req.params.id, ...(actor.companyId ? { companyId: actor.companyId } : {}) }).lean();
    if (!target || (!target.companyId && !isPlatformAdmin(actor))) throw new ValidationError('El usuario no existe');
    const roles = await RoleModel.find({ _id: { $in: target.roleIds } }).lean();
    assertDelegable(actor, roles.flatMap((role) => role.permissions));
    await UserModel.updateOne({ _id: target._id }, { $inc: { sessionVersion: 1 }, $unset: { refreshTokenHash: 1 } });
    await revokeAllSessions(target._id);
    await writeAudit({ actorId: actor.userId, companyId: target.companyId ? String(target.companyId) : null, action: 'user.sessions.revoke', entityType: 'User', entityId: target._id });
    res.json({ success: true, data: null, message: 'Se cerraron todas las sesiones del usuario' });
  } catch (e) {
    next(e);
  }
};
