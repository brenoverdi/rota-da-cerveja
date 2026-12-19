import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import prisma from '../prisma';

import { AsyncLocalStorage } from 'node:async_hooks';

const active = new AsyncLocalStorage<string>();

export function catalogDigest() {
  return active.getStore() ?? process.env.ROTA_CATALOG_RELEASE;
}

export async function withPreviewRelease(next: () => void) {
  const [channel] = await prisma.$queryRaw<{ digest: string }[]>`SELECT digest FROM catalog_channels WHERE name='preview'`;
  if (!channel) throw new Error('No published preview');
  active.run(channel.digest, next);
}

// Keep a verified copy in memory. Each request gets fresh objects.
let cached: { digest: string; bytes: Buffer } | undefined;

export async function readCatalogRelease(digest: string) {
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid catalog version');
  if (cached?.digest !== digest) {
    const [row] = await prisma.$queryRaw<{ payload: Uint8Array }[]>`SELECT payload FROM catalog_releases WHERE digest = ${digest}`;
    if (!row || createHash('sha256').update(row.payload).digest('hex') !== digest) throw new Error('Catalog unavailable');
    cached = { digest, bytes: gunzipSync(row.payload) };
  }
  return JSON.parse(cached.bytes.toString('utf8'));
}
