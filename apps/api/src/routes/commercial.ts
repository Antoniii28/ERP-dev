import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { validateBody } from '../middlewares/validate.js';
import * as c from '../controllers/commercialController.js';
export const commercialRouter = Router();
const id = z.string().min(1);
const money = z.coerce
  .number()
  .min(0)
  .max(1000000000)
  .refine(
    (n) => Math.abs(n * 100 - Math.round(n * 100)) < 0.000001,
    'Usa como máximo dos decimales',
  );
const quantity = z.coerce.number().int().min(1).max(1000000);
const key = z.string().regex(/^[A-Za-z0-9_-]{8,100}$/);
const item = z
  .strictObject({ productId: id.optional(), variantId: id.optional(), quantity })
  .refine(
    (v) => Boolean(v.productId) !== Boolean(v.variantId),
    'Selecciona un producto o una variante',
  );
const purchaseItem = z
  .strictObject({ productId: id.optional(), variantId: id.optional(), quantity, unitCost: money })
  .refine(
    (v) => Boolean(v.productId) !== Boolean(v.variantId),
    'Selecciona un producto o una variante',
  );
const common = { companyId: id, branchId: id, idempotencyKey: key.optional() };
const sale = z.union([
  z.strictObject({ ...common, customerId: z.string().max(24).optional(), productId: id, quantity }),
  z.strictObject({
    ...common,
    customerId: z.string().max(24).optional(),
    items: z.array(item).min(1).max(100),
    discount: money.optional(),
    paymentMethod: z.enum(['cash', 'card', 'transfer']).optional(),
  }),
]);
const purchase = z.union([
  z.strictObject({
    ...common,
    supplierId: z.string().max(24).optional(),
    productId: id,
    quantity,
    unitCost: money,
  }),
  z.strictObject({
    ...common,
    supplierId: z.string().max(24).optional(),
    items: z.array(purchaseItem).min(1).max(100),
  }),
]);
const reversal = z.strictObject({
  companyId: id,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: key,
});
const finance = z.object({
  idempotencyKey: key.optional(),
  companyId: id,
  branchId: id,
  type: z.enum(['income', 'expense']),
  category: z.string().trim().min(2).max(100),
  description: z.string().max(300).optional(),
  amount: money.refine((n) => n > 0),
});
commercialRouter.use(authenticate);
commercialRouter.get('/sales', requirePermission('sales.read'), c.listSales);
commercialRouter.post(
  '/sales',
  requirePermission('sales.create'),
  validateBody(sale),
  c.createSale,
);
commercialRouter.post(
  '/sales/:id/cancel',
  requirePermission('sales.cancel'),
  validateBody(reversal),
  c.cancelSale,
);
commercialRouter.post(
  '/sales/:id/returns',
  requirePermission('sales.return'),
  validateBody(
    reversal.extend({
      returns: z
        .array(z.strictObject({ line: z.number().int().min(0).max(99), quantity }))
        .min(1)
        .max(100),
    }),
  ),
  c.returnSale,
);
commercialRouter.get('/purchases', requirePermission('purchases.read'), c.listPurchases);
commercialRouter.post(
  '/purchases',
  requirePermission('purchases.create'),
  validateBody(purchase),
  c.createPurchase,
);
commercialRouter.post(
  '/purchases/:id/cancel',
  requirePermission('purchases.cancel'),
  validateBody(reversal),
  c.cancelPurchase,
);
commercialRouter.get('/finance', requirePermission('finance.read'), c.listFinance);
commercialRouter.post(
  '/finance',
  requirePermission('finance.create'),
  validateBody(finance),
  c.createFinanceEntry,
);
