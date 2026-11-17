import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireAnyPermission, requirePermission } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import * as order from '../controllers/purchaseOrderController.js';
export const purchaseOrdersRouter = Router();
const id = z.string().regex(/^[a-f\d]{24}$/i);
const quantity = z.number().int().min(1).max(1000000);
const key = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);
const money = z
  .number()
  .min(0)
  .max(1000000000)
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001);
const item = z
  .strictObject({ productId: id.optional(), variantId: id.optional(), quantity, unitCost: money })
  .refine((v) => Boolean(v.productId) !== Boolean(v.variantId));
const reversal = z.strictObject({
  companyId: id,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: key,
});
purchaseOrdersRouter.use(authenticate);
purchaseOrdersRouter.get(
  '/',
  requireAnyPermission(['purchases.read', 'purchases.create', 'purchases.receive']),
  order.list,
);
purchaseOrdersRouter.post(
  '/',
  requirePermission('purchases.create'),
  validateBody(
    z.strictObject({
      companyId: id,
      branchId: id,
      supplierId: z.union([id, z.literal('')]).optional(),
      items: z.array(item).min(1).max(100),
      note: z.string().trim().max(500).optional(),
      idempotencyKey: key,
    }),
  ),
  order.create,
);
purchaseOrdersRouter.post(
  '/:id/receive',
  requirePermission('purchases.receive'),
  validateBody(
    reversal.extend({
      lines: z
        .array(z.strictObject({ line: z.number().int().min(0).max(99), quantity }))
        .min(1)
        .max(100),
    }),
  ),
  order.receive,
);
purchaseOrdersRouter.post(
  '/:id/cancel',
  requirePermission('purchases.cancel'),
  validateBody(reversal),
  order.cancel,
);
