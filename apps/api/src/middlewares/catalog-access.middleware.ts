import type { Request, Response } from 'express';
import { hasCatalogPremium } from '../modules/users/use-cases/premium';
import { catalogActionLimit, catalogQuota } from '../modules/catalog/use-cases/catalog-quota';

export async function checkCatalogAccess(req: Request, consume: boolean) {
  const premium = await hasCatalogPremium(req.userId);
  const status = premium
    ? { allowed: true, remaining: null, blockedUntil: null }
    : await catalogQuota(req.ip ?? req.socket.remoteAddress ?? '', consume);
  return { ...status, premium, limit: catalogActionLimit };
}

export function denyExhausted(res: Response, quota: Awaited<ReturnType<typeof checkCatalogAccess>>) {
  if (quota.allowed) return false;
  const seconds = quota.blockedUntil ? Math.max(1, Math.ceil((Date.parse(quota.blockedUntil) - Date.now()) / 1000)) : 1;
  res.set('Cache-Control', 'no-store').set('Retry-After', String(seconds)).status(429).json({
    error: 'Limite de 50 ações atingido. O catálogo libera novas consultas após o intervalo.',
    code: 'CATALOG_QUOTA_EXHAUSTED',
    quota,
  });
  return true;
}
