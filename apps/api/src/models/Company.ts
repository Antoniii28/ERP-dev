import { Schema, model } from 'mongoose';

const companySchema = new Schema({
  name: { type: String, required: true, trim: true },
  legalName: { type: String, default: '', trim: true },
  taxId: { type: String, default: '', trim: true, uppercase: true },
  email: { type: String, default: '', trim: true, lowercase: true },
  phone: { type: String, default: '', trim: true },
  /** Zona horaria IANA del negocio para periodos y agrupaciones diarias. */
  timezone: { type: String, default: 'America/Mexico_City', trim: true },
  isActive: { type: Boolean, default: true },
  /** Contador interno: serializa los cambios que afectan a los administradores de la empresa. */
  adminGuard: { type: Number, default: 0, select: false },
}, { timestamps: true });

companySchema.index({ name: 1 });

export const CompanyModel = model('Company', companySchema);
