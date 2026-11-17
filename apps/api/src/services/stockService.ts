import mongoose, { isValidObjectId, type ClientSession, type Types } from 'mongoose';
import { AppError, ValidationError } from '../middlewares/errorHandler.js';
import { ProductModel } from '../models/Product.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { BranchModel } from '../models/Branch.js';
import { InventoryModel } from '../models/Inventory.js';
import { VariantStockModel } from '../models/VariantStock.js';
import { InventoryMovementModel } from '../models/InventoryMovement.js';
import { ensureActiveCompany } from './authorizationService.js';
import { toCents } from './moneyService.js';

export type ItemInput = { productId?: string; variantId?: string };
export type StockItem = {
  productId: string;
  variantId?: string;
  key: string;
  sku: string;
  label: string;
  price: number;
  cost: number;
  minStock: number;
  size?: string;
  sizeSystem?: string;
  color?: string;
  barcode?: string | null;
  isActive: boolean;
};
export const validId = (value: unknown) => {
  const id = String(value ?? '');
  if (!isValidObjectId(id)) throw new ValidationError('Identificador no válido');
  return id;
};
export const validateBranch = async (
  companyId: string,
  branchId: string,
  session?: ClientSession,
  active = true,
) => {
  validId(companyId);
  validId(branchId);
  await ensureActiveCompany(companyId);
  const branch = await BranchModel.findOne({
    _id: branchId,
    companyId,
    ...(active ? { isActive: true } : {}),
  })
    .session(session ?? null)
    .lean();
  if (!branch) throw new ValidationError('Sucursal no válida para esta empresa');
  return branch;
};
export const resolveItem = async (
  companyId: string,
  input: ItemInput,
  session?: ClientSession,
  allowInactive = false,
): Promise<StockItem> => {
  if (Boolean(input.productId) === Boolean(input.variantId))
    throw new ValidationError('Selecciona un producto o una variante');
  if (input.variantId) {
    const variant = await ProductVariantModel.findOne({
      _id: validId(input.variantId),
      companyId,
      ...(!allowInactive ? { isActive: true } : {}),
    })
      .session(session ?? null)
      .lean();
    if (!variant) throw new ValidationError('Variante no válida o inactiva');
    const parent = await ProductModel.findOne({
      _id: variant.productId,
      companyId,
      kind: 'style',
      ...(!allowInactive ? { isActive: true } : {}),
    })
      .session(session ?? null)
      .lean();
    if (!parent) throw new ValidationError('Modelo no válido o inactivo');
    return {
      productId: String(parent._id),
      variantId: String(variant._id),
      key: 'v:' + variant._id,
      sku: variant.sku,
      label: parent.name + ' · ' + variant.sizeSystem + ' ' + variant.size + ' · ' + variant.color,
      price: variant.price,
      cost: variant.cost,
      minStock: variant.minStock,
      size: variant.size,
      sizeSystem: variant.sizeSystem,
      color: variant.color,
      barcode: variant.barcode,
      isActive: parent.isActive && variant.isActive,
    };
  }
  const product = await ProductModel.findOne({
    _id: validId(input.productId),
    companyId,
    kind: { $ne: 'style' },
    ...(!allowInactive ? { isActive: true } : {}),
  })
    .session(session ?? null)
    .lean();
  if (!product) throw new ValidationError('Producto no válido o inactivo');
  return {
    productId: String(product._id),
    key: 'p:' + product._id,
    sku: product.sku,
    label: product.name,
    price: product.price,
    cost: product.cost,
    minStock: product.minStock,
    isActive: product.isActive,
  };
};
type MovementType =
  | 'adjustment'
  | 'transfer_in'
  | 'transfer_out'
  | 'purchase'
  | 'sale'
  | 'sale_return'
  | 'sale_cancel'
  | 'purchase_cancel';
export type MovementInput = {
  companyId: string;
  branchId: string;
  item: StockItem;
  actorId: string;
  type: MovementType;
  reason: string;
  referenceType: string;
  referenceId: Types.ObjectId;
};
const record = async (
  input: MovementInput,
  before: number,
  after: number,
  session: ClientSession,
) => {
  if (!Number.isSafeInteger(after) || after < 0 || after > 1000000000)
    throw new ValidationError('Existencia fuera de rango');
  const [movement] = await InventoryMovementModel.create(
    [
      {
        companyId: input.companyId,
        branchId: input.branchId,
        productId: input.item.productId,
        variantId: input.item.variantId ?? null,
        actorId: input.actorId,
        sku: input.item.sku,
        label: input.item.label,
        type: input.type,
        reason: input.reason,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        quantity: after - before,
        before,
        after,
      },
    ],
    { session },
  );
  if (!movement) throw new Error('No se pudo registrar el movimiento');
  return movement;
};
export const moveStock = async (input: MovementInput, delta: number, session: ClientSession) => {
  if (!Number.isSafeInteger(delta) || delta === 0) throw new ValidationError('Cantidad no válida');
  const scope = {
    companyId: input.companyId,
    branchId: input.branchId,
    productId: input.item.productId,
  };
  const filter = { ...scope, ...(delta < 0 ? { quantity: { $gte: -delta } } : {}) };
  const opts = {
    session,
    returnDocument: 'after' as const,
    upsert: delta > 0,
    runValidators: true,
  };
  const balance = input.item.variantId
    ? await VariantStockModel.findOneAndUpdate(
        { ...filter, variantId: input.item.variantId },
        { $inc: { quantity: delta }, $setOnInsert: { ...scope, variantId: input.item.variantId } },
        opts,
      )
    : await InventoryModel.findOneAndUpdate(
        filter,
        { $inc: { quantity: delta }, $setOnInsert: scope },
        opts,
      );
  if (!balance) throw new ValidationError('Existencia insuficiente');
  return record(input, balance.quantity - delta, balance.quantity, session);
};
export const setStock = async (
  input: MovementInput,
  quantity: number,
  expected: number | undefined,
  session: ClientSession,
) => {
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > 1000000000)
    throw new ValidationError('Cantidad no válida');
  const scope = {
    companyId: input.companyId,
    branchId: input.branchId,
    productId: input.item.productId,
  };
  const previous = input.item.variantId
    ? await VariantStockModel.findOne({ ...scope, variantId: input.item.variantId })
        .session(session)
        .lean()
    : await InventoryModel.findOne(scope).session(session).lean();
  const before = previous?.quantity ?? 0;
  if (expected !== undefined && before !== expected)
    throw new AppError('La existencia cambió. Actualiza el conteo antes de guardar', 409);
  if (input.item.variantId)
    await VariantStockModel.findOneAndUpdate(
      { ...scope, variantId: input.item.variantId },
      { $set: { quantity }, $setOnInsert: { ...scope, variantId: input.item.variantId } },
      { upsert: true, session, runValidators: true },
    );
  else
    await InventoryModel.findOneAndUpdate(
      scope,
      { $set: { quantity }, $setOnInsert: scope },
      { upsert: true, session, runValidators: true },
    );
  return record(input, before, quantity, session);
};
export const itemPrice = (item: StockItem) => toCents(item.price);
export const newReference = () => new mongoose.Types.ObjectId();
