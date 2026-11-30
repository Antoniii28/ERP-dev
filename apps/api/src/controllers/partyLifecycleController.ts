// Ciclo de vida de clientes y proveedores: uso, y eliminación definitiva SOLO sin historial.
// Archivar/reactivar ya existe: PATCH /customers/:id y /suppliers/:id con { isActive } (auditado como *.update).
// Relaciones reales (no hay cotizaciones, pagos ni saldos como colecciones propias):
//   cliente   → Sale.customerId, CrmInteraction.customerId
//   proveedor → Purchase.supplierId (incluye recepciones de órdenes), PurchaseOrder.supplierId
// Nunca se borra nada relacionado: con historial se responde 409 y se recomienda archivar.
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession, type Types } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { AppError, NotFoundError, ValidationError } from '../middlewares/errorHandler.js';
import { CrmInteractionModel } from '../models/CrmInteraction.js';
import { CustomerModel } from '../models/Customer.js';
import { PurchaseModel } from '../models/Purchase.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { SaleModel } from '../models/Sale.js';
import { SupplierModel } from '../models/Supplier.js';
import { ensureActiveCompany } from '../services/authorizationService.js';
import { writeAudit } from '../services/auditService.js';

type Kind = 'customer' | 'supplier';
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

export const partyUsage = async (kind: Kind, companyId: Types.ObjectId, id: Types.ObjectId, session?: ClientSession) => {
  const s = session ?? null;
  // Secuencial: una sesión de transacción no admite operaciones en paralelo.
  if (kind === 'customer') {
    const ventas = await SaleModel.countDocuments({ companyId, customerId: id }).session(s);
    const seguimientos = await CrmInteractionModel.countDocuments({ companyId, customerId: id }).session(s);
    const motivos = [ventas && plural(ventas, 'venta', 'ventas'), seguimientos && plural(seguimientos, 'seguimiento', 'seguimientos')].filter(Boolean) as string[];
    return { ventas, seguimientos, eliminable: motivos.length === 0, motivos };
  }
  const compras = await PurchaseModel.countDocuments({ companyId, supplierId: id }).session(s);
  const ordenes = await PurchaseOrderModel.countDocuments({ companyId, supplierId: id }).session(s);
  const motivos = [compras && plural(compras, 'compra', 'compras'), ordenes && plural(ordenes, 'orden de compra', 'órdenes de compra')].filter(Boolean) as string[];
  return { compras, ordenes, eliminable: motivos.length === 0, motivos };
};

const find = async (req: AuthRequest, kind: Kind, session?: ClientSession) => {
  const raw = String(req.params.id);
  if (!isValidObjectId(raw)) throw new ValidationError('Identificador no válido');
  const companyId = scopedCompanyId(req, req.query.companyId);
  const Model = kind === 'customer' ? CustomerModel : SupplierModel;
  // Otra empresa recibe 404: no se revela si el registro existe.
  const record = await Model.findOne({ _id: raw, ...(companyId ? { companyId } : {}) }).session(session ?? null);
  if (!record) throw new NotFoundError(kind === 'customer' ? 'Cliente' : 'Proveedor');
  return record;
};

const usage = (kind: Kind) =>
  wrap(async (req, res) => {
    const record = await find(req, kind);
    res.json({ success: true, data: await partyUsage(kind, record.companyId, record._id), message: 'Uso del registro' });
  });

const remove = (kind: Kind) =>
  wrap(async (req, res) => {
    const noun = kind === 'customer' ? 'cliente' : 'proveedor';
    let blocked: { companyId: string; id: Types.ObjectId; motivos: string[] } | null = null;
    try {
      const deleted = await mongoose.connection.transaction(async (session) => {
        const record = await find(req, kind, session);
        await ensureActiveCompany(String(record.companyId));
        // Se comprueba dentro de la transacción: una venta o compra concurrente no puede quedar huérfana.
        const use = await partyUsage(kind, record.companyId, record._id, session);
        if (!use.eliminable) {
          blocked = { companyId: String(record.companyId), id: record._id, motivos: use.motivos };
          throw new AppError(`No se puede eliminar este ${noun}: tiene ${use.motivos.join(' y ')}. Archívalo para ocultarlo sin perder su historial.`, 409);
        }
        await (kind === 'customer' ? CustomerModel : SupplierModel).deleteOne({ _id: record._id, companyId: record.companyId }, { session });
        await writeAudit(
          {
            actorId: req.auth!.userId,
            companyId: String(record.companyId),
            action: `${kind}.delete`,
            entityType: kind === 'customer' ? 'Customer' : 'Supplier',
            entityId: record._id,
            metadata: { name: record.name },
          },
          session,
        );
        return { _id: String(record._id), name: record.name };
      });
      res.json({ success: true, data: deleted, message: `«${deleted.name}» eliminado` });
    } catch (e) {
      // El intento rechazado queda en la bitácora (fuera de la transacción revertida).
      const b = blocked as { companyId: string; id: Types.ObjectId; motivos: string[] } | null;
      if (b)
        await writeAudit({
          actorId: req.auth!.userId,
          companyId: b.companyId,
          action: `${kind}.delete.blocked`,
          entityType: kind === 'customer' ? 'Customer' : 'Supplier',
          entityId: b.id,
          metadata: { motivos: b.motivos },
        });
      throw e;
    }
  });

export const customerUsage = usage('customer');
export const deleteCustomer = remove('customer');
export const supplierUsage = usage('supplier');
export const deleteSupplier = remove('supplier');
