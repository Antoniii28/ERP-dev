import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'ProductVariant', default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    sku: { type: String, required: true },
    label: { type: String, required: true },
    type: {
      type: String,
      enum: [
        'adjustment',
        'transfer_in',
        'transfer_out',
        'purchase',
        'sale',
        'sale_return',
        'sale_cancel',
        'purchase_cancel',
      ],
      required: true,
    },
    quantity: { type: Number, required: true },
    before: { type: Number, required: true, min: 0 },
    after: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true },
    referenceType: { type: String, required: true },
    referenceId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, branchId: 1, createdAt: -1 });
schema.index({ companyId: 1, referenceType: 1, referenceId: 1 });
export const InventoryMovementModel = model('InventoryMovement', schema);
