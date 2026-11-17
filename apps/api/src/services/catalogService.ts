import type { ClientSession, Types } from 'mongoose';
import { AppError } from '../middlewares/errorHandler.js';
import { ProductModel } from '../models/Product.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { SkuReservationModel } from '../models/SkuReservation.js';

export const reserveSku = async (
  companyId: string,
  sku: string,
  entityType: 'Product' | 'ProductVariant',
  entityId: Types.ObjectId,
  session: ClientSession,
) => {
  const value = sku.trim().toUpperCase();
  const legacy = await ProductModel.exists({
    companyId,
    sku: value,
    kind: { $ne: 'style' },
    ...(entityType === 'Product' ? { _id: { $ne: entityId } } : {}),
  }).session(session);
  const variant = await ProductVariantModel.exists({
    companyId,
    sku: value,
    ...(entityType === 'ProductVariant' ? { _id: { $ne: entityId } } : {}),
  }).session(session);
  const reserved = await SkuReservationModel.findOne({ companyId, sku: value })
    .session(session)
    .lean();
  if (
    legacy ||
    variant ||
    (reserved &&
      (reserved.entityType !== entityType || String(reserved.entityId) !== String(entityId)))
  )
    throw new AppError('El SKU ya está reservado en esta empresa', 409);
  if (!reserved)
    await SkuReservationModel.create([{ companyId, sku: value, entityType, entityId }], {
      session,
    });
  // Historical identifiers stay reserved to their original item; no destructive backfill is needed.
};
