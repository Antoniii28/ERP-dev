// Eliminación SEGURA de sucursales y empresas. Solo si no tienen nada relacionado; si lo tienen, 409 y se
// recomienda desactivar (PATCH isActive=false, ya existente). Nunca se borra en cascada información de negocio.
// Excepción documentada: los roles de una empresa SIN usuarios (configuración, sin historial) se eliminan con ella.
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { AppError, AuthorizationError, NotFoundError, ValidationError } from '../middlewares/errorHandler.js';
import { BranchModel } from '../models/Branch.js';
import { CompanyModel } from '../models/Company.js';
import { CrmInteractionModel } from '../models/CrmInteraction.js';
import { CustomerModel } from '../models/Customer.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { InventoryModel } from '../models/Inventory.js';
import { InventoryMovementModel } from '../models/InventoryMovement.js';
import { ProductModel } from '../models/Product.js';
import { PurchaseModel } from '../models/Purchase.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { RoleModel } from '../models/Role.js';
import { SaleModel } from '../models/Sale.js';
import { StockTransferModel } from '../models/StockTransfer.js';
import { SupplierModel } from '../models/Supplier.js';
import { UserModel } from '../models/User.js';
import { VariantStockModel } from '../models/VariantStock.js';
import { writeAudit } from '../services/auditService.js';
import { isPlatformAdmin } from '../services/authorizationService.js';

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
type Check = [(s: ClientSession | null) => PromiseLike<number>, string, string];
const count = async (checks: Check[], session?: ClientSession) => {
  const motivos: string[] = [];
  // Secuencial: una sesión de transacción no admite operaciones en paralelo.
  for (const [run, one, many] of checks) {
    const n = await run(session ?? null);
    if (n > 0) motivos.push(`${n} ${n === 1 ? one : many}`);
  }
  return { eliminable: motivos.length === 0, motivos };
};

export const branchUsage = (branchId: mongoose.Types.ObjectId, session?: ClientSession) =>
  count(
    [
      [(s) => SaleModel.countDocuments({ branchId }).session(s), 'venta', 'ventas'],
      [(s) => PurchaseModel.countDocuments({ branchId }).session(s), 'compra', 'compras'],
      [(s) => PurchaseOrderModel.countDocuments({ branchId }).session(s), 'orden de compra', 'órdenes de compra'],
      [(s) => InventoryMovementModel.countDocuments({ branchId }).session(s), 'movimiento de inventario', 'movimientos de inventario'],
      [(s) => StockTransferModel.countDocuments({ $or: [{ fromBranchId: branchId }, { toBranchId: branchId }] }).session(s), 'transferencia', 'transferencias'],
      [(s) => FinanceEntryModel.countDocuments({ branchId }).session(s), 'movimiento financiero', 'movimientos financieros'],
      [(s) => VariantStockModel.countDocuments({ branchId, quantity: { $gt: 0 } }).session(s), 'variante con existencias', 'variantes con existencias'],
      [(s) => InventoryModel.countDocuments({ branchId, quantity: { $gt: 0 } }).session(s), 'producto con existencias', 'productos con existencias'],
    ],
    session,
  );

export const companyUsage = (companyId: mongoose.Types.ObjectId, session?: ClientSession) =>
  count(
    [
      [(s) => UserModel.countDocuments({ companyId }).session(s), 'usuario', 'usuarios'],
      [(s) => BranchModel.countDocuments({ companyId }).session(s), 'sucursal', 'sucursales'],
      [(s) => ProductModel.countDocuments({ companyId }).session(s), 'producto o modelo', 'productos o modelos'],
      [(s) => CustomerModel.countDocuments({ companyId }).session(s), 'cliente', 'clientes'],
      [(s) => SupplierModel.countDocuments({ companyId }).session(s), 'proveedor', 'proveedores'],
      [(s) => SaleModel.countDocuments({ companyId }).session(s), 'venta', 'ventas'],
      [(s) => PurchaseModel.countDocuments({ companyId }).session(s), 'compra', 'compras'],
      [(s) => PurchaseOrderModel.countDocuments({ companyId }).session(s), 'orden de compra', 'órdenes de compra'],
      [(s) => FinanceEntryModel.countDocuments({ companyId }).session(s), 'movimiento financiero', 'movimientos financieros'],
      [(s) => InventoryMovementModel.countDocuments({ companyId }).session(s), 'movimiento de inventario', 'movimientos de inventario'],
      [(s) => CrmInteractionModel.countDocuments({ companyId }).session(s), 'seguimiento', 'seguimientos'],
    ],
    session,
  );

