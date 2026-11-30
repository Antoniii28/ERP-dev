import { Schema, model } from 'mongoose';

// Contenido binario de una fotografía cuando MEDIA_STORAGE=mongodb (p. ej. Render, cuyo disco se borra al reiniciar).
// Cada documento es un archivo ya validado (≤ 5 MB, muy por debajo del límite de 16 MB de BSON).
const schema = new Schema(
  {
    companyId: { type: String, required: true },
    file: { type: String, required: true },
    mime: { type: String, required: true },
    bytes: { type: Number, required: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true },
);
schema.index({ companyId: 1, file: 1 }, { unique: true });

export const MediaBlobModel = model('MediaBlob', schema);
