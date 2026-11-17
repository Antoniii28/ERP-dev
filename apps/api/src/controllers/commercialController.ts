import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { BranchModel } from '../models/Branch.js';
import { CustomerModel } from '../models/Customer.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { InventoryModel } from '../models/Inventory.js';
import { ProductModel } from '../models/Product.js';
import { PurchaseModel } from '../models/Purchase.js';
import { SaleModel } from '../models/Sale.js';
import { SupplierModel } from '../models/Supplier.js';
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
  const { branchId, customerId, productId, quantity } = req.body;
  await context(companyId, branchId);
  if (
    customerId &&
    (!isValidObjectId(customerId) ||
      !(await CustomerModel.exists({ _id: customerId, companyId, isActive: true })))
  )
    throw new ValidationError('Cliente no válido');
  if (!isValidObjectId(productId)) throw new ValidationError('Producto no válido');
  const product = await ProductModel.findOne({
    _id: productId,
    companyId,
    isActive: true,
    kind: { $ne: 'style' },
  }).lean();
  if (!product) throw new ValidationError('Producto no válido');
  const sale = await mongoose.connection.transaction(async (session) => {
    const stock = await InventoryModel.findOneAndUpdate(
      { branchId, productId, companyId, quantity: { $gte: quantity } },
      { $inc: { quantity: -quantity } },
      { returnDocument: 'after', session },
    );
    if (!stock) throw new ValidationError('Existencia insuficiente');
    const total = money(product.price * quantity);
    const [created] = await SaleModel.create(
      [
        {
          companyId,
          branchId,
          customerId: customerId || null,
          items: [{ productId, quantity, unitPrice: product.price, subtotal: total }],
          total,
        },
      ],
      { session },
    );
    if (!created) throw new Error('No se pudo crear la venta');
    await FinanceEntryModel.create(
      [
        {
          companyId,
          branchId,
          type: 'income',
          category: 'Venta',
          description: 'Venta ' + created._id,
          amount: total,
          sourceType: 'sale',
          sourceId: created._id,
        },
      ],
      { session },
    );
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'sale.create',
        entityType: 'Sale',
        entityId: created._id,
        metadata: { branchId, total },
      },
      session,
    );
    return created;
  });
  res.status(201).json({ success: true, data: sale, message: 'Venta registrada' });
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
  const { branchId, supplierId, productId, quantity, unitCost } = req.body;
  await context(companyId, branchId);
  if (
    supplierId &&
    (!isValidObjectId(supplierId) ||
      !(await SupplierModel.exists({ _id: supplierId, companyId, isActive: true })))
  )
    throw new ValidationError('Proveedor no válido');
  if (
    !isValidObjectId(productId) ||
    !(await ProductModel.exists({
      _id: productId,
      companyId,
      isActive: true,
      kind: { $ne: 'style' },
    }))
  )
    throw new ValidationError('Producto no válido');
  const purchase = await mongoose.connection.transaction(async (session) => {
    const total = money(unitCost * quantity);
    const [created] = await PurchaseModel.create(
      [
        {
          companyId,
          branchId,
          supplierId: supplierId || null,
          items: [{ productId, quantity, unitCost, subtotal: total }],
          total,
        },
      ],
      { session },
    );
    if (!created) throw new Error('No se pudo crear la compra');
    await InventoryModel.findOneAndUpdate(
      { branchId, productId, companyId },
      { $set: { companyId, branchId, productId }, $inc: { quantity } },
      { upsert: true, returnDocument: 'after', runValidators: true, session },
    );
    await FinanceEntryModel.create(
      [
        {
          companyId,
          branchId,
          type: 'expense',
          category: 'Compra',
          description: 'Compra ' + created._id,
          amount: total,
          sourceType: 'purchase',
          sourceId: created._id,
        },
      ],
      { session },
    );
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'purchase.create',
        entityType: 'Purchase',
        entityId: created._id,
        metadata: { branchId, total },
      },
      session,
    );
    return created;
  });
  res.status(201).json({ success: true, data: purchase, message: 'Compra registrada' });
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
  await context(companyId, req.body.branchId);
  const item = await mongoose.connection.transaction(async (session) => {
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
    return entry;
  });
  res.status(201).json({ success: true, data: item, message: 'Movimiento registrado' });
});
