// Eliminación SEGURA de usuarios (permiso sensible users.delete).
// Solo se elimina una cuenta sin actividad operativa registrada a su nombre; si la tiene, se desactiva
// (PATCH isActive=false) para conservar quién hizo cada venta, compra o movimiento.
// La bitácora se conserva siempre: la eliminación queda registrada con usuario y correo como instantánea.
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession, type Types } from 'mongoose';
import type { AuthRequest } from '../middlewares/auth.js';
import { AppError, AuthorizationError, NotFoundError, ValidationError } from '../middlewares/errorHandler.js';
import { CrmInteractionModel } from '../models/CrmInteraction.js';
import { InventoryMovementModel } from '../models/InventoryMovement.js';
import { ProductImageModel } from '../models/ProductImage.js';
import { PurchaseModel } from '../models/Purchase.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { RoleModel } from '../models/Role.js';
import { SaleModel } from '../models/Sale.js';
import { StockTransferModel } from '../models/StockTransfer.js';
import { SessionModel } from '../models/Session.js';
import { UserModel } from '../models/User.js';
import { AdminGuardError, withAdminGuard } from '../services/adminGuard.js';
import { writeAudit } from '../services/auditService.js';
import { assertDelegable, isPlatformAdmin } from '../services/authorizationService.js';

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Actividad operativa registrada a nombre del usuario (secuencial: válido dentro de una transacción). */
export const userUsage = async (id: Types.ObjectId, session?: ClientSession) => {
  const s = session ?? null;
  const counts: Array<[number, string, string]> = [
    [await SaleModel.countDocuments({ actorId: id }).session(s), 'venta', 'ventas'],
    [await PurchaseModel.countDocuments({ actorId: id }).session(s), 'compra', 'compras'],
    [await PurchaseOrderModel.countDocuments({ $or: [{ actorId: id }, { cancelledBy: id }] }).session(s), 'orden de compra', 'órdenes de compra'],
    [await InventoryMovementModel.countDocuments({ actorId: id }).session(s), 'movimiento de inventario', 'movimientos de inventario'],
    [await StockTransferModel.countDocuments({ actorId: id }).session(s), 'transferencia', 'transferencias'],
    [await CrmInteractionModel.countDocuments({ createdBy: id }).session(s), 'seguimiento', 'seguimientos'],
    [await ProductImageModel.countDocuments({ createdBy: id }).session(s), 'fotografía', 'fotografías'],
  ];
  const motivos = counts.filter(([n]) => n > 0).map(([n, one, many]) => plural(n, one, many));
  return { eliminable: motivos.length === 0, motivos };
};

const findTarget = async (req: AuthRequest, session?: ClientSession) => {
  const actor = req.auth!;
  const raw = String(req.params.id);
  if (!isValidObjectId(raw)) throw new ValidationError('Usuario no válido');
  // Un administrador de empresa solo ve usuarios de su empresa (otra empresa: 404, sin revelar nada).
  const target = await UserModel.findOne({ _id: raw, ...(actor.companyId ? { companyId: actor.companyId } : {}) }).session(session ?? null);
  if (!target) throw new NotFoundError('Usuario');
  if (!target.companyId && !isPlatformAdmin(actor)) throw new NotFoundError('Usuario');
  return target;
};

export const usage = wrap(async (req, res) => {
  const target = await findTarget(req);
  res.json({ success: true, data: await userUsage(target._id), message: 'Uso del usuario' });
});

export const remove = wrap(async (req, res) => {
  const actor = req.auth!;
  const target = await findTarget(req);
  if (String(target._id) === actor.userId) throw new AdminGuardError('No puedes eliminar tu propia cuenta.', 'SELF_LOCKOUT');
  // Solo se administra a quien no tiene permisos superiores a los propios (regla existente de delegación).
  const roles = await RoleModel.find({ _id: { $in: target.roleIds } }).lean();
  assertDelegable(actor, roles.flatMap((r) => r.permissions));
  const snapshot = { username: target.username, email: target.email, companyId: target.companyId ? String(target.companyId) : null };
  const change = async (session: ClientSession) => {
    const use = await userUsage(target._id, session);
    if (!use.eliminable)
      throw new AppError(`No se puede eliminar: tiene ${use.motivos.join(', ')} registradas a su nombre. Desactívalo para conservar el historial.`, 409);
    await UserModel.deleteOne({ _id: target._id }, { session });
    await SessionModel.deleteMany({ userId: target._id }, { session });
    await writeAudit({ actorId: actor.userId, companyId: snapshot.companyId, action: 'user.delete', entityType: 'User', entityId: target._id, metadata: { username: snapshot.username, email: snapshot.email } }, session);
  };
  if (snapshot.companyId) {
    // Usuario de empresa: la protección del último administrador (y su bitácora) aplica también al eliminar.
    await withAdminGuard({ actorId: actor.userId, actorCompanyId: actor.companyId, companyId: snapshot.companyId, operation: 'user.delete', entityType: 'User', entityId: String(target._id) }, change);
  } else {
    // Cuenta de plataforma: nunca se elimina al último administrador de plataforma activo.
    if (!isPlatformAdmin(actor)) throw new AuthorizationError();
    await mongoose.connection.transaction(async (session) => {
      const globalAdminRoles = (await RoleModel.find({ companyId: null, isActive: true, permissions: '*' }).session(session).lean()).map((r) => r._id);
      const others = await UserModel.countDocuments({ _id: { $ne: target._id }, companyId: null, isActive: true, roleIds: { $in: globalAdminRoles } }).session(session);
      const targetIsAdmin = target.isActive && target.roleIds.some((id) => globalAdminRoles.some((g) => String(g) === String(id)));
      if (targetIsAdmin && others === 0) throw new AdminGuardError('No se permite: es el último administrador de plataforma activo.', 'LAST_ADMIN');
      await change(session);
    });
  }
  res.json({ success: true, data: { _id: String(target._id), username: snapshot.username }, message: `Usuario «${snapshot.username}» eliminado` });
});
