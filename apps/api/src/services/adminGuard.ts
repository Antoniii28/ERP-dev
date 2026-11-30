// Protección de la capacidad administrativa de cada empresa.
// «Administrador» = usuario activo de la empresa cuyos roles activos de esa empresa suman los permisos
// necesarios para recuperar el acceso de otros: administrar usuarios y roles. (Los roles con «*» no
// cuentan dentro de una empresa: ese permiso está reservado a la plataforma, igual que en effectiveRoles.)
import mongoose, { type ClientSession } from 'mongoose';
import { AppError } from '../middlewares/errorHandler.js';
import { CompanyModel } from '../models/Company.js';
import { RoleModel } from '../models/Role.js';
import { UserModel } from '../models/User.js';
import { writeAudit } from './auditService.js';

export const ADMIN_PERMISSIONS = ['users.update', 'roles.update'] as const;
export const canAdminister = (permissions: string[]) => ADMIN_PERMISSIONS.every((p) => permissions.includes(p));

/** Error 409 con un código estable para que la interfaz explique el motivo. */
export class AdminGuardError extends AppError {
  constructor(
    message: string,
    public code: 'LAST_ADMIN' | 'SELF_LOCKOUT',
  ) {
    super(message, 409);
    this.name = 'AdminGuardError';
  }
}

/** Administradores activos de la empresa, calculados con el estado visible en la sesión. */
export const companyAdmins = async (companyId: string, session?: ClientSession) => {
  // Secuencial: una sesión de transacción no admite operaciones en paralelo.
  const roles = await RoleModel.find({ companyId, isActive: true }).session(session ?? null).lean();
  const users = await UserModel.find({ companyId, isActive: true }).select('roleIds').session(session ?? null).lean();
  const perms = new Map(roles.filter((r) => !r.permissions.includes('*')).map((r) => [String(r._id), r.permissions]));
  return users
    .filter((u) => canAdminister((u.roleIds ?? []).flatMap((id) => perms.get(String(id)) ?? [])))
    .map((u) => String(u._id));
};

type Guarded = { actorId: string; actorCompanyId?: string; companyId: string; operation: string; entityType: 'User' | 'Role'; entityId: string };

/**
 * Ejecuta el cambio en una transacción y lo revierte si:
 *  - la empresa tenía al menos un administrador y se quedaría sin ninguno (LAST_ADMIN), o
 *  - quien actúa es administrador de esa empresa y dejaría de serlo (SELF_LOCKOUT).
 * Además incrementa un contador de la empresa: dos cambios simultáneos sobre la misma empresa chocan
 * (conflicto de escritura) y el segundo se reintenta viendo el estado ya confirmado del primero.
 * Los intentos rechazados quedan en la bitácora.
 */
export const withAdminGuard = async <T>(ctx: Guarded, change: (session: ClientSession) => Promise<T>): Promise<T> => {
  try {
    return await mongoose.connection.transaction(async (session) => {
      const before = await companyAdmins(ctx.companyId, session);
      await CompanyModel.updateOne({ _id: ctx.companyId }, { $inc: { adminGuard: 1 } }, { session });
      const result = await change(session);
      const after = await companyAdmins(ctx.companyId, session);
      if (before.length > 0 && after.length === 0)
        throw new AdminGuardError(
          'No se permite: la empresa se quedaría sin administradores activos. Asigna primero el rol de administrador a otra persona.',
          'LAST_ADMIN',
        );
      const actorInCompany = ctx.actorCompanyId === ctx.companyId;
      if (actorInCompany && before.includes(ctx.actorId) && !after.includes(ctx.actorId))
        throw new AdminGuardError(
          'No se permite: perderías tu propia capacidad de administrar usuarios y roles. Pide a otro administrador que haga este cambio.',
          'SELF_LOCKOUT',
        );
      return result;
    });
  } catch (e) {
    if (e instanceof AdminGuardError)
      await writeAudit({
        actorId: ctx.actorId,
        companyId: ctx.companyId,
        action: 'security.admin_guard.blocked',
        entityType: ctx.entityType,
        entityId: ctx.entityId,
        metadata: { operation: ctx.operation, reason: e.code },
      });
    throw e;
  }
};
