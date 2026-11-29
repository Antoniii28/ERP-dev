import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission, requireAnyPermission } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import * as stock from '../controllers/stockController.js';
export const stockRouter = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const item = { productId: id.optional(), variantId: id.optional() };
const key = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);
const base = {
  companyId: id,
  ...item,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: key,
};
const exclusive = (value: { productId?: string; variantId?: string }) =>
  Boolean(value.productId) !== Boolean(value.variantId);
const adjustment = z
  .discriminatedUnion('mode', [
    z.strictObject({
      ...base,
      branchId: id,
      mode: z.literal('delta'),
      quantity: z
        .number()
        .int()
        .min(-1000000)
        .max(1000000)
        .refine((n) => n !== 0),
    }),
    z.strictObject({
      ...base,
      branchId: id,
      mode: z.literal('absolute'),
      quantity: z.number().int().min(0).max(1000000000),
      expectedQuantity: z.number().min(0).max(1000000000),
    }),
  ])
  .refine(exclusive, 'Selecciona un producto o una variante');
stockRouter.use(authenticate);
stockRouter.get(
  '/balances',
  requireAnyPermission([
    'inventory.read',
    'inventory.update',
    'inventory.transfer',
    'sales.create',
    'purchases.create',
  ]),
  stock.balances,
);
stockRouter.get(
  '/availability',
  requireAnyPermission([
    'inventory.read',
    'inventory.update',
    'inventory.transfer',
    'sales.create',
    'purchases.create',
    'products.read',
  ]),
  stock.availability,
);
stockRouter.get('/movements', requirePermission('inventory.read'), stock.movements);
stockRouter.post(
  '/adjustments',
  requirePermission('inventory.update'),
  validateBody(adjustment),
  stock.adjust,
);
stockRouter.post(
  '/transfers',
  requirePermission('inventory.transfer'),
  validateBody(
    z
      .strictObject({
        ...base,
        fromBranchId: id,
        toBranchId: id,
        quantity: z.number().int().min(1).max(1000000),
      })
      .refine(exclusive, 'Selecciona un producto o una variante'),
  ),
  stock.transfer,
);
