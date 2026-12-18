import { NextFunction, Request, Response } from 'express';

const blockedKeys = new Set([
  'checkIns',
  'check_ins',
  'ratingScore',
  'rating_score',
  'ratingCount',
  'rating_count',
]);

export const stripUntappdMetrics = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stripUntappdMetrics);
  if (!value || typeof value !== 'object' || value instanceof Date || Buffer.isBuffer(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => !blockedKeys.has(key))
      .map(([key, child]) => [key, stripUntappdMetrics(child)]),
  );
};

export const stripUntappdMetricsMiddleware = (_req: Request, res: Response, next: NextFunction) => {
  const originalJson = res.json.bind(res);
  res.json = ((body?: unknown) => originalJson(stripUntappdMetrics(body))) as Response['json'];
  next();
};
