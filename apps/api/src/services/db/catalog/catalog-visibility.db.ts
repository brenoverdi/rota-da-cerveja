import prisma from '../../prisma';

export type CatalogModerationKind = 'shop' | 'offer' | 'rating';

export function listCatalogVisibilityBlocks() {
  return prisma.retailCatalogVisibilityBlock.findMany({
    orderBy: [{ createdAt: 'desc' }, { kind: 'asc' }, { targetId: 'asc' }],
  });
}

export function listCatalogAuditEvents() {
  return prisma.retailCatalogAuditEvent.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: 30,
  });
}

export function changeCatalogVisibility(input: {
  kind: CatalogModerationKind; targetId: string; hidden: boolean; reason: string; actorId: number;
}) {
  return prisma.$transaction(async tx => {
    const { kind, targetId, hidden, reason, actorId } = input;
    // Only the request that changes the row writes an audit event, including under concurrent requests.
    const { count } = hidden
      ? await tx.retailCatalogVisibilityBlock.createMany({ data: { kind, targetId, reason, actorId }, skipDuplicates: true })
      : await tx.retailCatalogVisibilityBlock.deleteMany({ where: { kind, targetId } });
    if (!count) return { changed: false };
    await tx.retailCatalogAuditEvent.create({ data: { kind, targetId, hidden, reason, actorId } });
    return { changed: true };
  });
}
