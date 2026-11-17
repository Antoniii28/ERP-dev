import { executeOperation } from '../services/operationService.js';
import { createTrade, reverseTrade } from '../services/tradeService.js';
import type { NextFunction, Response } from 'express';
import { isValidObjectId } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { BranchModel } from '../models/Branch.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { PurchaseModel } from '../models/Purchase.js';
import { SaleModel } from '../models/Sale.js';
import { writeAudit } from '../services/auditService.js';
import { ensureActiveCompany } from '../services/authorizationService.js';

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
const context = async (companyId: string, branchId: string) => {
  if (!isValidObjectId(companyId) || !isValidObjectId(branchId))
    throw new ValidationError('Empresa o sucursal no válida');
  await ensureActiveCompany(companyId);
  if (!(await BranchModel.exists({ _id: branchId, companyId, isActive: true })))
    throw new ValidationError('Sucursal no válida');
};
const filterFor = (req: AuthRequest) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  return companyId ? { companyId } : {};
};
const money = (amount: number) => {
  const cents = Math.round(amount * 100);
  if (!Number.isSafeInteger(cents)) throw new ValidationError('Importe fuera de rango');
  return cents / 100;
};

export const listSales = wrap(async (req, res) => {
  const data = await SaleModel.find(filterFor(req))
    .populate('customerId', 'name')
    .populate('branchId', 'name')
    .populate('items.productId', 'name sku')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ success: true, data, message: 'Ventas obtenidas' });
});
export const createSale = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await createTrade('sale', req.auth!.userId, { ...req.body, companyId });
  res.status(result.replayed ? 200 : 201).json({
    success: true,
    data: result.document,
    replayed: result.replayed,
    message: 'Venta registrada',
  });
});
export const listPurchases = wrap(async (req, res) => {
  const data = await PurchaseModel.find(filterFor(req))
    .populate('supplierId', 'name')
    .populate('branchId', 'name')
    .populate('items.productId', 'name sku')
    .sort({ createdAt: -1 })
    .lean();
  res.json({ success: true, data, message: 'Compras obtenidas' });
});
export const createPurchase = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await createTrade('purchase', req.auth!.userId, { ...req.body, companyId });
  res.status(result.replayed ? 200 : 201).json({
    success: true,
    data: result.document,
    replayed: result.replayed,
    message: 'Compra registrada',
  });
});
export const cancelSale = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await reverseTrade('sale', req.auth!.userId, {
    ...req.body,
    companyId,
    id: String(req.params.id),
  });
  res.json({ success: true, data: result, message: 'Cancelación registrada' });
});
export const returnSale = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await reverseTrade('sale', req.auth!.userId, {
    ...req.body,
    companyId,
    id: String(req.params.id),
  });
  res.json({ success: true, data: result, message: 'Devolución registrada' });
});
export const cancelPurchase = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await reverseTrade('purchase', req.auth!.userId, {
    ...req.body,
    companyId,
    id: String(req.params.id),
  });
  res.json({ success: true, data: result, message: 'Cancelación registrada' });
});
export const listFinance = wrap(async (req, res) => {
  const entries = await FinanceEntryModel.find(filterFor(req))
    .populate('branchId', 'name')
    .sort({ createdAt: -1 })
    .lean();
  const income = money(
    entries.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0),
  );
  const expense = money(
    entries.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0),
  );
  res.json({
    success: true,
    data: { entries, summary: { income, expense, balance: money(income - expense) } },
    message: 'Finanzas obtenidas',
  });
});
export const createFinanceEntry = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  const result = await executeOperation(
    {
      companyId,
      actorId: req.auth!.userId,
      kind: 'finance.manual.create',
      key: req.body.idempotencyKey,
      payload: req.body,
    },
    async (session) => {
      await context(companyId, req.body.branchId);
      const [entry] = await FinanceEntryModel.create(
        [{ ...req.body, companyId, amount: money(req.body.amount), sourceType: 'manual' }],
        { session },
      );
      if (!entry) throw new Error('No se pudo crear el movimiento');
      await writeAudit(
        {
          actorId: req.auth!.userId,
          companyId,
          action: 'finance.manual.create',
          entityType: 'FinanceEntry',
          entityId: entry._id,
          metadata: { branchId: entry.branchId, type: entry.type, amount: entry.amount },
        },
        session,
      );
      return entry._id;
    },
  );
  res
    .status(result.replayed ? 200 : 201)
    .json({
      success: true,
      data: await FinanceEntryModel.findOne({ _id: result.id, companyId }).lean(),
      replayed: result.replayed,
      message: 'Movimiento registrado',
    });
});
