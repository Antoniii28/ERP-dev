import { ValidationError } from '../middlewares/errorHandler.js';
export const toCents = (amount: number, strict = true) => {
  const cents = Math.round(amount * 100);
  if (
    !Number.isFinite(amount) ||
    amount < 0 ||
    !Number.isSafeInteger(cents) ||
    (strict && Math.abs(cents - amount * 100) > 0.000001)
  )
    throw new ValidationError('Importe inválido: usa como máximo dos decimales');
  return cents;
};
export const fromCents = (amount: number) => {
  if (!Number.isSafeInteger(amount)) throw new ValidationError('Importe fuera de rango');
  return amount / 100;
};

export const prorateCents = (amount: number, numerator: number, denominator: number) => {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    !Number.isSafeInteger(numerator) ||
    numerator < 0 ||
    !Number.isSafeInteger(denominator) ||
    denominator <= 0
  )
    throw new ValidationError('Prorrateo no válido');
  return Number(
    (BigInt(amount) * BigInt(numerator) * 2n + BigInt(denominator)) / (2n * BigInt(denominator)),
  );
};
