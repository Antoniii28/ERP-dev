import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { env } from '../config/env.js';
import { AuthorizationError } from './errorHandler.js';

export const trustedAuthOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.get('Origin');
  if (
    origin &&
    !env.CORS_ORIGINS.split(',')
      .map((value) => value.trim())
      .includes(origin)
  )
    return next(new AuthorizationError('Origen no permitido'));
  next();
};
export const protectBootstrap: RequestHandler = (req, _res, next) => {
  if (env.NODE_ENV !== 'production' && !env.BOOTSTRAP_TOKEN) return next();
  const supplied = Buffer.from(req.get('X-Bootstrap-Token') ?? '');
  const expected = Buffer.from(env.BOOTSTRAP_TOKEN ?? '');
  if (
    !expected.length ||
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return next(new AuthorizationError('Inicialización no autorizada'));
  next();
};
