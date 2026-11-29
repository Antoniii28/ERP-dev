import { Schema, model } from 'mongoose';

/**
 * Fotografía de un modelo de calzado. Una sola imagen sirve para todas las tallas:
 * se asocia al modelo y, opcionalmente, a un color (colorKey). Nunca se duplica por talla.
 * El archivo vive en el almacenamiento de medios (`MEDIA_DIR/<companyId>/<file>`).
 */
const schema = new Schema(
  {
    companyId: { type: Schema.Types.ObjectId, ref: 'Company', required: true, index: true, immutable: true },
    productId: { type: Schema.Types.ObjectId, ref: 'Product', required: true, index: true, immutable: true },
    color: { type: String, default: null, trim: true },
    colorKey: { type: String, default: null },
    file: { type: String, required: true },
    thumbFile: { type: String, default: null },
    mime: { type: String, enum: ['image/jpeg', 'image/png', 'image/webp'], required: true },
    bytes: { type: Number, required: true, min: 1 },
    width: { type: Number, required: true, min: 1 },
    height: { type: Number, required: true, min: 1 },
    isPrimary: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, productId: 1, sortOrder: 1 });
export const ProductImageModel = model('ProductImage', schema);
