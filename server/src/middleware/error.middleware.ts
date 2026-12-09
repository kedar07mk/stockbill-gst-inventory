import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.errors[0]?.message || 'Invalid request data',
        details: { issues: err.errors },
      },
    });
  }

  const msg = String(err?.message || '');
  if (msg.includes('INSUFFICIENT_STOCK')) {
    return res.status(422).json({
      error: {
        code: 'INSUFFICIENT_STOCK',
        message: 'Insufficient stock for this operation.',
        details: {},
      },
    });
  }

  console.error('API Error:', err);
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.message || 'An unexpected error occurred.';
  const statusCode = err.statusCode || (code === 'INSUFFICIENT_STOCK' ? 422 : 400);

  return res.status(statusCode).json({
    error: {
      code,
      message,
      details: err.details || {},
    },
  });
}
