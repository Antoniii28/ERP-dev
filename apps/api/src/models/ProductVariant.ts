import { Schema, model } from 'mongoose';

const schema = new Schema(
  {
    companyId: {
      type: Schema.Types.ObjectId,
      ref: 'Company',
      required: true,
      index: true,
      immutable: true,
    },
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
      immutable: true,
    },
    sku: { type: String, required: true, trim: true, uppercase: true },
    barcode: { type: String, default: null, trim: true },
    sizeSystem: { type: String, enum: ['MX', 'EU', 'US', 'UK', 'CM'], required: true },
    size: { type: String, required: true, trim: true },
    color: { type: String, required: true, trim: true },
    colorKey: { type: String, required: true },
    cost: { type: Number, min: 0, default: 0 },
    price: { type: Number, min: 0, required: true },
    minStock: { type: Number, min: 0, default: 0, validate: Number.isInteger },
    imageUrl: { type: String, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, sku: 1 }, { unique: true });
schema.index(
  { companyId: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: 'string' } } },
);
schema.index({ companyId: 1, productId: 1, sizeSystem: 1, size: 1, colorKey: 1 }, { unique: true });
schema.index({ companyId: 1, isActive: 1, productId: 1 });
export const ProductVariantModel = model('ProductVariant', schema);
