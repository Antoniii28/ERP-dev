// Roles base de una empresa. Las empresas nacían sin roles: el formulario de usuarios no tenía qué
// asignar y el único «Administrador» era el rol GLOBAL de plataforma («*»), que con razón no se puede
// dar a usuarios de empresa. Estos roles son de la empresa (companyId) y nunca incluyen «*».
import type { ClientSession } from 'mongoose';
import { RoleModel } from '../models/Role.js';
import { writeAudit } from './auditService.js';
import { isPlatformAdmin, type Actor } from './authorizationService.js';

/** Todos los permisos de alcance empresa (sin crear empresas, que es de plataforma). */
export const COMPANY_PERMISSIONS = [
  'sales.read', 'sales.create', 'sales.return', 'sales.cancel',
  'products.read', 'products.create', 'products.update', 'products.delete',
  'inventory.read', 'inventory.update', 'inventory.transfer',
  'purchases.read', 'purchases.create', 'purchases.receive', 'purchases.cancel',
  'customers.read', 'customers.create', 'customers.update', 'customers.delete',
  'suppliers.read', 'suppliers.create', 'suppliers.update', 'suppliers.delete',
  'crm.read', 'crm.create', 'crm.update',
  'finance.read', 'finance.create',
  'reports.read',
  'users.read', 'users.create', 'users.update', 'users.delete',
  'roles.read', 'roles.create', 'roles.update',
  'companies.read', 'companies.update',
  'branches.read', 'branches.create', 'branches.update', 'branches.delete',
] as const;

export const COMPANY_ROLE_TEMPLATES: Array<{ name: string; description: string; permissions: readonly string[] }> = [
  { name: 'Administrador de empresa', description: 'Administra la empresa: usuarios, roles, catálogo, operaciones y reportes. No es administrador de plataforma.', permissions: COMPANY_PERMISSIONS },
  { name: 'Vendedor', description: 'Vende en el punto de venta y registra clientes.', permissions: ['products.read', 'inventory.read', 'sales.read', 'sales.create', 'customers.read', 'customers.create', 'reports.read'] },
  { name: 'Encargado de inventario', description: 'Mantiene catálogo y existencias; recibe compras.', permissions: ['products.read', 'products.create', 'products.update', 'inventory.read', 'inventory.update', 'inventory.transfer', 'purchases.read', 'purchases.receive', 'suppliers.read'] },
  { name: 'Consulta', description: 'Solo consulta información y reportes.', permissions: ['products.read', 'inventory.read', 'sales.read', 'purchases.read', 'customers.read', 'suppliers.read', 'finance.read', 'reports.read'] },
];

/**
 * Crea los roles base que falten en la empresa (idempotente: no toca roles existentes con el mismo nombre).
 * Respeta la delegación: quien no es de plataforma solo crea roles cuyos permisos ya tiene.
 */
export const ensureBaseRoles = async (companyId: string, actor: Actor, session?: ClientSession) => {
  const created: string[] = [];
  const existing: string[] = [];
  const skipped: string[] = [];
  for (const t of COMPANY_ROLE_TEMPLATES) {
    if (await RoleModel.exists({ companyId, name: t.name }).session(session ?? null)) {
      existing.push(t.name);
      continue;
    }
    if (!isPlatformAdmin(actor) && t.permissions.some((p) => !actor.permissions.includes(p))) {
      skipped.push(t.name);
      continue;
    }
    const [role] = await RoleModel.create([{ companyId, name: t.name, description: t.description, permissions: [...t.permissions] }], { session });
    await writeAudit({ actorId: actor.userId, companyId, action: 'role.create', entityType: 'Role', entityId: role!._id, metadata: { template: t.name } }, session);
    created.push(t.name);
  }
  return { created, existing, skipped };
};
