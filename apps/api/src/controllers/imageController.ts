import type { NextFunction, Request, Response } from 'express';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { isValidObjectId, Types } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { NotFoundError, ValidationError } from '../middlewares/errorHandler.js';
import { ProductModel } from '../models/Product.js';
import { ProductImageModel } from '../models/ProductImage.js';
import { writeAudit } from '../services/auditService.js';
import {
  FILE_PATTERN,
  MAX_IMAGE_BYTES,
  MAX_IMAGES_PER_MODEL,
  MAX_THUMB_BYTES,
  colorKeyOf,
  filePath,
  removeFile,
  signedUrl,
  storeFile,
  validateImage,
  verifySignature,
} from '../services/mediaService.js';

const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
const oid = (v: unknown, label = 'Identificador') => {
  if (typeof v !== 'string' || !isValidObjectId(v)) throw new ValidationError(label + ' no válido');
  return v;
};
type ImageDoc = {
  _id: unknown;
  companyId: unknown;
  productId: unknown;
  color: string | null;
  colorKey: string | null;
  file: string;
  thumbFile: string | null;
  width: number;
  height: number;
  bytes: number;
  isPrimary: boolean;
  sortOrder: number;
};
export const present = (img: ImageDoc) => ({
  _id: String(img._id),
  productId: String(img.productId),
  color: img.color,
  colorKey: img.colorKey,
  isPrimary: img.isPrimary,
  width: img.width,
  height: img.height,
  bytes: img.bytes,
  url: signedUrl(String(img.companyId), img.file),
  thumbUrl: signedUrl(String(img.companyId), img.thumbFile ?? img.file),
});

/** Fotografías por modelo para enriquecer listados (catálogo, existencias, POS) sin consultas por fila. */
export const photosFor = async (companyId: string, productIds: Array<string | Types.ObjectId>) => {
  if (!productIds.length) return new Map<string, ReturnType<typeof present>[]>();
  const images = await ProductImageModel.find({ companyId, productId: { $in: productIds.map((p) => new Types.ObjectId(String(p))) } })
    .sort({ isPrimary: -1, sortOrder: 1, createdAt: 1 })
    .lean<ImageDoc[]>();
  const map = new Map<string, ReturnType<typeof present>[]>();
  for (const img of images) {
    const key = String(img.productId);
    map.set(key, [...(map.get(key) ?? []), present(img)]);
  }
  return map;
};
/**
 * Mejor fotografía para una variante: la de su color; si no hay, una foto general (sin color);
 * si solo existen fotos de otros colores, la principal, indicando de qué color es (para no confundir al vendedor).
 */
export const photoFor = (photos: ReturnType<typeof present>[] | undefined, color?: string | null) => {
  if (!photos?.length) return null;
  const key = colorKeyOf(color);
  const exact = key ? photos.find((p) => p.colorKey === key) : undefined;
  const chosen = exact ?? photos.find((p) => !p.colorKey) ?? photos[0]!;
  return { url: chosen.thumbUrl, otherColor: !exact && chosen.colorKey && key ? chosen.color : null };
};
export const thumbFor = (photos: ReturnType<typeof present>[] | undefined, color?: string | null) => photoFor(photos, color)?.url ?? null;

const loadModel = async (req: AuthRequest, productId: unknown) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const model = await ProductModel.findOne({
    _id: oid(productId, 'Modelo'),
    ...(companyId ? { companyId } : {}),
  }).lean();
  if (!model) throw new NotFoundError('Modelo');
  return model;
};
const loadImage = async (req: AuthRequest) => {
  const companyId = scopedCompanyId(req, req.query.companyId);
  const image = await ProductImageModel.findOne({
    _id: oid(req.params.imageId, 'Imagen'),
    ...(companyId ? { companyId } : {}),
  });
  if (!image) throw new NotFoundError('Imagen');
  return image;
};
const audit = (req: AuthRequest, action: string, companyId: unknown, entityId: unknown, metadata?: Record<string, unknown>) =>
  writeAudit({ actorId: req.auth!.userId, companyId: String(companyId), action, entityType: 'ProductImage', entityId: entityId as Types.ObjectId, metadata });

export const listImages = wrap(async (req, res) => {
  const model = await loadModel(req, req.params.id);
  const images = await ProductImageModel.find({ companyId: model.companyId, productId: model._id })
    .sort({ isPrimary: -1, sortOrder: 1, createdAt: 1 })
    .lean<ImageDoc[]>();
  res.json({ success: true, data: images.map(present), message: 'Fotografías obtenidas' });
});

