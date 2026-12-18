import prisma from '../../prisma';
import type { CorrectionKind, CorrectionValue } from '../../catalog/retail-corrections';

export function listCatalogCorrections() {
  return prisma.retailCatalogCorrection.findMany({ orderBy: [{ offerId: 'asc' }, { kind: 'asc' }] });
}

export function listBackofficeChanges() {
  return prisma.backofficeChangeEvent.findMany({
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 30,
  });
}

export function saveCatalogCorrection(input: {
  offerId: string; fingerprint: string; kind: CorrectionKind; value?: CorrectionValue; reason: string; actorId: number;
}) {
  const { offerId, fingerprint, kind, value, reason, actorId } = input;
  return prisma.$transaction(async tx => {
    if (value) {
      const current = { fingerprint, value, updatedAt: new Date() };
      await tx.retailCatalogCorrection.upsert({
        where: { offerId_kind: { offerId, kind } },
        create: { offerId, kind, ...current }, update: current,
      });
    } else {
      const { count } = await tx.retailCatalogCorrection.deleteMany({ where: { offerId, kind, fingerprint } });
      if (!count) return { changed: false };
    }
    await tx.backofficeChangeEvent.create({
      data: { area: 'catalog', targetId: offerId, action: (value ? 'set-' : 'reset-') + kind, reason, actorId },
    });
    return { changed: true };
  });
}
