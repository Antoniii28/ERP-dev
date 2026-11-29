import { CompanyModel } from '../models/Company.js';
import { Types } from 'mongoose';
import type { AuthRequest } from '../middlewares/auth.js';
import { scopedCompanyId } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { validId, validateBranch } from './stockService.js';
import { SaleModel } from '../models/Sale.js';
import { PurchaseModel } from '../models/Purchase.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { BranchModel } from '../models/Branch.js';
import { inventorySummary } from './inventorySummaryService.js';
import { DEFAULT_TIMEZONE, addDays, isValidTimezone, zonedDayStart } from './timeService.js';
const rounded = (value: number) => Math.round(value * 100) / 100;
const date = (value: unknown, label: string) => {
  if (value === undefined || value === '') return undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new ValidationError(label + ' debe usar AAAA-MM-DD');
  const parsed = new Date(value + 'T00:00:00.000Z');
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value)
    throw new ValidationError(label + ' no válida');
  return parsed;
};
export const reportScope = async (req: AuthRequest) => {
  const id = scopedCompanyId(req, req.query.companyId),
    companyId = id ? validId(id) : undefined;
  const branchId = req.query.branchId ? validId(req.query.branchId) : undefined;
  if (branchId) {
    if (!companyId) throw new ValidationError('Selecciona una empresa para filtrar sucursal');
    await validateBranch(companyId, branchId, undefined, false);
  }
  const from = date(req.query.from, 'Fecha inicial'),
    to = date(req.query.to, 'Fecha final');
  if (from && to && from > to) throw new ValidationError('El intervalo de fechas no es válido');
  // Los días del filtro son días LOCALES del negocio (zona de la empresa), no días UTC.
  const company = companyId ? await CompanyModel.findById(companyId).select('timezone').lean<{ timezone?: string }>() : null;
  const timezone = isValidTimezone(company?.timezone) ? company!.timezone! : DEFAULT_TIMEZONE;
  const start = from ? zonedDayStart(from.toISOString().slice(0, 10), timezone) : undefined;
  const until = to ? zonedDayStart(addDays(to.toISOString().slice(0, 10), 1), timezone) : undefined;
  const filter = {
    ...(companyId ? { companyId: new Types.ObjectId(companyId) } : {}),
    ...(branchId ? { branchId: new Types.ObjectId(branchId) } : {}),
    ...(from || until
      ? { createdAt: { ...(start ? { $gte: start } : {}), ...(until ? { $lt: until } : {}) } }
      : {}),
  };
  return { companyId, branchId, from, to, start, until, timezone, filter };
};
type Total = { _id: null; total: number };
type BranchTotal = { _id: Types.ObjectId; total: number; count: number };
type Cash = { _id: { branchId: Types.ObjectId; type: string }; total: number };
type Top = {
  _id: { productId: Types.ObjectId; variantId: Types.ObjectId | null };
  sku: string;
  label: string;
  quantity: number;
  netCents: number;
};
export const businessReport = async (req: AuthRequest) => {
  const scope = await reportScope(req),
    filter = scope.filter;
  const netSale = { $subtract: ['$total', { $ifNull: ['$refundedTotal', 0] }] };
  const [
    sales,
    purchases,
    finance,
    salesAgg,
    purchasesAgg,
    cash,
    branchSales,
    branchPurchases,
    topProducts,
    branches,
    stock,
  ] = await Promise.all([
    SaleModel.find(filter)
      .populate('branchId', 'name')
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    PurchaseModel.find(filter)
      .populate('branchId', 'name')
      .sort({ createdAt: -1, _id: -1 })
      .limit(50)
      .lean(),
    FinanceEntryModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(100).lean(),
    SaleModel.aggregate<Total>([
      { $match: { ...filter, status: 'completed' } },
      { $group: { _id: null, total: { $sum: netSale } } },
    ]),
    PurchaseModel.aggregate<Total>([
      { $match: { ...filter, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    FinanceEntryModel.aggregate<Cash>([
      { $match: filter },
      { $group: { _id: { branchId: '$branchId', type: '$type' }, total: { $sum: '$amount' } } },
    ]),
    SaleModel.aggregate<BranchTotal>([
      { $match: { ...filter, status: 'completed' } },
      { $group: { _id: '$branchId', total: { $sum: netSale }, count: { $sum: 1 } } },
    ]),
    PurchaseModel.aggregate<BranchTotal>([
      { $match: { ...filter, status: 'completed' } },
      { $group: { _id: '$branchId', total: { $sum: '$total' }, count: { $sum: 1 } } },
    ]),
    SaleModel.aggregate<Top>([
      { $match: { ...filter, status: 'completed' } },
      { $unwind: '$items' },
      {
        $set: {
          remaining: {
            $subtract: ['$items.quantity', { $ifNull: ['$items.returnedQuantity', 0] }],
          },
          lineCents: {
            $round: [
              { $multiply: [{ $ifNull: ['$items.netSubtotal', '$items.subtotal'] }, 100] },
              0,
            ],
          },
        },
      },
      {
        $set: {
          remainingCents: {
            $subtract: [
              '$lineCents',
              {
                $floor: {
                  $add: [
                    {
                      $divide: [
                        { $multiply: ['$lineCents', { $ifNull: ['$items.returnedQuantity', 0] }] },
                        '$items.quantity',
                      ],
                    },
                    0.5,
                  ],
                },
              },
            ],
          },
        },
      },
      {
        $group: {
          _id: {
            productId: '$items.productId',
            variantId: { $ifNull: ['$items.variantId', null] },
          },
          sku: { $last: { $ifNull: ['$items.sku', 'Sin snapshot histórico'] } },
          label: { $last: { $ifNull: ['$items.label', 'Producto histórico'] } },
          quantity: { $sum: '$remaining' },
          netCents: { $sum: '$remainingCents' },
        },
      },
      { $match: { quantity: { $gt: 0 } } },
      { $sort: { netCents: -1, '_id.productId': 1, '_id.variantId': 1 } },
      { $limit: 25 },
    ]),
    BranchModel.find({
      ...(scope.companyId ? { companyId: scope.companyId } : {}),
      ...(scope.branchId ? { _id: scope.branchId } : {}),
    })
      .select('name companyId')
      .lean(),
    inventorySummary(scope.companyId, scope.branchId),
  ]);
  const income = cash.filter((x) => x._id.type === 'income').reduce((a, b) => a + b.total, 0),
    expense = cash.filter((x) => x._id.type === 'expense').reduce((a, b) => a + b.total, 0);
  const byBranch = branches.map((branch) => {
    const id = String(branch._id),
      sale = branchSales.find((x) => String(x._id) === id),
      purchase = branchPurchases.find((x) => String(x._id) === id);
    const incoming =
        cash.find((x) => String(x._id.branchId) === id && x._id.type === 'income')?.total ?? 0,
      outgoing =
        cash.find((x) => String(x._id.branchId) === id && x._id.type === 'expense')?.total ?? 0;
    return {
      branchId: id,
      name: branch.name,
      sales: sale?.count ?? 0,
      salesTotal: rounded(sale?.total ?? 0),
      purchases: purchase?.count ?? 0,
      purchaseTotal: rounded(purchase?.total ?? 0),
      income: incoming,
      expense: outgoing,
      balance: rounded(incoming - outgoing),
    };
  });
  const selectedCompanies = await CompanyModel.find(scope.companyId ? { _id: scope.companyId } : {})
    .select('name')
    .lean();
  return {
    identity: {
      company: scope.companyId
        ? (selectedCompanies[0]?.name ?? 'Empresa autorizada')
        : 'Consolidado de empresas autorizadas',
      branch: scope.branchId
        ? (branches.find((b) => String(b._id) === scope.branchId)?.name ?? 'Sucursal autorizada')
        : 'Todas las sucursales autorizadas',
    },
    sales,
    purchases,
    finance,
    summary: {
      salesTotal: rounded(salesAgg[0]?.total ?? 0),
      purchaseTotal: rounded(purchasesAgg[0]?.total ?? 0),
      income: rounded(income),
      expense: rounded(expense),
      balance: rounded(income - expense),
    },
    byBranch,
    topProducts: topProducts.map((p) => ({
      productId: String(p._id.productId),
      variantId: p._id.variantId ? String(p._id.variantId) : null,
      sku: p.sku,
      label: p.label,
      quantity: p.quantity,
      total: p.netCents / 100,
    })),
    inventory: {
      products: stock.products,
      variants: stock.variants,
      inventoryUnits: stock.inventoryUnits,
      lowStock: stock.lowStock.length,
      // Desglose: combinaciones agotadas y variantes distintas afectadas (H-18).
      outOfStock: stock.lowStock.filter((l) => l.quantity <= 0).length,
      lowStockVariants: new Set(stock.lowStock.map((l) => l.variantId ?? l.productId)).size,
      alerts: stock.lowStock.slice(0, 100),
      truncated: stock.lowStock.length > 100,
    },
    scope: {
      companyId: scope.companyId ?? null,
      branchId: scope.branchId ?? null,
      from: scope.from?.toISOString().slice(0, 10) ?? null,
      to: scope.to?.toISOString().slice(0, 10) ?? null,
      timezone: scope.timezone,
    },
    limits: { recentSales: 50, recentPurchases: 50, recentFinance: 100, topProducts: 25 },
    basis:
      'Ventas netas por fecha del documento (días en ' + scope.timezone + ') con devoluciones acumuladas; flujo financiero por fecha del movimiento. Inventario al momento de consultar.',
  };
};
