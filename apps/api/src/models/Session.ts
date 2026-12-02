import { Schema, model } from 'mongoose';

// Una sesión por dispositivo o navegador. El refresh token se guarda solo como hash y se rota en cada uso.
// Cerrar sesión revoca solo esta sesión; cambiar contraseña o desactivar la cuenta revoca todas.
const schema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, select: false },
    /** Hash anterior y momento de la rotación: distingue una carrera entre pestañas de una reutilización real. */
    prevTokenHash: { type: String, default: null, select: false },
    rotatedAt: { type: Date, default: null },
    client: { type: String, enum: ['web', 'mobile'], default: 'web' },
    /** Descripción corta del dispositivo (User-Agent recortado); no contiene datos sensibles. */
    label: { type: String, default: '', maxlength: 160 },
    lastUsedAt: { type: Date, default: () => new Date() },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
// MongoDB elimina sola la sesión cuando caduca el refresh token (7 días sin uso).
schema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel = model('Session', schema);
