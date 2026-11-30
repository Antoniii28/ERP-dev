import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission, requireAnyPermission } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import * as catalog from '../controllers/catalogController.js';
import * as images from '../controllers/imageController.js';
import * as lifecycle from '../controllers/productLifecycleController.js';
import express from 'express';

export const catalogRouter = Router();
const money = z
  .number()
  .min(0)
  .max(1000000000)
  .refine(
    (value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.000001,
    'Usa como máximo dos decimales',
  );
const image = z
  .url()
  .max(2048)
  .refine((value) => /^https?:\/\//i.test(value), 'La foto debe usar HTTP o HTTPS');
const text = (max: number) => z.string().trim().max(max);
const style = z.strictObject({
  companyId: z.string().min(1),
  sku: text(50).min(1),
  name: text(160).min(2),
  brand: text(80).min(1),
  model: text(100).min(1),
  category: text(80).min(1),
  description: text(500).optional(),
  imageUrls: z.array(image).max(8).optional(),
});
const variant = z.strictObject({
  companyId: z.string().min(1),
  productId: z.string().min(1),
  sku: text(50).min(1),
  barcode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9._-]{3,64}$/)
    .nullable()
    .optional(),
  sizeSystem: z.enum(['MX', 'EU', 'US', 'UK', 'CM']),
  size: z
    .string()
    .trim()
    .regex(/^\d{1,2}(\.\d{1,2})?([CY])?$/i)
    .transform((value) => {
      const match = value.toUpperCase().match(/^([\d.]+)([CY]?)$/)!;
      return String(Number(match[1])) + match[2];
    })
    .refine((value) => {
      const numeric = Number.parseFloat(value);
      return numeric > 0 && numeric <= 60;
    }, 'Talla fuera de rango'),
  color: text(60)
    .min(1)
    .transform((value) => value.normalize('NFKC').replace(/\s+/g, ' ')),
  price: money,
  cost: money.optional(),
  minStock: z.coerce.number().int().min(0).max(1000000).optional(),
  imageUrl: image.nullable().optional(),
});
catalogRouter.use(authenticate);
catalogRouter.get(
  '/models',
  requireAnyPermission(['products.read', 'products.create', 'products.update']),
  catalog.listModels,
);
catalogRouter.post(
  '/models',
  requirePermission('products.create'),
  validateBody(style),
  catalog.createModel,
);
catalogRouter.patch(
  '/models/:id',
  requirePermission('products.update'),
  validateBody(
    style.omit({ companyId: true }).partial().extend({ isActive: z.boolean().optional() }),
  ),
  catalog.updateModel,
);
catalogRouter.get('/variants', requirePermission('products.read'), catalog.listVariants);
catalogRouter.post(
  '/variants',
  requirePermission('products.create'),
  validateBody(variant),
  catalog.createVariant,
);
catalogRouter.patch(
  '/variants/:id',
  requirePermission('products.update'),
  validateBody(
    variant
      .omit({ companyId: true, productId: true })
      .partial()
      .extend({ isActive: z.boolean().optional() }),
  ),
  catalog.updateVariant,
);
// Fotografías del modelo: el cuerpo es el archivo binario; el servidor valida su contenido real.
const rawImage = (limit: string) => express.raw({ type: () => true, limit });
catalogRouter.get('/models/:id/images', requireAnyPermission(['products.read', 'products.create', 'products.update']), images.listImages);
catalogRouter.post('/models/:id/images', requireAnyPermission(['products.create', 'products.update']), rawImage('5mb'), images.uploadImage);
catalogRouter.post('/images/:imageId/thumbnail', requireAnyPermission(['products.create', 'products.update']), rawImage('600kb'), images.uploadThumbnail);
catalogRouter.put('/images/:imageId', requirePermission('products.update'), rawImage('5mb'), images.replaceImage);
catalogRouter.patch('/images/:imageId', requirePermission('products.update'), images.updateImage);
catalogRouter.delete('/images/:imageId', requirePermission('products.update'), images.deleteImage);
// Eliminación segura: solo sin historial ni existencias (si no, se archiva con PATCH isActive=false).
catalogRouter.get('/models/:id/usage', requireAnyPermission(['products.read', 'products.update', 'products.delete']), lifecycle.modelUsage);
catalogRouter.delete('/models/:id', requirePermission('products.delete'), lifecycle.deleteModel);
