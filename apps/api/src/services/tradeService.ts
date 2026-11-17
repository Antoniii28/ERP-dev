import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import type { ClientSession, Types } from 'mongoose';
import { ValidationError } from '../middlewares/errorHandler.js';
import { SaleModel } from '../models/Sale.js';
import { PurchaseModel } from '../models/Purchase.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { CustomerModel } from '../models/Customer.js';
import { SupplierModel } from '../models/Supplier.js';
import { resolveItem, validateBranch, validId, moveStock, type ItemInput } from './stockService.js';
import { executeOperation } from './operationService.js';
import { writeAudit } from './auditService.js';
import { toCents, fromCents, prorateCents } from './moneyService.js';
type Line = ItemInput & { quantity: number; unitCost?: number };
export type TradeInput = {
  companyId: string;
  branchId: string;
  customerId?: string;
  supplierId?: string;
  productId?: string;
  quantity?: number;
  unitCost?: number;
  items?: Line[];
  discount?: number;
  paymentMethod?: 'cash' | 'card' | 'transfer';
  idempotencyKey?: string;
};
const payment = async (
  companyId: string,
  branchId: string,
  sourceId: Types.ObjectId,
  amount: number,
  type: 'income' | 'expense',
  sourceType: 'sale' | 'purchase' | 'sale_refund' | 'purchase_cancel',
  session: ClientSession,
) => {
  await FinanceEntryModel.create(
    [
      {
        companyId,
        branchId,
        sourceId,
        amount,
        type,
        sourceType,
        category: sourceType,
        description: 'Operación ' + String(sourceId),
      },
    ],
    { session },
  );
};
export const createTrade = async (
  kind: 'sale' | 'purchase',
  actorId: string,
  input: TradeInput,
) => {
  const companyId = validId(input.companyId),
    branchId = validId(input.branchId);
  const result = await executeOperation(
    { companyId, actorId, kind: kind + '.create', key: input.idempotencyKey, payload: input },
    async (session) => {
      await validateBranch(companyId, branchId, session);
      const party = kind === 'sale' ? input.customerId : input.supplierId;
      if (party) {
        const exists =
          kind === 'sale'
            ? await CustomerModel.exists({
                _id: validId(party),
                companyId,
                isActive: true,
              }).session(session)
            : await SupplierModel.exists({
                _id: validId(party),
                companyId,
                isActive: true,
              }).session(session);
        if (!exists) throw new ValidationError('Cliente o proveedor no válido');
      }
      const source = input.items ?? [
        { productId: input.productId, quantity: input.quantity!, unitCost: input.unitCost },
      ];
      const seen = new Set<string>();
      const lines = [];
      let gross = 0;
      for (const line of source) {
        if (!Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 1000000)
          throw new ValidationError('Cantidad no válida');
        const item = await resolveItem(companyId, line, session);
        if (seen.has(item.key))
          throw new ValidationError('Agrupa las cantidades de un mismo artículo en una línea');
        seen.add(item.key);
        const unit = toCents(kind === 'sale' ? item.price : line.unitCost!);
        const subtotal = unit * line.quantity;
        if (!Number.isSafeInteger(subtotal)) throw new ValidationError('Importe fuera de rango');
        gross += subtotal;
        lines.push({
          productId: item.productId,
          variantId: item.variantId ?? null,
          sku: item.sku,
          label: item.label,
          size: item.size,
          sizeSystem: item.sizeSystem,
          color: item.color,
          quantity: line.quantity,
          ...(kind === 'sale' ? { unitPrice: fromCents(unit) } : { unitCost: fromCents(unit) }),
          subtotal: fromCents(subtotal),
          item,
        });
      }
      const discount = kind === 'sale' ? toCents(input.discount ?? 0) : 0;
      if (discount > gross) throw new ValidationError('El descuento supera el importe');
      const total = fromCents(gross - discount);
      if (total > 1000000000) throw new ValidationError('La operación supera el importe máximo');
      // Allocate discount cumulatively in cents; line refunds always add up to the paid total.
      let allocatedGross = 0,
        allocatedNet = 0;
      const snapshots = lines.map((line) => {
        allocatedGross += toCents(line.subtotal);
        const target = gross === 0 ? 0 : prorateCents(gross - discount, allocatedGross, gross);
        const net = target - allocatedNet;
        allocatedNet = target;
        const { item: _item, ...snapshot } = line;
        void _item;
        return { ...snapshot, netSubtotal: fromCents(net), returnedQuantity: 0 };
      });
      const document =
        kind === 'sale'
          ? new SaleModel({
              companyId,
              branchId,
              customerId: party || null,
              items: snapshots,
              total,
              discount: fromCents(discount),
              paymentMethod: input.paymentMethod ?? 'cash',
              actorId,
            })
          : new PurchaseModel({
              companyId,
              branchId,
              supplierId: party || null,
              items: snapshots,
              total,
              actorId,
            });
      await document.save({ session });
      for (const line of lines)
        await moveStock(
          {
            companyId,
            branchId,
            item: line.item,
            actorId,
            type: kind,
            reason: kind === 'sale' ? 'Venta registrada' : 'Compra recibida',
            referenceType: kind === 'sale' ? 'Sale' : 'Purchase',
            referenceId: document._id,
          },
          kind === 'sale' ? -line.quantity : line.quantity,
          session,
        );
      await payment(
        companyId,
        branchId,
        document._id,
        total,
        kind === 'sale' ? 'income' : 'expense',
        kind,
        session,
      );
      await writeAudit(
        {
          actorId,
          companyId,
          action: kind + '.create',
          entityType: kind === 'sale' ? 'Sale' : 'Purchase',
          entityId: document._id,
          metadata: { branchId, total, lines: lines.length },
        },
        session,
      );
      return document._id;
    },
  );
  const document =
    kind === 'sale'
      ? await SaleModel.findOne({ _id: result.id, companyId }).lean()
      : await PurchaseModel.findOne({ _id: result.id, companyId }).lean();
  return { ...result, document };
};
export const reverseTrade = async (
  kind: 'sale' | 'purchase',
  actorId: string,
  input: {
    companyId: string;
    id: string;
    reason: string;
    idempotencyKey: string;
    returns?: Array<{ line: number; quantity: number }>;
  },
) => {
  const companyId = validId(input.companyId),
    id = validId(input.id);
  const action = input.returns ? 'return' : 'cancel';
  if (kind === 'purchase' && input.returns) throw new ValidationError('Devolución no válida');
  return executeOperation(
    { companyId, actorId, kind: kind + '.' + action, key: input.idempotencyKey, payload: input },
    async (session) => {
      const document =
        kind === 'sale'
          ? await SaleModel.findOne({ _id: id, companyId }).session(session)
          : await PurchaseModel.findOne({ _id: id, companyId }).session(session);
      if (!document || document.status === 'cancelled')
        throw new ValidationError('Operación no disponible');
      const branchId = String(document.branchId);
      await validateBranch(companyId, branchId, session);
      const seen = new Set<number>();
      let refund = 0;
      const selections =
        input.returns ??
        document.items
          .map((line, index) => ({
            line: index,
            quantity:
              line.quantity - ('returnedQuantity' in line ? Number(line.returnedQuantity ?? 0) : 0),
          }))
          .filter((line) => line.quantity > 0);
      if (!selections.length)
        throw new ValidationError('No hay artículos pendientes de devolución');
      const referenceId = document._id;
      for (const selected of selections) {
        if (seen.has(selected.line)) throw new ValidationError('Línea duplicada');
        seen.add(selected.line);
        const line = document.items[selected.line];
        if (!line) throw new ValidationError('Línea no válida');
        const already = 'returnedQuantity' in line ? Number(line.returnedQuantity ?? 0) : 0;
        if (
          !Number.isSafeInteger(selected.quantity) ||
          selected.quantity < 1 ||
          already + selected.quantity > line.quantity
        )
          throw new ValidationError('Cantidad a devolver no válida');
        const item = await resolveItem(
          companyId,
          line.variantId
            ? { variantId: String(line.variantId) }
            : { productId: String(line.productId) },
          session,
          true,
        );
        const net = toCents(
          'netSubtotal' in line && typeof line.netSubtotal === 'number'
            ? line.netSubtotal
            : line.subtotal,
        );
        const before = prorateCents(net, already, line.quantity),
          after = prorateCents(net, already + selected.quantity, line.quantity);
        refund += after - before;
        await moveStock(
          {
            companyId,
            branchId,
            item,
            actorId,
            type:
              kind === 'purchase'
                ? 'purchase_cancel'
                : action === 'return'
                  ? 'sale_return'
                  : 'sale_cancel',
            reason: input.reason,
            referenceType: kind === 'sale' ? 'Sale' : 'Purchase',
            referenceId,
          },
          kind === 'sale' ? selected.quantity : -selected.quantity,
          session,
        );
        if (kind === 'sale') line.set('returnedQuantity', already + selected.quantity);
      }
      if (kind === 'purchase' && document.get('orderId')) {
        const order = await PurchaseOrderModel.findOne({
          _id: document.get('orderId'),
          companyId,
        }).session(session);
        if (!order) throw new ValidationError('No se encontró la orden de la recepción');
        for (const line of document.items) {
          const index = line.get('orderLine') as number | undefined;
          if (
            index === undefined ||
            !order.items[index] ||
            order.items[index]!.receivedQuantity < line.quantity
          )
            throw new ValidationError('Recepción inconsistente con su orden');
          order.items[index]!.receivedQuantity -= line.quantity;
        }
        if (order.status !== 'cancelled')
          order.status = order.items.every((line) => line.receivedQuantity === 0)
            ? 'ordered'
            : 'partial';
        await order.save({ session });
      }
      if (action === 'cancel') document.status = 'cancelled';
      if (kind === 'sale')
        document.set(
          'refundedTotal',
          fromCents(toCents(Number(document.get('refundedTotal') ?? 0)) + refund),
        );
      await document.save({ session });
      await payment(
        companyId,
        branchId,
        referenceId,
        fromCents(refund),
        kind === 'sale' ? 'expense' : 'income',
        kind === 'sale' ? 'sale_refund' : 'purchase_cancel',
        session,
      );
      await writeAudit(
        {
          actorId,
          companyId,
          action: kind + '.' + action,
          entityType: kind === 'sale' ? 'Sale' : 'Purchase',
          entityId: referenceId,
          metadata: { reason: input.reason, refund: fromCents(refund), lines: selections },
        },
        session,
      );
      return document._id;
    },
  );
};
