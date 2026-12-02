import { isValidObjectId } from 'mongoose';
import {
  AuthenticationError,
  AuthorizationError,
  ValidationError,
} from '../middlewares/errorHandler.js';
import { CompanyModel } from '../models/Company.js';
import { RoleModel } from '../models/Role.js';

export type Actor = { userId: string; permissions: string[]; companyId?: string; sessionId?: string };
export type ActiveRole = {
  name?: string;
  permissions: string[];
  isActive: boolean;
  companyId?: unknown;
};

export const isPlatformAdmin = (actor?: Actor) =>
  Boolean(actor && !actor.companyId && actor.permissions.includes('*'));
export const effectiveRoles = (roles: ActiveRole[], companyId?: string) =>
  roles.filter(
    (role) =>
      role &&
      role.isActive &&
      (companyId
        ? String(role.companyId) === companyId && !role.permissions.includes('*')
        : !role.companyId),
  );
export const ensureActiveCompany = async (companyId?: string, authentication = false) => {
  if (
    companyId &&
    (!isValidObjectId(companyId) ||
      !(await CompanyModel.exists({ _id: companyId, isActive: true })))
  ) {
    throw new (authentication ? AuthenticationError : ValidationError)(
      'La empresa está inactiva o no existe',
    );
  }
};
export const assertDelegable = (actor: Actor, permissions: string[]) => {
  if (
    !isPlatformAdmin(actor) &&
    permissions.some((permission) => permission === '*' || !actor.permissions.includes(permission))
  ) {
    throw new AuthorizationError(
      'No puedes otorgar ni administrar permisos superiores a los tuyos',
    );
  }
};
export const validateRoleAssignment = async (
  actor: Actor,
  ids: string[],
  companyId: string | null,
) => {
  if (ids.some((id) => !isValidObjectId(id)) || new Set(ids).size !== ids.length)
    throw new ValidationError('Roles no válidos');
  const roles = await RoleModel.find({ _id: { $in: ids }, companyId, isActive: true }).lean();
  if (roles.length !== ids.length)
    throw new AuthorizationError(
      'Los roles deben pertenecer a la empresa del usuario y estar activos',
    );
  const permissions = roles.flatMap((role) => role.permissions);
  if (companyId && permissions.includes('*'))
    throw new AuthorizationError('El permiso global está reservado a la plataforma');
  assertDelegable(actor, permissions);
  if (!companyId && !permissions.includes('*'))
    throw new ValidationError('Una cuenta de plataforma requiere un rol administrador global');
};
