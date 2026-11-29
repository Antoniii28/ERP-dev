import { buildReportPdf, reportTypes, type ReportType } from '../services/reportPdfService.js';
import { inventorySummary } from '../services/inventorySummaryService.js';
import { businessReport, reportScope } from '../services/reportService.js';
import { PurchaseOrderModel } from '../models/PurchaseOrder.js';
import { validId } from '../services/stockService.js';
import type { NextFunction, Response } from 'express';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { writeAudit } from '../services/auditService.js';
import { CompanyModel } from '../models/Company.js';
import { BranchModel } from '../models/Branch.js';
import { CustomerModel } from '../models/Customer.js';
import { SupplierModel } from '../models/Supplier.js';
import { SaleModel } from '../models/Sale.js';
import { PurchaseModel } from '../models/Purchase.js';
import { FinanceEntryModel } from '../models/FinanceEntry.js';
import { CrmInteractionModel } from '../models/CrmInteraction.js';
const wrap =
  (fn: (req: AuthRequest, res: Response) => Promise<void>) =>
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (e) {
      next(e);
    }
  };
const company = (req: AuthRequest) => {
  const id = scopedCompanyId(req, req.query.companyId);
  return id ? validId(id) : undefined;
};
export const dashboard = wrap(async (req, res) => {
  const id = company(req),
    filter = id ? { companyId: id } : {};
  const [companies, branches, customers, suppliers, stock, sales, purchases, finance] =
    await Promise.all([
      CompanyModel.countDocuments(id ? { _id: id, isActive: true } : { isActive: true }),
      BranchModel.countDocuments({ ...filter, isActive: true }),
      CustomerModel.countDocuments({ ...filter, isActive: true }),
      SupplierModel.countDocuments({ ...filter, isActive: true }),
      inventorySummary(id),
      SaleModel.find({ ...filter, status: 'completed' }).lean(),
      PurchaseModel.find({ ...filter, status: 'completed' }).lean(),
      FinanceEntryModel.find(filter).lean(),
    ]);
  const income = finance.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0),
    expense = finance.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const low = stock.lowStock;
  res.json({
    success: true,
    data: {
      kpis: {
        companies,
        branches,
        customers,
        suppliers,
        products: stock.products,
        sales: sales.length,
        purchases: purchases.length,
        income,
        expense,
        balance: income - expense,
        inventoryUnits: stock.inventoryUnits,
        lowStock: low.length,
      },
      lowStock: low.slice(0, 10),
    },
    message: 'Dashboard obtenido',
  });
});
const reportData = businessReport;
export const report = wrap(async (req, res) => {
  res.json({ success: true, data: await reportData(req), message: 'Reporte obtenido' });
});
export const reportPdf = wrap(async (req, res) => {
  const type = req.query.type ?? 'executive';
  if (typeof type !== 'string' || !reportTypes.includes(type as ReportType))
    throw new ValidationError('Tipo de reporte no válido');
  const pdf = buildReportPdf(await reportData(req), type as ReportType);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="jafora-reporte-' + (type === 'executive' ? 'ejecutivo' : type) + '.pdf"',
  );
  res.setHeader('Content-Length', String(pdf.length));
  res.status(200).send(pdf);
});
export const crmList = wrap(async (req, res) => {
  const id = company(req);
  res.json({
    success: true,
    data: await CrmInteractionModel.find(id ? { companyId: id } : {})
      .populate('customerId', 'name email phone')
      .sort({ createdAt: -1 })
      .lean(),
    message: 'CRM obtenido',
  });
});
export const crmLookups = wrap(async (req, res) => {
  const id = company(req),
    filter = id ? { companyId: id, isActive: true } : { isActive: true };
  const [companies, customers] = await Promise.all([
    CompanyModel.find(id ? { _id: id, isActive: true } : { isActive: true })
      .select('name')
      .lean(),
    CustomerModel.find(filter).select('name companyId email phone').sort({ name: 1 }).lean(),
  ]);
  res.json({ success: true, data: { companies, customers }, message: 'Catálogos CRM obtenidos' });
});
export const crmCreate = wrap(async (req, res) => {
  req.body.companyId = scopedCompanyId(req, req.body.companyId);
  if (
    !(await CustomerModel.exists({
      _id: req.body.customerId,
      companyId: req.body.companyId,
      isActive: true,
    }))
  )
    throw new ValidationError('Cliente no válido');
  const item = await CrmInteractionModel.create({ ...req.body, createdBy: req.auth?.userId });
  await writeAudit({
    actorId: req.auth!.userId,
    companyId: req.body.companyId,
    action: 'crm.create',
    entityType: 'CrmInteraction',
    entityId: item._id,
  });
  res.status(201).json({ success: true, data: item, message: 'Interacción CRM registrada' });
});
export const crmUpdate = wrap(async (req, res) => {
  const id = company(req);
  const item = await CrmInteractionModel.findOneAndUpdate(
    { _id: req.params.id, ...(id ? { companyId: id } : {}) },
    { $set: req.body },
    { new: true, runValidators: true },
  );
  if (!item) throw new ValidationError('Interacción CRM no válida');
  await writeAudit({
    actorId: req.auth!.userId,
    companyId: id ?? undefined,
    action: 'crm.update',
    entityType: 'CrmInteraction',
    entityId: item._id,
    metadata: { fields: Object.keys(req.body) },
  });
  res.json({ success: true, data: item, message: 'Interacción CRM actualizada' });
});
export const recommendations = wrap(async (req, res) => {
  const id = company(req),
    filter = id ? { companyId: id } : {};
  const [stock, finance, openFollowups] = await Promise.all([
    inventorySummary(id),
    FinanceEntryModel.find(filter).lean(),
    CrmInteractionModel.countDocuments({ ...filter, status: 'open' }),
  ]);
  const low = stock.lowStock;
  const income = finance.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0),
    expense = finance.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const items = [] as Array<{ severity: string; title: string; detail: string; action: string }>;
  if (low.length)
    items.push({
      severity: 'high',
      title: 'Riesgo de stock',
      detail: `${low.length} producto(s) están en o debajo del mínimo.`,
      action: 'Revisar inventario y preparar reposición.',
    });
  if (expense > income)
    items.push({
      severity: 'medium',
      title: 'Balance negativo',
      detail: `Los egresos superan los ingresos por $ ${(expense - income).toFixed(2)}.`,
      action: 'Revisar compras, gastos y ritmo de ventas.',
    });
  if (openFollowups)
    items.push({
      severity: 'medium',
      title: 'Seguimientos CRM pendientes',
      detail: `${openFollowups} interacción(es) permanecen abiertas.`,
      action: 'Atender los seguimientos de clientes.',
    });
  if (!items.length)
    items.push({
      severity: 'info',
      title: 'Operación estable',
      detail: 'No se detectaron alertas con las reglas actuales.',
      action: 'Mantener seguimiento de ventas, inventario y clientes.',
    });
  res.json({
    success: true,
    data: { engine: 'rules-v1', generatedAt: new Date().toISOString(), items },
    message: 'Recomendaciones generadas',
  });
});

