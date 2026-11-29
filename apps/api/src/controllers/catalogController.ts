import { reserveSku } from '../services/catalogService.js';
import type { NextFunction, Response } from 'express';
import mongoose, { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError, NotFoundError } from '../middlewares/errorHandler.js';
import { ProductModel } from '../models/Product.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { ensureActiveCompany } from '../services/authorizationService.js';
import { writeAudit } from '../services/auditService.js';
import { photosFor } from './imageController.js';

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
const querySchema = z.object({
  companyId: z.string().optional(),
  productId: z.string().optional(),
  q: z.string().trim().max(80).optional(),
  brand: z.string().trim().max(80).optional(),
  category: z.string().trim().max(80).optional(),
  active: z.enum(['true', 'false', 'all']).default('true'),
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});
const literal = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const options = (req: AuthRequest) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) throw new ValidationError('Filtros inválidos');
  const query = parsed.data,
    companyId = scopedCompanyId(req, query.companyId);
  if (companyId && !isValidObjectId(companyId)) throw new ValidationError('Empresa no válida');
  const filter: Record<string, unknown> = companyId ? { companyId } : {};
  if (query.active !== 'all') filter.isActive = query.active === 'true';
  return { query, filter };
};
const id = (value: unknown) => {
  const result = String(value);
  if (!isValidObjectId(result)) throw new ValidationError('Identificador no válido');
  return result;
};
export const listModels = wrap(async (req, res) => {
  const { query, filter } = options(req);
  filter.kind = 'style';
  if (query.q)
    filter.$or = ['name', 'sku', 'brand', 'model'].map((key) => ({
      [key]: { $regex: literal(query.q!), $options: 'i' },
    }));
  for (const key of ['brand', 'category'] as const)
    if (query[key]) filter[key] = { $regex: '^' + literal(query[key]) + '$', $options: 'i' };
  const [items, total] = await Promise.all([
    ProductModel.find(filter)
      .sort({ name: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    ProductModel.countDocuments(filter),
  ]);
  // Fotografías (URL firmadas) por modelo; el campo histórico imageUrls se conserva.
  const byCompany = new Map<string, typeof items>();
  for (const m of items) byCompany.set(String(m.companyId), [...(byCompany.get(String(m.companyId)) ?? []), m]);
  const photos = new Map<string, Awaited<ReturnType<typeof photosFor>> extends Map<string, infer V> ? V : never>();
  for (const [cid, models] of byCompany) for (const [k, v] of await photosFor(cid, models.map((m) => m._id))) photos.set(k, v);
  res.json({
    success: true,
    data: {
      items: items.map((m) => ({ ...m, images: photos.get(String(m._id)) ?? [], coverUrl: photos.get(String(m._id))?.[0]?.thumbUrl ?? null })),
      total,
      page: query.page,
      limit: query.limit,
    },
    message: 'Modelos obtenidos',
  });
});
export const createModel = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  await ensureActiveCompany(companyId);
  const model = await mongoose.connection.transaction(async (session) => {
    const [item] = await ProductModel.create(
      [{ ...req.body, companyId, kind: 'style', sku: req.body.sku.toUpperCase() }],
      { session },
    );
    if (!item) throw new Error('No se pudo crear el modelo');
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'catalog.model.create',
        entityType: 'Product',
        entityId: item._id,
      },
      session,
    );
    return item;
  });
  res.status(201).json({ success: true, data: model, message: 'Modelo creado' });
});
export const updateModel = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const model = await ProductModel.findOne({
      _id: id(req.params.id),
      kind: 'style',
      ...(companyId ? { companyId } : {}),
    }).session(session);
    if (!model) throw new NotFoundError('Modelo');
    await ensureActiveCompany(String(model.companyId));
    model.set(req.body);
    await model.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId: String(model.companyId),
        action: 'catalog.model.update',
        entityType: 'Product',
        entityId: model._id,
        metadata: { fields: Object.keys(req.body) },
      },
      session,
    );
    return model;
  });
  res.json({ success: true, data: item, message: 'Modelo actualizado' });
});
export const listVariants = wrap(async (req, res) => {
  const { query, filter } = options(req);
  if (query.productId) filter.productId = id(query.productId);
  if (query.q)
    filter.$or = ['sku', 'barcode', 'color', 'size'].map((key) => ({
      [key]: { $regex: literal(query.q!), $options: 'i' },
    }));
  if (query.brand || query.category) {
    const parents: Record<string, unknown> = filter.companyId
      ? { companyId: filter.companyId }
      : {};
    for (const key of ['brand', 'category'] as const)
      if (query[key]) parents[key] = { $regex: '^' + literal(query[key]) + '$', $options: 'i' };
    const models = await ProductModel.find(parents).select('_id').lean();
    filter.productId = query.productId
      ? { $in: models.filter((p) => String(p._id) === query.productId).map((p) => p._id) }
      : { $in: models.map((p) => p._id) };
  }
  const [items, total] = await Promise.all([
    ProductVariantModel.find(filter)
      .populate('productId', 'name sku companyId brand model category imageUrls isActive')
      .sort({ sku: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    ProductVariantModel.countDocuments(filter),
  ]);
  res.json({
    success: true,
    data: { items, total, page: query.page, limit: query.limit },
    message: 'Variantes obtenidas',
  });
});
export const createVariant = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.body.companyId)!;
  await ensureActiveCompany(companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const parent = await ProductModel.findOne({
      _id: id(req.body.productId),
      companyId,
      kind: 'style',
      isActive: true,
    }).session(session);
    if (!parent) throw new ValidationError('Modelo no válido o inactivo');
    const variant = new ProductVariantModel({
      ...req.body,
      companyId,
      colorKey: req.body.color.toLocaleUpperCase('es-MX'),
    });
    await reserveSku(companyId, variant.sku, 'ProductVariant', variant._id, session);
    await variant.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId,
        action: 'catalog.variant.create',
        entityType: 'ProductVariant',
        entityId: variant._id,
      },
      session,
    );
    return variant;
  });
  res.status(201).json({ success: true, data: item, message: 'Variante creada' });
});
export const updateVariant = wrap(async (req, res) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const item = await mongoose.connection.transaction(async (session) => {
    const variant = await ProductVariantModel.findOne({
      _id: id(req.params.id),
      ...(companyId ? { companyId } : {}),
    }).session(session);
    if (!variant) throw new NotFoundError('Variante');
    await ensureActiveCompany(String(variant.companyId));
    variant.set({
      ...req.body,
      ...(req.body.color !== undefined
        ? { colorKey: req.body.color.toLocaleUpperCase('es-MX') }
        : {}),
    });
    await reserveSku(
      String(variant.companyId),
      variant.sku,
      'ProductVariant',
      variant._id,
      session,
    );
    await variant.save({ session });
    await writeAudit(
      {
        actorId: req.auth!.userId,
        companyId: String(variant.companyId),
        action: 'catalog.variant.update',
        entityType: 'ProductVariant',
        entityId: variant._id,
        metadata: { fields: Object.keys(req.body) },
      },
      session,
    );
    return variant;
  });
  res.json({ success: true, data: item, message: 'Variante actualizada' });
});
