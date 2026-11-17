import {validId} from '../services/stockService.js';
import type { NextFunction, Response } from 'express';
import { Types } from 'mongoose';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { ValidationError } from '../middlewares/errorHandler.js';
import { writeAudit } from '../services/auditService.js';
import { CompanyModel } from '../models/Company.js';
import { BranchModel } from '../models/Branch.js';
import { CustomerModel } from '../models/Customer.js';
import { SupplierModel } from '../models/Supplier.js';
import { ProductModel } from '../models/Product.js';
import { InventoryModel } from '../models/Inventory.js';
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
const company = (req: AuthRequest) => {const id=scopedCompanyId(req,req.query.companyId);return id?validId(id):undefined;};
export const dashboard = wrap(async (req, res) => {
  const id = company(req),
    filter = id ? { companyId: id } : {};
  const [
    companies,
    branches,
    customers,
    suppliers,
    products,
    inventory,
    sales,
    purchases,
    finance,
  ] = await Promise.all([
    CompanyModel.countDocuments(id ? { _id: id, isActive: true } : { isActive: true }),
    BranchModel.countDocuments({ ...filter, isActive: true }),
    CustomerModel.countDocuments({ ...filter, isActive: true }),
    SupplierModel.countDocuments({ ...filter, isActive: true }),
    ProductModel.find({ ...filter, isActive: true, kind: { $ne: 'style' } }).lean(),
    InventoryModel.find(filter).lean(),
    SaleModel.find({ ...filter, status: 'completed' }).lean(),
    PurchaseModel.find({ ...filter, status: 'completed' }).lean(),
    FinanceEntryModel.find(filter).lean(),
  ]);
  const income = finance.filter((x) => x.type === 'income').reduce((a, x) => a + x.amount, 0),
    expense = finance.filter((x) => x.type === 'expense').reduce((a, x) => a + x.amount, 0);
  const qty = new Map<string, number>();
  for (const x of inventory) {
    const k = String(x.productId);
    qty.set(k, (qty.get(k) ?? 0) + x.quantity);
  }
  const low = products
    .filter((p) => (qty.get(String(p._id)) ?? 0) <= p.minStock)
    .map((p) => ({
      id: p._id,
      name: p.name,
      sku: p.sku,
      quantity: qty.get(String(p._id)) ?? 0,
      minStock: p.minStock,
    }));
  res.json({
    success: true,
    data: {
      kpis: {
        companies,
        branches,
        customers,
        suppliers,
        products: products.length,
        sales: sales.length,
        purchases: purchases.length,
        income,
        expense,
        balance: income - expense,
        inventoryUnits: inventory.reduce((a, x) => a + x.quantity, 0),
        lowStock: low.length,
      },
      lowStock: low.slice(0, 10),
    },
    message: 'Dashboard obtenido',
  });
});
const reportData = async (req: AuthRequest) => {
  const id = company(req),
    filter = id ? { companyId: id } : {},
    aggregateFilter = id ? { companyId: new Types.ObjectId(id) } : {};
  const [sales, purchases, finance, salesAgg, purchasesAgg, financeAgg] = await Promise.all([
    SaleModel.find(filter).populate('branchId', 'name').sort({ createdAt: -1 }).limit(50).lean(),
    PurchaseModel.find(filter)
      .populate('branchId', 'name')
      .sort({ createdAt: -1 })
      .limit(50)
      .lean(),
    FinanceEntryModel.find(filter).sort({ createdAt: -1 }).limit(100).lean(),
    SaleModel.aggregate([
      { $match: { ...aggregateFilter, status: 'completed' } },
      { $group: { _id: null, total: { $sum: { $subtract: ['$total', { $ifNull: ['$refundedTotal', 0] }] } } } },
    ]),
    PurchaseModel.aggregate([
      { $match: { ...aggregateFilter, status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$total' } } },
    ]),
    FinanceEntryModel.aggregate([
      { $match: aggregateFilter },
      { $group: { _id: '$type', total: { $sum: '$amount' } } },
    ]),
  ]);
  const income = financeAgg.find((x) => x._id === 'income')?.total ?? 0,
    expense = financeAgg.find((x) => x._id === 'expense')?.total ?? 0;
  return {
    sales,
    purchases,
    finance,
    summary: {
      salesTotal: salesAgg[0]?.total ?? 0,
      purchaseTotal: purchasesAgg[0]?.total ?? 0,
      income,
      expense,
      balance: income - expense,
    },
  };
};
const pdfEscape = (value: string) =>
  value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const buildReportPdf = (data: Awaited<ReturnType<typeof reportData>>) => {
  const money = (n: number) => '$ ' + n.toFixed(2),
    date = (value: unknown) => new Date(value as string | number | Date).toISOString().slice(0, 10),
    generated = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
  const commands: string[] = [];
  const text = (value: string, x: number, y: number, size = 10, bold = false) => {
    commands.push(
      '0 g',
      'BT',
      `/${bold ? 'F2' : 'F1'} ${size} Tf`,
      `1 0 0 1 ${x} ${y} Tm`,
      `(${pdfEscape(value)}) Tj`,
      'ET',
    );
  };
  const fill = (x: number, y: number, w: number, h: number, gray: number) =>
    commands.push(`${gray} g ${x} ${y} ${w} ${h} re f`);
  const line = (x1: number, y1: number, x2: number, y2: number, gray = 0.82) =>
    commands.push(`${gray} G 0.7 w ${x1} ${y1} m ${x2} ${y2} l S`);
  fill(0, 762, 612, 80, 0.12);
  text('JAFORA ERP', 42, 808, 22, true);
  text('Reporte Ejecutivo', 42, 785, 11, true);
  text(`Generado: ${generated}`, 390, 790, 8);
  text('Resumen financiero', 42, 730, 14, true);
  const cards: Array<[string, string]> = [
    ['VENTAS', money(data.summary.salesTotal)],
    ['COMPRAS', money(data.summary.purchaseTotal)],
    ['INGRESOS', money(data.summary.income)],
    ['EGRESOS', money(data.summary.expense)],
    ['BALANCE', money(data.summary.balance)],
  ];
  cards.forEach(([label, value], i) => {
    const x = 42 + i * 106;
    fill(x, 664, 96, 50, 0.95);
    text(label, x + 8, 696, 7, true);
    text(value, x + 8, 676, 11, true);
  });
  line(42, 642, 570, 642);
  const table = (
    title: string,
    items: Array<{ createdAt?: unknown; total: number }>,
    top: number,
  ) => {
    text(title, 42, top, 12, true);
    text('FECHA', 42, top - 22, 8, true);
    text('IMPORTE', 430, top - 22, 8, true);
    line(42, top - 28, 570, top - 28);
    if (!items.length) {
      text('Sin movimientos recientes', 42, top - 48, 9);
      return;
    }
    items.slice(0, 7).forEach((item, i) => {
      const y = top - 48 - i * 22;
      text(date(item.createdAt), 42, y, 9);
      text(money(item.total), 430, y, 9);
      line(42, y - 7, 570, y - 7, 0.9);
    });
  };
  table('Ventas recientes', data.sales, 614);
  table('Compras recientes', data.purchases, 405);
  line(42, 96, 570, 96);
  text('JAFORA ERP  |  Documento generado automaticamente', 42, 76, 8);
  text('Reporte de uso administrativo', 397, 76, 8);
  const compatibility = [
    `% Ventas totales: ${money(data.summary.salesTotal)}`,
    `% Compras totales: ${money(data.summary.purchaseTotal)}`,
    `% Ingresos: ${money(data.summary.income)}`,
    `% Egresos: ${money(data.summary.expense)}`,
    `% Balance: ${money(data.summary.balance)}`,
  ];
  const stream = [...compatibility, ...commands].join('\n');
  const objects = [
    null,
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(pdf, 'latin1');
    pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let i = 1; i < objects.length; i++)
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
};
export const report = wrap(async (req, res) => {
  res.json({ success: true, data: await reportData(req), message: 'Reporte obtenido' });
});
export const reportPdf = wrap(async (req, res) => {
  const pdf = buildReportPdf(await reportData(req));
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="jafora-reporte-ejecutivo.pdf"');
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
  const [products, inventory, finance, openFollowups] = await Promise.all([
    ProductModel.find({ ...filter, isActive: true, kind: { $ne: 'style' } }).lean(),
    InventoryModel.find(filter).lean(),
    FinanceEntryModel.find(filter).lean(),
    CrmInteractionModel.countDocuments({ ...filter, status: 'open' }),
  ]);
  const qty = new Map<string, number>();
  for (const x of inventory) {
    const k = String(x.productId);
    qty.set(k, (qty.get(k) ?? 0) + x.quantity);
  }
  const low = products.filter((p) => (qty.get(String(p._id)) ?? 0) <= p.minStock);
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
