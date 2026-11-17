import { resolveItem, setStock, newReference } from '../services/stockService.js';
import { reserveSku } from '../services/catalogService.js';
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { BranchModel } from '../models/Branch.js';
import { CompanyModel } from '../models/Company.js';
import { CustomerModel } from '../models/Customer.js';
import { InventoryModel } from '../models/Inventory.js';
import { ProductModel } from '../models/Product.js';
import { SupplierModel } from '../models/Supplier.js';
import { writeAudit } from '../services/auditService.js';

const ensureCompany = async (companyId: string) => {
  if (
    !isValidObjectId(companyId) ||
    !(await CompanyModel.exists({ _id: companyId, isActive: true }))
  )
    throw new ValidationError('Empresa no válida o inactiva');
};
const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };

export const listCustomers = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const filter = companyId ? { companyId } : {};
  res.json({
    success: true,
    data: await CustomerModel.find(filter).populate('companyId', 'name').sort({ name: 1 }).lean(),
    message: 'Clientes obtenidos',
  });
});
export const createCustomer = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  await ensureCompany(companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const [created] = await CustomerModel.create([{ ...req.body, companyId }], { session });
    if (!created) throw new Error('No se pudo guardar el registro');
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'customer.create',
        entityType: 'Customer',
        entityId: created._id,
      },
      session,
    );
    return created;
  });
  res.status(201).json({ success: true, data: item, message: 'Registro creado' });
});
export const updateCustomer = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const record = await CustomerModel.findOne({
      _id: String(req.params.id),
      ...(companyId ? { companyId } : {}),
    }).session(session);
    if (!record) throw new ValidationError('Registro no encontrado');
    await ensureCompany(String(record.companyId));
    record.set({ ...req.body, companyId: record.companyId });
    await record.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId: String(record.companyId),
        action: 'customer.update',
        entityType: 'Customer',
        entityId: record._id,
        metadata: { fields: Object.keys(req.body) },
      },
      session,
    );
    return record;
  });
  res.json({ success: true, data: item, message: 'Registro actualizado' });
});

export const listSuppliers = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const filter = companyId ? { companyId } : {};
  res.json({
    success: true,
    data: await SupplierModel.find(filter).populate('companyId', 'name').sort({ name: 1 }).lean(),
    message: 'Proveedores obtenidos',
  });
});
export const createSupplier = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  await ensureCompany(companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const [created] = await SupplierModel.create([{ ...req.body, companyId }], { session });
    if (!created) throw new Error('No se pudo guardar el registro');
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'supplier.create',
        entityType: 'Supplier',
        entityId: created._id,
      },
      session,
    );
    return created;
  });
  res.status(201).json({ success: true, data: item, message: 'Registro creado' });
});
export const updateSupplier = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const record = await SupplierModel.findOne({
      _id: String(req.params.id),
      ...(companyId ? { companyId } : {}),
    }).session(session);
    if (!record) throw new ValidationError('Registro no encontrado');
    await ensureCompany(String(record.companyId));
    record.set({ ...req.body, companyId: record.companyId });
    await record.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId: String(record.companyId),
        action: 'supplier.update',
        entityType: 'Supplier',
        entityId: record._id,
        metadata: { fields: Object.keys(req.body) },
      },
      session,
    );
    return record;
  });
  res.json({ success: true, data: item, message: 'Registro actualizado' });
});

export const listProducts = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const filter = companyId ? { companyId } : {};
  res.json({
    success: true,
    data: await ProductModel.find({ ...filter, kind: { $ne: 'style' } })
      .populate('companyId', 'name')
      .sort({ name: 1 })
      .lean(),
    message: 'Productos obtenidos',
  });
});
export const createProduct = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  await ensureCompany(companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const product = new ProductModel({ ...req.body, companyId });
    await reserveSku(companyId, product.sku, 'Product', product._id, session);
    await product.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'product.create',
        entityType: 'Product',
        entityId: product._id,
      },
      session,
    );
    return product;
  });
  res.status(201).json({ success: true, data: item, message: 'Producto creado' });
});
export const updateProduct = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const product = await ProductModel.findOne({
      _id: String(req.params.id),
      kind: { $ne: 'style' },
      ...(companyId ? { companyId } : {}),
    }).session(session);
    if (!product) throw new ValidationError('Producto no encontrado');
    await ensureCompany(String(product.companyId));
    product.set(req.body);
    await reserveSku(String(product.companyId), product.sku, 'Product', product._id, session);
    await product.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId: String(product.companyId),
        action: 'product.update',
        entityType: 'Product',
        entityId: product._id,
        metadata: { fields: Object.keys(req.body) },
      },
      session,
    );
    return product;
  });
  res.json({ success: true, data: item, message: 'Producto actualizado' });
});
export const listInventory = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const filter = companyId ? { companyId } : {};
  const data = await InventoryModel.find(filter)
    .populate('companyId', 'name')
    .populate('branchId', 'name code')
    .populate('productId', 'name sku minStock')
    .sort({ updatedAt: -1 })
    .lean();
  res.json({ success: true, data, message: 'Inventario obtenido' });
});
export const setInventory = wrap(async (req, res) => {
  req.body.companyId = scopedCompanyId(req, req.body.companyId);
  const {
    companyId,
    branchId,
    productId,
    quantity,
    reason = 'Ajuste manual por compatibilidad',
  } = req.body;
  await ensureCompany(companyId);
  if (
    !isValidObjectId(branchId) ||
    !(await BranchModel.exists({ _id: branchId, companyId, isActive: true }))
  )
    throw new ValidationError('Sucursal no válida');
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
  const item = await mongoose.connection.transaction(async (session) => {
    const previous = await InventoryModel.findOne({ branchId, productId, companyId })
      .session(session)
      .lean();
    const stockItem = await resolveItem(companyId, { productId }, session);
    await setStock(
      {
        companyId,
        branchId,
        item: stockItem,
        actorId: req.auth!.userId,
        type: 'adjustment',
        reason,
        referenceType: 'LegacyStockAdjustment',
        referenceId: newReference(),
      },
      quantity,
      undefined,
      session,
    );
    const updated = await InventoryModel.findOne({ companyId, branchId, productId })
      .session(session)
      .lean();
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'inventory.set',
        entityType: 'Inventory',
        entityId: updated!._id,
        metadata: {
          branchId,
          productId,
          reason,
          before: previous?.quantity ?? 0,
          after: quantity,
          quantity,
        },
      },
      session,
    );
    return updated;
  });
  res.json({ success: true, data: item, message: 'Existencia actualizada' });
});
