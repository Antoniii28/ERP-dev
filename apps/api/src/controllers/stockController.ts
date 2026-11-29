import type { Response, NextFunction } from 'express';
import { type AuthRequest, scopedCompanyId } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { InventoryMovementModel } from '../models/InventoryMovement.js';
import { StockTransferModel } from '../models/StockTransfer.js';
import { ProductModel } from '../models/Product.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { InventoryModel } from '../models/Inventory.js';
import { VariantStockModel } from '../models/VariantStock.js';
import { BranchModel } from '../models/Branch.js';
import { photoFor, photosFor } from './imageController.js';
import { executeOperation } from '../services/operationService.js';
import { writeAudit } from '../services/auditService.js';
import {
  resolveItem,
  validateBranch,
  validId,
  moveStock,
  setStock,
  newReference,
} from '../services/stockService.js';

const context = (req: AuthRequest, source: Record<string, unknown>) => {
  const companyId = scopedCompanyId(req, source.companyId);
  if (!companyId) throw new ValidationError('Selecciona una empresa');
  return { companyId: validId(companyId), branchId: validId(source.branchId) };
};
export const adjust = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { companyId, branchId } = context(req, req.body);
    const result = await executeOperation(
      {
        companyId,
        actorId: req.auth!.userId,
        kind: 'stock.adjust',
        key: req.body.idempotencyKey,
        payload: req.body,
      },
      async (session) => {
        await validateBranch(companyId, branchId, session);
        const item = await resolveItem(companyId, req.body, session);
        const input = {
          companyId,
          branchId,
          item,
          actorId: req.auth!.userId,
          type: 'adjustment' as const,
          reason: req.body.reason,
          referenceType: 'StockAdjustment',
          referenceId: newReference(),
        };
        const movement =
          req.body.mode === 'absolute'
            ? await setStock(input, req.body.quantity, req.body.expectedQuantity, session)
            : await moveStock(input, req.body.quantity, session);
        await writeAudit(
          {
            actorId: req.auth!.userId,
            companyId,
            action: 'inventory.adjust',
            entityType: 'InventoryMovement',
            entityId: movement._id,
            metadata: { before: movement.before, after: movement.after, reason: req.body.reason },
          },
          session,
        );
        return movement._id;
      },
    );
    res
      .status(result.replayed ? 200 : 201)
      .json({
        success: true,
        data: await InventoryMovementModel.findOne({ _id: result.id, companyId }).lean(),
        replayed: result.replayed,
      });
  } catch (error) {
    next(error);
  }
};
export const transfer = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { companyId, branchId } = context(req, { ...req.body, branchId: req.body.fromBranchId });
    const toBranchId = validId(req.body.toBranchId);
    if (branchId === toBranchId) throw new ValidationError('Selecciona dos sucursales distintas');
    const result = await executeOperation(
      {
        companyId,
        actorId: req.auth!.userId,
        kind: 'stock.transfer',
        key: req.body.idempotencyKey,
        payload: req.body,
      },
      async (session) => {
        await validateBranch(companyId, branchId, session);
        await validateBranch(companyId, toBranchId, session);
        const item = await resolveItem(companyId, req.body, session);
        const [document] = await StockTransferModel.create(
          [
            {
              companyId,
              fromBranchId: branchId,
              toBranchId,
              productId: item.productId,
              variantId: item.variantId,
              actorId: req.auth!.userId,
              quantity: req.body.quantity,
              reason: req.body.reason,
              sku: item.sku,
            },
          ],
          { session },
        );
        if (!document) throw new Error('No se pudo registrar la transferencia');
        const base = {
          companyId,
          item,
          actorId: req.auth!.userId,
          reason: req.body.reason,
          referenceType: 'StockTransfer',
          referenceId: document._id,
        };
        await moveStock({ ...base, branchId, type: 'transfer_out' }, -req.body.quantity, session);
        await moveStock(
          { ...base, branchId: toBranchId, type: 'transfer_in' },
          req.body.quantity,
          session,
        );
        await writeAudit(
          {
            actorId: req.auth!.userId,
            companyId,
            action: 'inventory.transfer',
            entityType: 'StockTransfer',
            entityId: document._id,
            metadata: { fromBranchId: branchId, toBranchId, quantity: req.body.quantity },
          },
          session,
        );
        return document._id;
      },
    );
    res
      .status(result.replayed ? 200 : 201)
      .json({
        success: true,
        data: await StockTransferModel.findOne({ _id: result.id, companyId }).lean(),
        replayed: result.replayed,
      });
  } catch (error) {
    next(error);
  }
};
const paging = (req: AuthRequest) => {
  const page = Number(req.query.page ?? 1),
    limit = Number(req.query.limit ?? 50);
  if (
    !Number.isSafeInteger(page) ||
    page < 1 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  )
    throw new ValidationError('Paginación no válida');
  return { page, limit };
};
export const movements = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { companyId, branchId } = context(req, req.query);
    await validateBranch(companyId, branchId, undefined, false);
    const { page, limit } = paging(req);
    const filter = { companyId, branchId };
    const [items, total] = await Promise.all([
      InventoryMovementModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .populate('actorId', 'username')
        .lean(),
      InventoryMovementModel.countDocuments(filter),
    ]);
    res.json({ success: true, data: { items, total, page, limit } });
  } catch (error) {
    next(error);
  }
};
export const balances = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { companyId, branchId } = context(req, req.query);
    await validateBranch(companyId, branchId, undefined, false);
    const { page, limit } = paging(req);
    const q = String(req.query.q ?? '')
      .trim()
      .toLocaleLowerCase();
    if (q.length > 100) throw new ValidationError('Búsqueda demasiado larga');
    // Include inactive catalog entries and persisted orphan balances; no stock disappears from a count.
    const [products, variants, legacy, variantStock] = await Promise.all([
      ProductModel.find({ companyId }).lean(),
      ProductVariantModel.find({ companyId }).lean(),
      InventoryModel.find({ companyId, branchId }).lean(),
      VariantStockModel.find({ companyId, branchId }).lean(),
    ]);
    const parents = new Map(products.map((p) => [String(p._id), p]));
    const photos = await photosFor(String(companyId), products.filter((p) => p.kind === 'style').map((p) => p._id));
    const lp = new Map(legacy.map((p) => [String(p.productId), p.quantity]));
    const vp = new Map(variantStock.map((p) => [String(p.variantId), p.quantity]));
    const canCost = req.auth!.permissions.some((p) => p === '*' || p === 'purchases.create');
    const rows: Array<Record<string, unknown>> = [];
    for (const product of products.filter((p) => p.kind !== 'style')) {
      rows.push({
        productId: String(product._id),
        sku: product.sku,
        label: product.name,
        isActive: product.isActive,
        price: product.price,
        ...(canCost ? { cost: product.cost } : {}),
        quantity: lp.get(String(product._id)) ?? 0,
        minStock: product.minStock,
      });
      lp.delete(String(product._id));
    }
    for (const variant of variants) {
      const parent = parents.get(String(variant.productId));
      rows.push({
        productId: String(variant.productId),
        variantId: String(variant._id),
        sku: variant.sku,
        label:
          (parent?.name ?? 'Modelo no disponible') +
          ' · ' +
          variant.sizeSystem +
          ' ' +
          variant.size +
          ' · ' +
          variant.color,
        barcode: variant.barcode,
        productName: parent?.name ?? null,
        brand: parent?.brand ?? '',
        model: parent?.model ?? '',
        category: parent?.category ?? '',
        ...(() => {
          const photo = photoFor(photos.get(String(variant.productId)), variant.color);
          return { imageUrl: photo?.url ?? variant.imageUrl ?? parent?.imageUrls?.[0] ?? null, imageOtherColor: photo?.otherColor ?? null };
        })(),
        sizeSystem: variant.sizeSystem,
        size: variant.size,
        color: variant.color,
        price: variant.price,
        ...(canCost ? { cost: variant.cost } : {}),
        isActive: Boolean(parent?.isActive && variant.isActive),
        quantity: vp.get(String(variant._id)) ?? 0,
        minStock: variant.minStock,
      });
      vp.delete(String(variant._id));
    }
    for (const [productId, quantity] of lp)
      rows.push({
        productId,
        sku: 'SIN-CATALOGO',
        label: 'Producto no disponible',
        isActive: false,
        quantity,
        minStock: 0,
      });
    for (const [variantId, quantity] of vp)
      rows.push({
        variantId,
        sku: 'SIN-CATALOGO',
        label: 'Variante no disponible',
        isActive: false,
        quantity,
        minStock: 0,
      });
    const filtered = rows
      .filter(
        (row) =>
          !q ||
          [row.sku, row.label, row.barcode, row.brand, row.model, row.category].some((v) =>
            String(v ?? '')
              .toLocaleLowerCase()
              .includes(q),
          ),
      )
      .sort((a, b) => String(a.sku).localeCompare(String(b.sku)));
    res.json({
      success: true,
      data: {
        items: filtered.slice((page - 1) * limit, page * limit),
        total: filtered.length,
        page,
        limit,
      },
    });
  } catch (error) {
    next(error);
  }
};

