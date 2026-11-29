import { purchaseOrdersRouter } from './purchaseOrders.js';
import { stockRouter } from './stock.js';
import { catalogRouter } from './catalog.js';
import { Router } from 'express';

import { authenticate, requireAnyPermission } from '../middlewares/auth.js';
import { operationLookups } from '../controllers/lookupController.js';
import { serveMedia } from '../controllers/imageController.js';
import { authRouter } from './auth.js';
import { branchesRouter } from './branches.js';
import { companiesRouter } from './companies.js';
import { commercialRouter } from './commercial.js';
import { coreOperationsRouter } from './coreOperations.js';
import { healthRouter } from './health.js';
import { insightsRouter } from './insights.js';
import { rolesRouter } from './roles.js';
import { usersRouter } from './users.js';

export const apiRouter = Router();

apiRouter.get(
  '/operations/lookups',
  authenticate,
  requireAnyPermission([
    'customers.read',
    'customers.create',
    'customers.update',
    'suppliers.read',
    'suppliers.create',
    'suppliers.update',
    'products.read',
    'products.create',
    'products.update',
    'inventory.read',
    'inventory.update',
    'inventory.transfer',
    'sales.read',
    'sales.create',
    'purchases.read',
    'purchases.create',
    'purchases.receive',
    'finance.read',
    'finance.create',
  ]),
  operationLookups,
);
// Archivos de fotografías con URL firmada (caducidad y firma HMAC ligadas a empresa y archivo).
apiRouter.get('/media/:companyId/:file', serveMedia);
apiRouter.use('/health', healthRouter);
apiRouter.use('/auth', authRouter);
apiRouter.use('/users', usersRouter);
apiRouter.use('/roles', rolesRouter);
apiRouter.use('/companies', companiesRouter);
apiRouter.use('/branches', branchesRouter);
apiRouter.use('/', coreOperationsRouter);
apiRouter.use('/', commercialRouter);
apiRouter.use('/', insightsRouter);

apiRouter.use('/catalog', catalogRouter);

apiRouter.use('/stock', stockRouter);

apiRouter.use('/purchase-orders', purchaseOrdersRouter);