const branchOf = async (req: AuthRequest, session?: ClientSession) => {
  const raw = String(req.params.id);
  if (!isValidObjectId(raw)) throw new ValidationError('Sucursal no válida');
  const companyId = scopedCompanyId(req, req.query.companyId);
  const branch = await BranchModel.findOne({ _id: raw, ...(companyId ? { companyId } : {}) }).session(session ?? null);
  if (!branch) throw new NotFoundError('Sucursal');
  return branch;
};
const companyOf = async (req: AuthRequest, session?: ClientSession) => {
  if (!isPlatformAdmin(req.auth)) throw new AuthorizationError('Solo un administrador de plataforma puede eliminar empresas');
  const raw = String(req.params.id);
  if (!isValidObjectId(raw)) throw new ValidationError('Empresa no válida');
  const company = await CompanyModel.findById(raw).session(session ?? null);
  if (!company) throw new NotFoundError('Empresa');
  return company;
};

export const getBranchUsage = wrap(async (req, res) => {
  const b = await branchOf(req);
  res.json({ success: true, data: await branchUsage(b._id), message: 'Uso de la sucursal' });
});
export const deleteBranch = wrap(async (req, res) => {
  const name = await mongoose.connection.transaction(async (session) => {
    const b = await branchOf(req, session);
    const use = await branchUsage(b._id, session);
    if (!use.eliminable) throw new AppError(`No se puede eliminar la sucursal: tiene ${use.motivos.join(', ')}. Desactívala para conservar el historial.`, 409);
    // Filas de existencias en cero (sin historial) se retiran con la sucursal.
    await VariantStockModel.deleteMany({ branchId: b._id, quantity: 0 }, { session });
    await InventoryModel.deleteMany({ branchId: b._id, quantity: 0 }, { session });
    await BranchModel.deleteOne({ _id: b._id }, { session });
    await writeAudit({ actorId: req.auth!.userId, companyId: String(b.companyId), action: 'branch.delete', entityType: 'Branch', entityId: b._id, metadata: { name: b.name, code: b.code } }, session);
    return b.name;
  });
  res.json({ success: true, data: null, message: `Sucursal «${name}» eliminada` });
});

export const getCompanyUsage = wrap(async (req, res) => {
  const c = await companyOf(req);
  res.json({ success: true, data: await companyUsage(c._id), message: 'Uso de la empresa' });
});
export const deleteCompany = wrap(async (req, res) => {
  const name = await mongoose.connection.transaction(async (session) => {
    const c = await companyOf(req, session);
    const use = await companyUsage(c._id, session);
    if (!use.eliminable) throw new AppError(`No se puede eliminar la empresa: tiene ${use.motivos.join(', ')}. Desactívala para conservar su información.`, 409);
    const roles = await RoleModel.deleteMany({ companyId: c._id }, { session });
    await CompanyModel.deleteOne({ _id: c._id }, { session });
    await writeAudit({ actorId: req.auth!.userId, companyId: null, action: 'company.delete', entityType: 'Company', entityId: c._id, metadata: { name: c.name, rolesEliminados: roles.deletedCount } }, session);
    return c.name;
  });
  res.json({ success: true, data: null, message: `Empresa «${name}» eliminada` });
});
