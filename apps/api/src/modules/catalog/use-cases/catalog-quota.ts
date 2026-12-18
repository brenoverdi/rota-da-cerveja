import { createHmac, randomInt } from 'node:crypto';
import { isIP } from 'node:net';
import { AppError } from '../../../middlewares/error.middleware';
import { consumeCatalogAction, expireCatalogQuotas, readCatalogQuota } from '../../../services/db/catalog/catalog-quota.db';

export const catalogActionLimit = 50;

function networkKey(rawIp: string) {
  const ip = rawIp.replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) === 6) {
    const canonical = new URL('http://[' + ip + ']').hostname.slice(1, -1);
    if (canonical.startsWith('::ffff:')) {
      const [high, low] = canonical.slice(7).split(':').map(part => parseInt(part, 16));
      return [high >> 8, high & 255, low >> 8, low & 255].join('.');
    }
    const [start, end] = canonical.split('::');
    const first = start ? start.split(':') : [];
    const last = end ? end.split(':') : [];
    const parts = end === undefined ? first : [...first, ...Array(8 - first.length - last.length).fill('0'), ...last];
    return parts.slice(0, 4).join(':') + '::/64';
  }
  throw new AppError(503, 'Não foi possível identificar a rede da conexão.');
}

export async function catalogQuota(ip: string, consume: boolean) {
  const secret = process.env.ROTA_QUOTA_SECRET;
  if (!secret || secret.length < 32) throw new AppError(503, 'A cota do catálogo ainda não foi configurada.');
  const key = createHmac('sha256', secret).update(networkKey(ip)).digest('hex');
  const row = consume ? await consumeCatalogAction(key, catalogActionLimit) : await readCatalogQuota(key);
  if (consume && randomInt(100) === 0) void expireCatalogQuotas().catch(() => undefined);
  const remaining = row && row.expiresAt.getTime() > Date.now() ? catalogActionLimit - row.used : catalogActionLimit;
  return {
    allowed: !consume || !row || !('allowed' in row) || row.allowed === true,
    remaining,
    blockedUntil: remaining === 0 ? row!.expiresAt.toISOString() : null,
  };
}
