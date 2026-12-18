import type { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';

export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errorMiddleware = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof ZodError) {
    res.status(400).json({ error: 'Validation error', issues: err.issues });
    return;
  }

  if (err instanceof AppError) {
    console.error(`[${err.status}] ${req.method} ${req.path}: ${err.message}`);
    res.status(err.status).json({ error: err.message });
    return;
  }

  if (err instanceof Error) {
    // Erros de parsing podem carregar o corpo inteiro da requisição.
    const type = (err as { type?: string }).type;
    if (type === 'entity.too.large' || type === 'entity.parse.failed') {
      res.status(type === 'entity.too.large' ? 413 : 400).json({ error: 'Corpo da requisição inválido ou muito grande.' });
      return;
    }

    // Prisma unique constraint
    if ((err as { code?: string }).code === 'P2002') {
      res.status(409).json({ error: 'A record with that value already exists.' });
      return;
    }
    // Prisma not found
    if ((err as { code?: string }).code === 'P2025') {
      res.status(404).json({ error: 'Record not found.' });
      return;
    }
  }

  console.error(`[UNHANDLED] ${req.method} ${req.path}`, err instanceof Error ? err.name : 'UnknownError');
  res.status(500).json({ error: 'Internal server error' });
};
