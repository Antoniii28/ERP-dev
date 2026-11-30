import type { NextFunction, Request, Response } from 'express';

export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;

  constructor(message: string, statusCode = 500, isOperational = true) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = isOperational;
  }
}

export class ValidationError extends AppError {
  constructor(message: string) {
    super(message, 400);
    this.name = 'ValidationError';
  }
}

export class AuthenticationError extends AppError {
  constructor(message = 'No autorizado') {
    super(message, 401);
    this.name = 'AuthenticationError';
  }
}

export class AuthorizationError extends AppError {
  constructor(message = 'No tienes permisos suficientes') {
    super(message, 403);
    this.name = 'AuthorizationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource = 'Recurso') {
    super(`${resource} no encontrado`, 404);
    this.name = 'NotFoundError';
  }
}

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(new NotFoundError(`Ruta ${req.originalUrl}`));
};

export const errorHandler = (
  error: Error & { statusCode?: number; isOperational?: boolean },
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  void _next;

  const persistenceError = error as Error & { code?: number; type?: string };
  const statusCode =
    persistenceError.code === 11000
      ? 409
      : error.name === 'CastError' ||
          error.name === 'ValidationError' ||
          persistenceError.type === 'entity.parse.failed'
        ? 400
        : (error.statusCode ?? 500);
  if (persistenceError.type === 'entity.too.large') {
    res.status(413).json({ success: false, data: null, message: 'El archivo excede el tamaño permitido (máximo 5 MB por fotografía)' });
    return;
  }
  if (persistenceError.code === 11000)
    error = new Error('Ya existe un registro con ese identificador');
  if (error.name === 'CastError') error = new Error('Identificador no válido');
  const publicMessage =
    statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Error interno del servidor'
      : error.message || 'Error interno del servidor';

  if (statusCode >= 500) {
    console.error(error);
  }

  res.status(statusCode).json({
    success: false,
    data: null,
    message: publicMessage,
    // Código estable para reglas de negocio que la interfaz debe explicar (p. ej. LAST_ADMIN).
    ...(error.name === 'AdminGuardError' ? { code: (error as Error & { code?: string }).code } : {}),
    ...(process.env.NODE_ENV !== 'production' && statusCode >= 500 ? { stack: error.stack } : {}),
  });
};
