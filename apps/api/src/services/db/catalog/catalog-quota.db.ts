import prisma from '../../prisma';

type QuotaRow = { used: number; expiresAt: Date };

export async function consumeCatalogAction(key: string, limit: number): Promise<QuotaRow & { allowed: boolean }> {
  // The row lock serializes the 50th action across instances. Its expiry is one hour after that action.
  const [accepted] = await prisma.$queryRaw<QuotaRow[]>`
    INSERT INTO retail_catalog_quotas (key, used, expires_at)
    VALUES (${key}, 1, CURRENT_TIMESTAMP + INTERVAL '1 hour')
    ON CONFLICT (key) DO UPDATE SET
      used = CASE WHEN retail_catalog_quotas.expires_at <= CURRENT_TIMESTAMP THEN 1 ELSE retail_catalog_quotas.used + 1 END,
      expires_at = CASE
        WHEN retail_catalog_quotas.expires_at <= CURRENT_TIMESTAMP OR retail_catalog_quotas.used + 1 = ${limit}
          THEN CURRENT_TIMESTAMP + INTERVAL '1 hour'
        ELSE retail_catalog_quotas.expires_at END
    WHERE retail_catalog_quotas.expires_at <= CURRENT_TIMESTAMP OR retail_catalog_quotas.used < ${limit}
    RETURNING used, expires_at AS "expiresAt"
  `;
  if (accepted) return { ...accepted, allowed: true };
  const previous = await prisma.retailCatalogQuota.findUniqueOrThrow({ where: { key } });
  return { ...previous, allowed: false };
}

export const readCatalogQuota = (key: string) => prisma.retailCatalogQuota.findUnique({ where: { key } });

export function expireCatalogQuotas() {
  // Keep the grace period so cleanup cannot remove a row another request just exhausted.
  return prisma.retailCatalogQuota.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 3_600_000) } } });
}
