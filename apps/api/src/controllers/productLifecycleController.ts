// Ciclo de vida de productos: uso (qué lo referencia), archivar/reactivar y eliminación SEGURA.
// Regla: solo se elimina físicamente un producto sin historial (ventas, compras, órdenes, movimientos,
// transferencias) y sin pares en existencia. Con historial se archiva: los documentos históricos
// conservan su referencia y sus importes.
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId, type ClientSession, type Types } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { AppError, NotFoundError, ValidationError } from '../middlewares/errorHandler.js';
import { InventoryModel } from '../models/Inventory.js';
import { InventoryMovementModel } from '../models/InventoryMovement.js';
import { ProductModel } from '../models/Product.js';
import { ProductImageModel } from '../models/ProductImage.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { PurchaseModel } from '../models/Purchase.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { SaleModel } from '../models/Sale.js';
import { SkuReservationModel } from '../models/SkuReservation.js';
import { StockTransferModel } from '../models/StockTransfer.js';
import { VariantStockModel } from '../models/VariantStock.js';
import { ensureActiveCompany } from '../services/authorizationService.js';
import { writeAudit } from '../services/auditService.js';
import { removeFile } from '../services/mediaService.js';

type Kind = 'style' | 'legacy';
const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };

const findProduct = async (req: AuthRequest, kind: Kind, session?: ClientSession) => {
  const raw = String(req.params.id);
  if (!isValidObjectId(raw)) throw new ValidationError('Identificador no válido');
  const companyId = scopedCompanyId(req, req.query.companyId);
  const product = await ProductModel.findOne({
    _id: raw,
    kind: kind === 'style' ? 'style' : { $ne: 'style' },
    ...(companyId ? { companyId } : {}),
  }).session(session ?? null);
  if (!product) throw new NotFoundError(kind === 'style' ? 'Modelo' : 'Producto');
  return product;
};

/** Qué hace referencia al producto. Todo se cuenta dentro de la empresa del producto. */
export const productUsage = async (companyId: Types.ObjectId, productId: Types.ObjectId, session?: ClientSession) => {
  const scope = { companyId, productId };
  const s = session ?? null;
  const [variants, images, ventas, compras, ordenes, movimientos, transferencias, variantPairs, legacyPairs] = await Promise.all([
    ProductVariantModel.countDocuments(scope).session(s),
    ProductImageModel.countDocuments(scope).session(s),
    SaleModel.countDocuments({ companyId, 'items.productId': productId }).session(s),
    PurchaseModel.countDocuments({ companyId, 'items.productId': productId }).session(s),
    PurchaseOrderModel.countDocuments({ companyId, 'items.productId': productId }).session(s),
    InventoryMovementModel.countDocuments(scope).session(s),
    StockTransferModel.countDocuments(scope).session(s),
    VariantStockModel.aggregate<{ n: number }>([{ $match: scope }, { $group: { _id: null, n: { $sum: '$quantity' } } }]).session(s),
    InventoryModel.aggregate<{ n: number }>([{ $match: { productId } }, { $group: { _id: null, n: { $sum: '$quantity' } } }]).session(s),
  ]);
  const pares = (variantPairs[0]?.n ?? 0) + (legacyPairs[0]?.n ?? 0);
  const motivos: string[] = [];
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  if (ventas) motivos.push(plural(ventas, 'venta', 'ventas'));
  if (compras) motivos.push(plural(compras, 'compra', 'compras'));
  if (ordenes) motivos.push(plural(ordenes, 'orden de compra', 'órdenes de compra'));
  if (movimientos) motivos.push(plural(movimientos, 'movimiento de inventario', 'movimientos de inventario'));
  if (transferencias) motivos.push(plural(transferencias, 'transferencia', 'transferencias'));
  if (pares) motivos.push(plural(pares, 'unidad en existencia', 'unidades en existencia'));
  return { variantes: variants, fotografias: images, ventas, compras, ordenes, movimientos, transferencias, existencias: pares, eliminable: motivos.length === 0, motivos };
};

const usage = (kind: Kind) =>
  wrap(async (req, res) => {
    const product = await findProduct(req, kind);
    res.json({ success: true, data: await productUsage(product.companyId, product._id), message: 'Uso del producto' });
  });

const remove = (kind: Kind) =>
  wrap(async (req, res) => {
    let files: string[] = [];
    let companyId = '';
    const deleted = await mongoose.connection.transaction(async (session) => {
      const product = await findProduct(req, kind, session);
      companyId = String(product.companyId);
      await ensureActiveCompany(companyId);
      // Se vuelve a comprobar dentro de la transacción: una venta concurrente no puede quedar huérfana.
      const use = await productUsage(product.companyId, product._id, session);
      if (!use.eliminable)
        throw new AppError(`No se puede eliminar: tiene ${use.motivos.join(', ')}. Archívalo para ocultarlo sin perder el historial.`, 409);
      const variantIds = (await ProductVariantModel.find({ productId: product._id, companyId: product.companyId }).select('_id').session(session).lean()).map((v) => v._id);
      const images = await ProductImageModel.find({ productId: product._id, companyId: product.companyId }).session(session).lean();
      files = images.flatMap((i) => [i.file, i.thumbFile].filter((f): f is string => Boolean(f)));
      await VariantStockModel.deleteMany({ companyId: product.companyId, productId: product._id }, { session });
      await InventoryModel.deleteMany({ productId: product._id }, { session });
      await ProductImageModel.deleteMany({ companyId: product.companyId, productId: product._id }, { session });
      await ProductVariantModel.deleteMany({ companyId: product.companyId, productId: product._id }, { session });
      await SkuReservationModel.deleteMany({ companyId: product.companyId, entityId: { $in: [product._id, ...variantIds] } }, { session });
      await ProductModel.deleteOne({ _id: product._id }, { session });
      await writeAudit(
        {
          actorId: req.auth!.userId,
          companyId,
          action: kind === 'style' ? 'catalog.model.delete' : 'product.delete',
          entityType: 'Product',
          entityId: product._id,
          // Instantánea mínima para la bitácora: qué se eliminó y cuánto arrastró.
          metadata: { sku: product.sku, name: product.name, variantes: variantIds.length, fotografias: images.length },
        },
        session,
      );
      return { _id: String(product._id), sku: product.sku, name: product.name };
    });
    // Los archivos se borran después de confirmar la transacción (si fallara, nunca habría registros sin archivo).
    for (const f of files) await removeFile(companyId, f).catch(() => undefined);
    res.json({ success: true, data: deleted, message: `«${deleted.name}» eliminado` });
  });

export const modelUsage = usage('style');
export const deleteModel = remove('style');
export const legacyProductUsage = usage('legacy');
export const deleteLegacyProduct = remove('legacy');