export const uploadImage = wrap(async (req, res) => {
  const model = await loadModel(req, req.params.id);
  const info = validateImage(req.body, MAX_IMAGE_BYTES);
  const count = await ProductImageModel.countDocuments({ companyId: model.companyId, productId: model._id });
  if (count >= MAX_IMAGES_PER_MODEL) throw new ValidationError(`Máximo ${MAX_IMAGES_PER_MODEL} fotografías por modelo`);
  const color = typeof req.query.color === 'string' && req.query.color.trim() ? req.query.color.trim().slice(0, 60) : null;
  const companyId = String(model.companyId);
  const file = await storeFile(companyId, req.body as Buffer, info.ext);
  try {
    const makePrimary = req.query.primary === '1' || count === 0;
    if (makePrimary) await ProductImageModel.updateMany({ companyId: model.companyId, productId: model._id }, { $set: { isPrimary: false } });
    const image = await ProductImageModel.create({
      companyId: model.companyId,
      productId: model._id,
      color,
      colorKey: colorKeyOf(color),
      file,
      mime: info.mime,
      bytes: info.bytes,
      width: info.width,
      height: info.height,
      isPrimary: makePrimary,
      sortOrder: count,
      createdBy: req.auth!.userId,
    });
    await audit(req, 'catalog.image.upload', companyId, image._id, { productId: String(model._id), bytes: info.bytes });
    res.status(201).json({ success: true, data: present(image.toObject() as ImageDoc), message: 'Fotografía agregada' });
  } catch (e) {
    await removeFile(companyId, file);
    throw e;
  }
});

/** Miniatura generada por el cliente (web o Android) para cargas rápidas en listas. */
export const uploadThumbnail = wrap(async (req, res) => {
  const image = await loadImage(req);
  const info = validateImage(req.body, MAX_THUMB_BYTES);
  if (info.width > 800 || info.height > 800) throw new ValidationError('La miniatura excede 800 px');
  const companyId = String(image.companyId);
  const previous = image.thumbFile;
  image.thumbFile = await storeFile(companyId, req.body as Buffer, info.ext, true);
  await image.save();
  await removeFile(companyId, previous);
  res.json({ success: true, data: present(image.toObject() as ImageDoc), message: 'Miniatura guardada' });
});

/** Reemplaza el archivo conservando color, orden y principal. */
export const replaceImage = wrap(async (req, res) => {
  const image = await loadImage(req);
  const info = validateImage(req.body, MAX_IMAGE_BYTES);
  const companyId = String(image.companyId);
  const old = [image.file, image.thumbFile];
  image.file = await storeFile(companyId, req.body as Buffer, info.ext);
  Object.assign(image, { thumbFile: null, mime: info.mime, bytes: info.bytes, width: info.width, height: info.height });
  await image.save();
  for (const f of old) await removeFile(companyId, f);
  await audit(req, 'catalog.image.replace', companyId, image._id);
  res.json({ success: true, data: present(image.toObject() as ImageDoc), message: 'Fotografía reemplazada' });
});

export const updateImage = wrap(async (req, res) => {
  const image = await loadImage(req);
  const body = (req.body ?? {}) as { color?: unknown; isPrimary?: unknown };
  if (body.color !== undefined) {
    if (body.color !== null && (typeof body.color !== 'string' || body.color.length > 60)) throw new ValidationError('Color no válido');
    image.color = (body.color as string | null)?.trim() || null;
    image.colorKey = colorKeyOf(image.color);
  }
  if (body.isPrimary === true) {
    await ProductImageModel.updateMany({ companyId: image.companyId, productId: image.productId }, { $set: { isPrimary: false } });
    image.isPrimary = true;
  }
  await image.save();
  await audit(req, 'catalog.image.update', image.companyId, image._id, { fields: Object.keys(body) });
  res.json({ success: true, data: present(image.toObject() as ImageDoc), message: 'Fotografía actualizada' });
});

/** Elimina solo la fotografía (registro y archivos). Nunca toca el modelo ni sus variantes. */
export const deleteImage = wrap(async (req, res) => {
  const image = await loadImage(req);
  const companyId = String(image.companyId);
  await image.deleteOne();
  for (const f of [image.file, image.thumbFile]) await removeFile(companyId, f);
  if (image.isPrimary) {
    const next = await ProductImageModel.findOne({ companyId: image.companyId, productId: image.productId }).sort({ sortOrder: 1, createdAt: 1 });
    if (next) {
      next.isPrimary = true;
      await next.save();
    }
  }
  await audit(req, 'catalog.image.delete', companyId, image._id);
  res.json({ success: true, data: { _id: String(image._id) }, message: 'Fotografía eliminada' });
});

/** Entrega de archivos con URL firmada (sin token de sesión en la URL). */
export const serveMedia = async (req: Request, res: Response) => {
  const { companyId, file } = req.params as { companyId: string; file: string };
  if (!/^[a-f0-9]{24}$/i.test(companyId) || !FILE_PATTERN.test(file) || !verifySignature(companyId, file, req.query.exp, req.query.sig)) {
    res.status(404).json({ success: false, message: 'Imagen no disponible' });
    return;
  }
  try {
    const path = filePath(companyId, file);
    const info = await stat(path);
    const ext = file.split('.').pop();
    res.setHeader('Content-Type', ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg');
    res.setHeader('Content-Length', String(info.size));
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; sandbox");
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    createReadStream(path).pipe(res);
  } catch {
    res.status(404).json({ success: false, message: 'Imagen no disponible' });
  }
};
