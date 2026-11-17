import { Schema, model } from 'mongoose';
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true },
    actorId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    kind: { type: String, required: true },
    key: { type: String, required: true },
    payloadHash: { type: String, required: true },
    resultId: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, actorId: 1, kind: 1, key: 1 }, { unique: true });
export const OperationReceiptModel = model('OperationReceipt', schema);
