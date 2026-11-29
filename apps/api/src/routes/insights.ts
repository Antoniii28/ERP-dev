import { reportLookups } from '../controllers/lookupController.js';
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requirePermission } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import * as c from '../controllers/insightsController.js';
export const insightsRouter = Router();
const validate =
  (s: z.ZodType) =>
  (
    req: import('express').Request,
    _res: import('express').Response,
    next: import('express').NextFunction,
  ) => {
    const r = s.safeParse(req.body);
    if (!r.success)
      return next(new ValidationError(r.error.issues[0]?.message ?? 'Datos inválidos'));
    req.body = r.data;
    next();
  };
const crm = z.object({
  companyId: z.string().min(1),
  customerId: z.string().min(1),
  type: z.enum(['note', 'call', 'email', 'meeting', 'follow_up']).default('note'),
  subject: z.string().min(2),
  notes: z.string().max(1000).optional(),
  status: z.enum(['open', 'done']).default('open'),
  nextActionAt: z.string().datetime().optional().nullable(),
});
insightsRouter.get(
  '/dashboard/summary',
  authenticate,
  requirePermission('reports.read'),
  c.dashboard,
);
insightsRouter.get(
  '/dashboard/overview',
  authenticate,
  requirePermission('reports.read'),
  c.overview,
);
insightsRouter.get('/reports/summary', authenticate, requirePermission('reports.read'), c.report);
insightsRouter.get(
  '/reports/summary/pdf',
  authenticate,
  requirePermission('reports.read'),
  c.reportPdf,
);
insightsRouter.get('/crm/lookups', authenticate, requirePermission('crm.read'), c.crmLookups);
insightsRouter.get('/crm/interactions', authenticate, requirePermission('crm.read'), c.crmList);
insightsRouter.post(
  '/crm/interactions',
  authenticate,
  requirePermission('crm.create'),
  validate(crm),
  c.crmCreate,
);
insightsRouter.patch(
  '/crm/interactions/:id',
  authenticate,
  requirePermission('crm.update'),
  validate(z.object({ status: z.enum(['open', 'done']) })),
  c.crmUpdate,
);
insightsRouter.get(
  '/insights/recommendations',
  authenticate,
  requirePermission('reports.read'),
  c.recommendations,
);

insightsRouter.get(
  '/reports/lookups',
  authenticate,
  requirePermission('reports.read'),
  reportLookups,
);
