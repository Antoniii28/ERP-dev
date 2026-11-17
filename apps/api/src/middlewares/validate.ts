import type { RequestHandler } from 'express';
import { z } from 'zod';
import { ValidationError } from './errorHandler.js';
export const validateBody =
  (schema: z.ZodType): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success)
      return next(new ValidationError(result.error.issues[0]?.message ?? 'Datos inválidos'));
    req.body = result.data;
    next();
  };
