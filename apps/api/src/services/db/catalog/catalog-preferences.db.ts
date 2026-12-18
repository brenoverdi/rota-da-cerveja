import prisma from '../../prisma';

type Kind = 'wishlist' | 'shop';

export const readCatalogItems = (userId: number) => prisma.retailCatalogSavedItem.findMany({
  where: { userId },
  orderBy: { createdAt: 'desc' },
});

export async function storeCatalogItem(userId: number, kind: Kind, targetId: string, saved: boolean, aliases: string[] = []) {
  if (saved) {
    // Keep the original follow date on retries so old arrivals do not become new alerts.
    await prisma.retailCatalogSavedItem.upsert({
      where: { userId_kind_targetId: { userId, kind, targetId } },
      create: { userId, kind, targetId },
      update: {},
    });
  } else {
    await prisma.retailCatalogSavedItem.deleteMany({ where: { userId, kind, targetId: { in: [targetId, ...aliases] } } });
  }
}
