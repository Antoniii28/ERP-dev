import { ProductModel } from '../models/Product.js';
import { ProductVariantModel } from '../models/ProductVariant.js';
import { InventoryModel } from '../models/Inventory.js';
import { VariantStockModel } from '../models/VariantStock.js';
import { BranchModel } from '../models/Branch.js';
export const inventorySummary = async (companyId?: string, branchId?: string) => {
  const company = companyId ? { companyId } : {};
  const scope = { ...company, ...(branchId ? { branchId } : {}) };
  const [products, variants, inventory, variantStock, branches] = await Promise.all([
    ProductModel.find(company).lean(),
    ProductVariantModel.find({ ...company, isActive: true }).lean(),
    InventoryModel.find(scope).lean(),
    VariantStockModel.find(scope).lean(),
    BranchModel.find({ ...company, isActive: true, ...(branchId ? { _id: branchId } : {}) }).lean(),
  ]);
  const parents = new Map(products.map((p) => [String(p._id), p]));
  const sellable = products
    .filter((p) => p.kind !== 'style' && p.isActive)
    .map((p) => ({
      id: String(p._id),
      companyId: String(p.companyId),
      name: p.name,
      sku: p.sku,
      minStock: p.minStock,
      variant: false,
    }));
  for (const v of variants) {
    const parent = parents.get(String(v.productId));
    if (parent?.isActive && parent.kind === 'style')
      sellable.push({
        id: String(v._id),
        companyId: String(v.companyId),
        name: parent.name + ' · ' + v.sizeSystem + ' ' + v.size + ' · ' + v.color,
        sku: v.sku,
        minStock: v.minStock,
        variant: true,
      });
  }
  const quantity = new Map<string, number>();
  for (const balance of inventory)
    quantity.set('p:' + balance.productId + ':' + balance.branchId, balance.quantity);
  for (const balance of variantStock)
    quantity.set('v:' + balance.variantId + ':' + balance.branchId, balance.quantity);
  const lowStock = [];
  for (const item of sellable)
    for (const branch of branches) {
      if (item.companyId !== String(branch.companyId)) continue;
      const amount = quantity.get((item.variant ? 'v:' : 'p:') + item.id + ':' + branch._id) ?? 0;
      if (amount <= item.minStock)
        lowStock.push({
          id: item.id + ':' + branch._id,
          productId: item.variant ? undefined : item.id,
          variantId: item.variant ? item.id : undefined,
          branchId: String(branch._id),
          branchName: branch.name,
          name: item.name + ' · ' + branch.name,
          sku: item.sku,
          quantity: amount,
          minStock: item.minStock,
        });
    }
  return {
    products: sellable.length,
    variants: sellable.filter((p) => p.variant).length,
    inventoryUnits: [...inventory, ...variantStock].reduce((sum, p) => sum + p.quantity, 0),
    lowStock,
  };
};
