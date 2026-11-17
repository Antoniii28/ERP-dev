import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'ProductVariant', required: true },
    quantity: { type: Number, default: 0, min: 0, max: 1000000000, validate: Number.isInteger },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, branchId: 1, variantId: 1 }, { unique: true });
export const VariantStockModel = model('VariantStock', schema);
