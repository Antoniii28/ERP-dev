import type { Response, NextFunction } from 'express';
import { type AuthRequest, scopedCompanyId } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { PurchaseModel } from '../models/Purchase.js';
import { SupplierModel } from '../models/Supplier.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { executeOperation } from '../services/operationService.js';
import { writeAudit } from '../services/auditService.js';
import { toCents, fromCents } from '../services/moneyService.js';
import { validId, validateBranch, resolveItem, moveStock } from '../services/stockService.js';
const company = (req: AuthRequest, source: unknown) => {
  const value = scopedCompanyId(req, source);
  if (!value) throw new ValidationError('Selecciona una empresa');
  return validId(value);
};
export const list = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = company(req, req.query.companyId),
      branchId = validId(req.query.branchId);
    await validateBranch(companyId, branchId, undefined, false);
    const page = Number(req.query.page ?? 1),
      limit = Number(req.query.limit ?? 25);
    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 100
    )
      throw new ValidationError('Paginación no válida');
    const filter = { companyId, branchId };
    const [items, total] = await Promise.all([
      PurchaseOrderModel.find(filter)
        .populate('supplierId', 'name')
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      PurchaseOrderModel.countDocuments(filter),
    ]);
    res.json({ success: true, data: { items, total, page, limit } });
  } catch (error) {
    next(error);
  }
};
export const create = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = company(req, req.body.companyId),
      branchId = validId(req.body.branchId);
    const result = await executeOperation(
      {
        companyId,
        actorId: req.auth!.userId,
        kind: 'purchase.order',
        key: req.body.idempotencyKey,
        payload: req.body,
      },
      async (session) => {
        await validateBranch(companyId, branchId, session);
        if (
          req.body.supplierId &&
          !(await SupplierModel.exists({
            _id: validId(req.body.supplierId),
            companyId,
            isActive: true,
          }).session(session))
        )
          throw new ValidationError('Proveedor no válido');
        const items = [];
        const seen = new Set<string>();
        let total = 0;
        for (const input of req.body.items) {
          const item = await resolveItem(companyId, input, session);
          if (seen.has(item.key)) throw new ValidationError('Artículo duplicado');
          seen.add(item.key);
          const unit = toCents(input.unitCost),
            subtotal = unit * input.quantity;
          total += subtotal;
          fromCents(total);
          items.push({
            productId: item.productId,
            variantId: item.variantId,
            sku: item.sku,
            label: item.label,
            size: item.size,
            sizeSystem: item.sizeSystem,
            color: item.color,
            quantity: input.quantity,
            unitCost: fromCents(unit),
            subtotal: fromCents(subtotal),
          });
        }
        if (total > 100000000000) throw new ValidationError('La orden supera el importe máximo');
        const [order] = await PurchaseOrderModel.create(
          [
            {
              companyId,
              branchId,
              supplierId: req.body.supplierId || null,
              actorId: req.auth!.userId,
              items,
              total: fromCents(total),
              note: req.body.note ?? '',
            },
          ],
          { session },
        );
        if (!order) throw new Error('No se pudo crear la orden');
        await writeAudit(
          {
            companyId,
            actorId: req.auth!.userId,
            action: 'purchase.order.create',
            entityType: 'PurchaseOrder',
            entityId: order._id,
            metadata: { total: fromCents(total) },
          },
          session,
        );
        return order._id;
      },
    );
    res
      .status(result.replayed ? 200 : 201)
      .json({
        success: true,
        data: await PurchaseOrderModel.findOne({ _id: result.id, companyId }).lean(),
        replayed: result.replayed,
      });
  } catch (error) {
    next(error);
  }
};
export const receive = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = company(req, req.body.companyId),
      id = validId(req.params.id);
    const result = await executeOperation(
      {
        companyId,
        actorId: req.auth!.userId,
        kind: 'purchase.receive',
        key: req.body.idempotencyKey,
        payload: { ...req.body, id },
      },
      async (session) => {
        const order = await PurchaseOrderModel.findOne({
          _id: id,
          companyId,
          status: { $in: ['ordered', 'partial'] },
        }).session(session);
        if (!order) throw new ValidationError('Orden no disponible para recepción');
        const branchId = String(order.branchId);
        await validateBranch(companyId, branchId, session);
        const items = [],
          stockItems = [];
        let total = 0;
        const seen = new Set<number>();
        for (const input of req.body.lines) {
          if (seen.has(input.line)) throw new ValidationError('Línea duplicada');
          seen.add(input.line);
          const line = order.items[input.line];
          if (!line || line.receivedQuantity + input.quantity > line.quantity)
            throw new ValidationError('La recepción supera la cantidad pendiente');
          const item = await resolveItem(
            companyId,
            line.variantId
              ? { variantId: String(line.variantId) }
              : { productId: String(line.productId) },
            session,
          );
          const subtotal = toCents(line.unitCost) * input.quantity;
          total += subtotal;
          fromCents(total);
          items.push({
            productId: item.productId,
            variantId: item.variantId,
            sku: line.sku,
            label: line.label,
            size: line.size,
            sizeSystem: line.sizeSystem,
            color: line.color,
            quantity: input.quantity,
            unitCost: line.unitCost,
            subtotal: fromCents(subtotal),
            orderLine: input.line,
          });
          stockItems.push({ item, quantity: input.quantity });
          line.receivedQuantity += input.quantity;
        }
        const [purchase] = await PurchaseModel.create(
          [
            {
              companyId,
              branchId,
              supplierId: order.supplierId,
              actorId: req.auth!.userId,
              orderId: order._id,
              items,
              total: fromCents(total),
            },
          ],
          { session },
        );
        if (!purchase) throw new Error('No se pudo registrar la recepción');
        for (const line of stockItems)
          await moveStock(
            {
              companyId,
              branchId,
              item: line.item,
              actorId: req.auth!.userId,
              type: 'purchase',
              reason: req.body.reason,
              referenceType: 'Purchase',
              referenceId: purchase._id,
            },
            line.quantity,
            session,
          );
        await FinanceEntryModel.create(
          [
            {
              companyId,
              branchId,
              type: 'expense',
              category: 'Compra recibida',
              description: 'Recepción ' + purchase._id,
              amount: fromCents(total),
              sourceType: 'purchase',
              sourceId: purchase._id,
            },
          ],
          { session },
        );
        order.status = order.items.every((line) => line.receivedQuantity === line.quantity)
          ? 'received'
          : 'partial';
        await order.save({ session });
        await writeAudit(
          {
            companyId,
            actorId: req.auth!.userId,
            action: 'purchase.order.receive',
            entityType: 'PurchaseOrder',
            entityId: order._id,
            metadata: {
              purchaseId: String(purchase._id),
              reason: req.body.reason,
              lines: req.body.lines,
              total: fromCents(total),
            },
          },
          session,
        );
        return purchase._id;
      },
    );
    res
      .status(result.replayed ? 200 : 201)
      .json({
        success: true,
        data: await PurchaseModel.findOne({ _id: result.id, companyId }).lean(),
        replayed: result.replayed,
      });
  } catch (error) {
    next(error);
  }
};
export const cancel = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = company(req, req.body.companyId),
      id = validId(req.params.id);
    const result = await executeOperation(
      {
        companyId,
        actorId: req.auth!.userId,
        kind: 'purchase.order.cancel',
        key: req.body.idempotencyKey,
        payload: { ...req.body, id },
      },
      async (session) => {
        const order = await PurchaseOrderModel.findOne({
          _id: id,
          companyId,
          status: { $in: ['ordered', 'partial'] },
        }).session(session);
        if (!order) throw new ValidationError('Orden no disponible para cancelar');
        await validateBranch(companyId, String(order.branchId), session);
        order.status = 'cancelled';
        order.cancelReason = req.body.reason;
        order.set('cancelledBy', req.auth!.userId);
        await order.save({ session });
        await writeAudit(
          {
            companyId,
            actorId: req.auth!.userId,
            action: 'purchase.order.cancel',
            entityType: 'PurchaseOrder',
            entityId: order._id,
            metadata: { reason: req.body.reason },
          },
          session,
        );
        return order._id;
      },
    );
    res.json({
      success: true,
      data: await PurchaseOrderModel.findOne({ _id: result.id, companyId }).lean(),
      replayed: result.replayed,
    });
  } catch (error) {
    next(error);
  }
};