/**
 * Resumen del tablero con filtros de fecha y sucursal. Reutiliza el mismo alcance y las mismas
 * reglas que el reporte (ventas netas de devoluciones, flujo por fecha del movimiento, fechas UTC).
 */
export const overview = wrap(async (req, res) => {
  const scope = await reportScope(req);
  const report = await businessReport(req);
  const netSale = { $subtract: ['$total', { $ifNull: ['$refundedTotal', 0] }] };
  const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: scope.timezone } };
  const previous =
    scope.start && scope.until
      ? { from: new Date(scope.start.getTime() - (scope.until.getTime() - scope.start.getTime())), until: scope.start }
      : null;
  const base = { ...scope.filter } as Record<string, unknown>;
  delete base.createdAt;
  const [salesTrend, cashTrend, previousSales, openOrders, openFollowups] = await Promise.all([
    SaleModel.aggregate<{ _id: string; total: number; count: number }>([
      { $match: { ...scope.filter, status: 'completed' } },
      { $group: { _id: day, total: { $sum: netSale }, count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
    FinanceEntryModel.aggregate<{ _id: { day: string; type: string }; total: number }>([
      { $match: scope.filter },
      { $group: { _id: { day, type: '$type' }, total: { $sum: '$amount' } } },
    ]),
    previous
      ? SaleModel.aggregate<{ _id: null; total: number; count: number }>([
          {
            $match: {
              ...base,
              status: 'completed',
              createdAt: { $gte: previous.from, $lt: previous.until },
            },
          },
          { $group: { _id: null, total: { $sum: netSale }, count: { $sum: 1 } } },
        ])
      : Promise.resolve([]),
    PurchaseOrderModel.countDocuments({ ...base, status: { $in: ['ordered', 'partial'] } }),
    CrmInteractionModel.countDocuments({ ...(scope.companyId ? { companyId: scope.companyId } : {}), status: 'open' }),
  ]);
  // Ranking por MODELO (no por variante): pares y venta neta, descontando devoluciones proporcionales.
  const topModels = await SaleModel.aggregate<{ _id: unknown; quantity: number; total: number; name: string }>([
    { $match: { ...scope.filter, status: 'completed' } },
    { $unwind: '$items' },
    {
      $set: {
        remaining: { $subtract: ['$items.quantity', { $ifNull: ['$items.returnedQuantity', 0] }] },
        net: {
          $multiply: [
            { $ifNull: ['$items.netSubtotal', '$items.subtotal'] },
            {
              $divide: [
                { $subtract: ['$items.quantity', { $ifNull: ['$items.returnedQuantity', 0] }] },
                '$items.quantity',
              ],
            },
          ],
        },
      },
    },
    { $group: { _id: '$items.productId', quantity: { $sum: '$remaining' }, total: { $sum: '$net' } } },
    { $match: { quantity: { $gt: 0 } } },
    { $sort: { total: -1, _id: 1 } },
    { $limit: 6 },
    { $lookup: { from: 'products', localField: '_id', foreignField: '_id', as: 'product' } },
    { $set: { name: { $ifNull: [{ $first: '$product.name' }, 'Modelo no disponible'] } } },
    { $project: { product: 0 } },
  ]);
  const round = (n: number) => Math.round(n * 100) / 100;
  const salesCount = salesTrend.reduce((a, d) => a + d.count, 0);
  const days = new Map<string, { date: string; sales: number; count: number; income: number; expense: number }>();
  const entry = (date: string) => {
    if (!days.has(date)) days.set(date, { date, sales: 0, count: 0, income: 0, expense: 0 });
    return days.get(date)!;
  };
  for (const d of salesTrend) Object.assign(entry(d._id), { sales: round(d.total), count: d.count });
  for (const c of cashTrend) entry(c._id.day)[c._id.type === 'income' ? 'income' : 'expense'] += round(c.total);
  res.json({
    success: true,
    data: {
      identity: report.identity,
      scope: report.scope,
      summary: {
        ...report.summary,
        salesCount,
        averageTicket: salesCount ? round(report.summary.salesTotal / salesCount) : 0,
        previousSalesTotal: previous ? round(previousSales[0]?.total ?? 0) : null,
        previousSalesCount: previous ? (previousSales[0]?.count ?? 0) : null,
        openOrders,
        openFollowups,
      },
      trend: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)),
      byBranch: report.byBranch,
      topProducts: report.topProducts.slice(0, 6),
      topModels: topModels.map((m) => ({
        productId: String(m._id),
        name: m.name,
        quantity: m.quantity,
        total: round(m.total),
      })),
      inventory: {
        products: report.inventory.products,
        variants: report.inventory.variants,
        inventoryUnits: report.inventory.inventoryUnits,
        lowStock: report.inventory.lowStock,
        outOfStock: report.inventory.outOfStock,
        lowStockVariants: report.inventory.lowStockVariants,
        alerts: report.inventory.alerts.slice(0, 8),
      },
      recentSales: report.sales.slice(0, 8).map((s) => ({
        _id: String(s._id),
        createdAt: s.createdAt,
        total: s.total,
        refundedTotal: s.refundedTotal ?? 0,
        status: s.status,
        paymentMethod: s.paymentMethod,
        items: s.items.reduce((a, i) => a + i.quantity, 0),
        branch: (s.branchId as unknown as { name?: string })?.name ?? '',
      })),
      basis: report.basis,
    },
    message: 'Resumen obtenido',
  });
});
