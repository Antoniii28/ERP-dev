import type { NextFunction, Response } from 'express';
import { isValidObjectId, type ClientSession } from 'mongoose';
import type { AuthRequest } from '../middlewares/auth.js';
import { AuthorizationError, ValidationError } from '../middlewares/errorHandler.js';
import { RoleModel } from '../models/Role.js';
import { writeAudit } from '../services/auditService.js';
import { withAdminGuard } from '../services/adminGuard.js';
import { ensureBaseRoles } from '../services/roleTemplates.js';
import {
  assertDelegable,
  ensureActiveCompany,
  isPlatformAdmin,
} from '../services/authorizationService.js';

export const listRoles = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const roles = await RoleModel.find(
      req.auth?.companyId ? { companyId: req.auth.companyId } : {},
    ).lean();
    res.json({ success: true, data: roles, message: 'Roles obtenidos' });
  } catch (e) {
    next(e);
  }
};
export const createRole = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    const { name, description = '' } = req.body;
    const permissions: string[] = req.body.permissions ?? [];
    if (actor.companyId && req.body.companyId && actor.companyId !== req.body.companyId)
      throw new AuthorizationError();
    const companyId = actor.companyId ?? req.body.companyId ?? null;
    if (companyId && !isValidObjectId(companyId)) throw new ValidationError('Empresa no válida');
    await ensureActiveCompany(companyId ?? undefined);
    assertDelegable(actor, permissions);
    if (companyId && permissions.includes('*'))
      throw new AuthorizationError('El permiso global está reservado a la plataforma');
    if (!companyId && !isPlatformAdmin(actor)) throw new AuthorizationError();
    if (await RoleModel.exists({ name, companyId })) throw new ValidationError('El rol ya existe');
    const role = await RoleModel.create({
      name,
      description,
      permissions: [...new Set(permissions)],
      companyId,
    });
    await writeAudit({
      actorId: actor.userId,
      companyId,
      action: 'role.create',
      entityType: 'Role',
      entityId: role._id,
    });
    res.status(201).json({ success: true, data: role, message: 'Rol creado' });
  } catch (e) {
    next(e);
  }
};
export const updateRole = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    if (!isValidObjectId(req.params.id)) throw new ValidationError('Rol no válido');
    const filter = {
      _id: req.params.id,
      ...(actor.companyId ? { companyId: actor.companyId } : {}),
    };
    const target = await RoleModel.findOne(filter).lean();
    if (!target) throw new AuthorizationError('Rol no accesible');
    assertDelegable(actor, target.permissions);
    const permissions = req.body.permissions ?? target.permissions;
    assertDelegable(actor, permissions);
    if (target.companyId && permissions.includes('*'))
      throw new AuthorizationError('El permiso global está reservado a la plataforma');
    if (
      req.body.companyId !== undefined &&
      req.body.companyId !== (target.companyId ? String(target.companyId) : null)
    )
      throw new AuthorizationError('La empresa del rol no se puede reasignar');
    const updates: Record<string, unknown> = {};
    for (const key of ['name', 'description', 'permissions', 'isActive'] as const)
      if (req.body[key] !== undefined) updates[key] = req.body[key];
    const apply = (session?: ClientSession) =>
      RoleModel.findOneAndUpdate(filter, { $set: updates }, { returnDocument: 'after', runValidators: true, session }).lean();
    // Desactivar el rol o quitarle permisos puede dejar a la empresa (o a quien actúa) sin capacidad administrativa.
    const role =
      target.companyId && (req.body.isActive === false || req.body.permissions !== undefined)
        ? await withAdminGuard(
            { actorId: actor.userId, actorCompanyId: actor.companyId, companyId: String(target.companyId), operation: req.body.isActive === false ? 'role.deactivate' : 'role.permissions', entityType: 'Role', entityId: String(target._id) },
            (session) => apply(session),
          )
        : await apply();
    await writeAudit({
      actorId: actor.userId,
      companyId: target.companyId ? String(target.companyId) : null,
      action: 'role.update',
      entityType: 'Role',
      entityId: target._id,
      metadata: { fields: Object.keys(updates) },
    });
    res.json({ success: true, data: role, message: 'Rol actualizado' });
  } catch (e) {
    next(e);
  }
};

/** Crea en la empresa los roles base que falten (Administrador de empresa, Vendedor, Encargado de inventario, Consulta). */
export const createBaseRoles = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const actor = req.auth!;
    if (actor.companyId && req.body.companyId && req.body.companyId !== actor.companyId)
      throw new AuthorizationError('No tienes acceso a esta empresa');
    const companyId = actor.companyId ?? req.body.companyId;
    if (!companyId || !isValidObjectId(companyId)) throw new ValidationError('Selecciona la empresa');
    if (!actor.companyId && !isPlatformAdmin(actor)) throw new AuthorizationError();
    await ensureActiveCompany(companyId);
    const result = await ensureBaseRoles(String(companyId), actor);
    res.status(result.created.length ? 201 : 200).json({
      success: true,
      data: result,
      message: result.created.length ? `Roles creados: ${result.created.join(', ')}` : 'La empresa ya tenía los roles base',
    });
  } catch (e) {
    next(e);
  }
};
