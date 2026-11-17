import { Schema, model } from 'mongoose';
const line = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'ProductVariant', default: null },
    sku: { type: String, required: true },
    label: { type: String, required: true },
    size: String,
    sizeSystem: String,
    color: String,
    quantity: { type: Number, required: true, min: 1, validate: Number.isInteger },
    receivedQuantity: { type: Number, default: 0, min: 0, validate: Number.isInteger },
    unitCost: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: 'Supplier', default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [line], required: true },
    total: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['ordered', 'partial', 'received', 'cancelled'],
      default: 'ordered',
    },
    note: { type: String, default: '' },
    cancelReason: String,
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, branchId: 1, createdAt: -1 });
export const PurchaseOrderModel = model('PurchaseOrder', schema);
