import type { Response, NextFunction } from 'express';
import { scopedCompanyId, type AuthRequest } from '../middlewares/auth.js';
import { BranchModel } from '../models/Branch.js';
import { CompanyModel } from '../models/Company.js';
import { ProductModel } from '../models/Product.js';
import { CustomerModel } from '../models/Customer.js';
import { SupplierModel } from '../models/Supplier.js';

export const operationLookups = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = scopedCompanyId(req, req.query.companyId);
    const filter = { isActive: true, ...(companyId ? { companyId } : {}) };
    const can = (permission: string) =>
      req.auth!.permissions.some((p) => p === '*' || p === permission);
    const [companies, branches, products, customers, suppliers] = await Promise.all([
      CompanyModel.find({ isActive: true, ...(companyId ? { _id: companyId } : {}) })
        .select('name')
        .sort({ name: 1 })
        .lean(),
      BranchModel.find(filter).select('name code companyId').sort({ name: 1 }).lean(),
      can('sales.create') || can('purchases.create') || can('inventory.update')
        ? ProductModel.find({ ...filter, kind: { $ne: 'style' } })
            .select('name sku companyId price' + (can('purchases.create') ? ' cost' : ''))
            .sort({ name: 1 })
            .lean()
        : [],
      can('sales.create')
        ? CustomerModel.find(filter).select('name companyId').sort({ name: 1 }).lean()
        : [],
      can('purchases.create')
        ? SupplierModel.find(filter).select('name companyId').sort({ name: 1 }).lean()
        : [],
    ]);
    res.json({
      success: true,
      data: { companies, branches, products, customers, suppliers },
      message: 'Catálogos de operación obtenidos',
    });
  } catch (e) {
    next(e);
  }
};

export const reportLookups = async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const companyId = scopedCompanyId(req);
    const [companies, branches] = await Promise.all([
      CompanyModel.find(companyId ? { _id: companyId } : {})
        .select('name isActive')
        .sort({ name: 1 })
        .lean(),
      BranchModel.find(companyId ? { companyId } : {})
        .select('name companyId isActive')
        .sort({ name: 1 })
        .lean(),
    ]);
    res.json({ success: true, data: { companies, branches } });
  } catch (error) {
    next(error);
  }
};
