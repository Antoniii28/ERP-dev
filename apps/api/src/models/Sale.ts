import { Schema, model } from 'mongoose';
const itemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true },
    variantId: { type: Schema.Types.ObjectId, ref: 'ProductVariant', default: null },
    sku: String,
    label: String,
    size: String,
    sizeSystem: String,
    color: String,
    quantity: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    subtotal: { type: Number, required: true, min: 0 },
    netSubtotal: { type: Number, min: 0 },
    returnedQuantity: { type: Number, default: 0, min: 0 },
  },
  { _id: false },
);
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    customerId: { type: Schema.Types.ObjectId, ref: 'Customer', default: null },
    actorId: { type: Schema.Types.ObjectId, ref: 'User' },
    items: { type: [itemSchema], required: true },
    total: { type: Number, required: true, min: 0 },
    discount: { type: Number, default: 0, min: 0 },
    refundedTotal: { type: Number, default: 0, min: 0 },
    paymentMethod: { type: String, enum: ['cash', 'card', 'transfer'], default: 'cash' },
    status: { type: String, enum: ['completed', 'cancelled'], default: 'completed' },
  },
  { timestamps: true },
);
export const SaleModel = model('Sale', schema);
