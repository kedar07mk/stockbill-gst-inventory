import { Request, Response, NextFunction } from 'express';

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  console.error('API Error:', err);
  const code = err.code || 'INTERNAL_ERROR';
  const message = err.message || 'An unexpected error occurred.';
  const statusCode = code === 'INSUFFICIENT_STOCK' ? 422 : 400;

  res.status(statusCode).json({
    error: {
      code,
      message,
      details: err.details || {},
    },
  });
}