/** Disponibilidad de un modelo por talla, color y sucursal (consulta; sin costos). */
export const availability = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = scopedCompanyId(req, req.query.companyId);
    if (!companyId) throw new ValidationError('Selecciona una empresa');
    const company = validId(companyId),
      productId = validId(req.query.productId);
    const product = await ProductModel.findOne({ _id: productId, companyId: company }).lean();
    if (!product) throw new ValidationError('Modelo no válido');
    const [variants, branches] = await Promise.all([
      ProductVariantModel.find({ companyId: company, productId }).lean(),
      BranchModel.find({ companyId: company, isActive: true }).select('name code').sort({ name: 1 }).lean(),
    ]);
    const balances = await VariantStockModel.find({
      companyId: company,
      variantId: { $in: variants.map((v) => v._id) },
    }).lean();
    const qty = new Map(balances.map((b) => [String(b.variantId) + ':' + String(b.branchId), b.quantity]));
    const productPhotos = (await photosFor(String(company), [product._id])).get(String(product._id)) ?? [];
    res.json({
      success: true,
      data: {
        product: {
          _id: String(product._id),
          name: product.name,
          brand: product.brand,
          model: product.model,
          category: product.category,
          sku: product.sku,
          imageUrl: productPhotos[0]?.url ?? product.imageUrls?.[0] ?? null,
          isActive: product.isActive,
        },
        images: productPhotos,
        branches: branches.map((b) => ({ _id: String(b._id), name: b.name, code: b.code })),
        variants: variants.map((v) => ({
          variantId: String(v._id),
          sku: v.sku,
          size: v.size,
          sizeSystem: v.sizeSystem,
          color: v.color,
          price: v.price,
          minStock: v.minStock,
          isActive: Boolean(product.isActive && v.isActive),
          byBranch: Object.fromEntries(
            branches.map((b) => [String(b._id), qty.get(String(v._id) + ':' + String(b._id)) ?? 0]),
          ),
        })),
      },
    });
  } catch (error) {
    next(error);
  }
};
