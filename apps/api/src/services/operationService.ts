import { createHash } from 'node:crypto';
import mongoose, { type ClientSession, type Types } from 'mongoose';
import { AppError } from '../middlewares/errorHandler.js';
import { OperationReceiptModel } from '../models/OperationReceipt.js';
const canonical = (value: unknown): unknown =>
  Array.isArray(value)
    ? value.map(canonical)
    : value && typeof value === 'object'
      ? Object.fromEntries(
          Object.entries(value)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([key, item]) => [key, canonical(item)]),
        )
      : value;
export const executeOperation = async (
  input: { companyId: string; actorId: string; kind: string; key?: string; payload: unknown },
  run: (session: ClientSession) => Promise<Types.ObjectId>,
) => {
  const payloadHash = createHash('sha256')
    .update(JSON.stringify(canonical(input.payload)))
    .digest('hex');
  const scope = {
    companyId: input.companyId,
    actorId: input.actorId,
    kind: input.kind,
    key: input.key,
  };
  const previous = async () => {
    if (!input.key) return null;
    const receipt = await OperationReceiptModel.findOne(scope).lean();
    if (receipt && receipt.payloadHash !== payloadHash)
      throw new AppError('La clave de operación ya se usó con otros datos', 409);
    return receipt ? String(receipt.resultId) : null;
  };
  const existing = await previous();
  if (existing) return { id: existing, replayed: true };
  try {
    const id = await mongoose.connection.transaction(async (session) => {
      const resultId = await run(session);
      if (input.key)
        await OperationReceiptModel.create([{ ...scope, payloadHash, resultId }], { session });
      return resultId;
    });
    return { id: String(id), replayed: false };
  } catch (error) {
    if ((error as { code?: number }).code === 11000) {
      const id = await previous();
      if (id) return { id, replayed: true };
    }
    throw error;
  }
};
