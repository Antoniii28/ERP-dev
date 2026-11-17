import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    sku: { type: String, required: true },
    entityType: { type: String, enum: ['Product', 'ProductVariant'], required: true },
    entityId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, sku: 1 }, { unique: true });
export const SkuReservationModel = model('SkuReservation', schema);
