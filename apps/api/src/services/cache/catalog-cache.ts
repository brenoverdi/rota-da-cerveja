import { createHash } from 'node:crypto';
import { createClient } from 'redis';
import { catalogDate, nextCatalogMidnight } from '../catalog/catalog-clock';

type CacheStatus = 'HIT' | 'MISS' | 'BYPASS';
let client: ReturnType<typeof createClient> | undefined;
let nextConnection = 0;
let expiresAt = 0;

function readyClient() {
  const url = process.env.ROTA_CATALOG_REDIS_URL;
  if (!url) return;
  if (!client) {
    try {
      client = createClient({
        url, disableOfflineQueue: true, commandOptions: { timeout: 350 },
        socket: { connectTimeout: 500, reconnectStrategy: false },
      });
    } catch {
      return;
    }
    client.on('error', () => { /* Catalog reads fall back to the snapshot during a Redis outage. */ });
  }
  if (!client.isOpen && Date.now() >= nextConnection) {
    nextConnection = Date.now() + 10_000;
    void client.connect().catch(() => undefined);
  }
  return client.isReady ? client : undefined;
}

export async function cachedRetailSearch<T>(identity: unknown, load: () => Promise<T>, validUntil = () => Infinity): Promise<{ results: T; cache: CacheStatus }> {
  const redis = readyClient();
  if (!redis) return { results: await load(), cache: 'BYPASS' };
  const now = Date.now();
  if (expiresAt <= now) expiresAt = nextCatalogMidnight(now);
  const midnight = expiresAt;
  const digest = createHash('sha256').update(JSON.stringify(identity)).digest('hex');
  const key = 'rota:catalog:search:v3:' + catalogDate(now) + ':' + digest;
  try {
    const value = await redis.get(key);
    if (value !== null) return { results: JSON.parse(value) as T, cache: 'HIT' };
  } catch {
    return { results: await load(), cache: 'BYPASS' };
  }
  const results = await load();
  const expiration = Math.min(midnight, validUntil());
  // Only these catalog keys expire at midnight. Sessions and unrelated Redis data stay independent.
  try {
    if (Date.now() < expiration) {
      await redis.set(key, JSON.stringify(results), { expiration: { type: 'PXAT', value: expiration } });
    }
    return { results, cache: 'MISS' };
  } catch {
    return { results, cache: 'BYPASS' };
  }
}
