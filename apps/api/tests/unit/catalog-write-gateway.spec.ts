import { describe, expect, it, vi } from 'vitest';
import type { Sql } from '@prisma/client/runtime/library';
import {
  CATALOG_WRITE_GATEWAY_CONNECTED,
  createPrismaCatalogWriteGateway,
  type PrismaCatalogGatewayClient,
} from '../../src/services/catalog/catalog-write-gateway';

describe('Prisma catalog write gateway fail-closed boundary', () => {
  it('rejects direct adapter calls while disabled before issuing any Prisma query', () => {
    expect(CATALOG_WRITE_GATEWAY_CONNECTED).toBe(false);
    const queryRaw = vi.fn(async (_query: Sql) => []);
    const client: PrismaCatalogGatewayClient = { $queryRaw: queryRaw };
    const gateway = createPrismaCatalogWriteGateway(client);
    const now = new Date('2026-12-16T10:00:00.000Z');

    const calls = [
      () => gateway.activateOffer({ offerId: 'offer-1', verifiedAt: now }),
      () => gateway.verifyPresentation({
        presentationId: 'presentation-1', volumeMl: 355, packageUnit: 'CAN',
        unitsPerPack: 1, verificationState: 'VERIFIED', verifiedAt: now,
      }),
      () => gateway.appendObservation({
        id: 'observation-1', offerId: 'offer-1', observedAt: now,
        stockState: 'IN_STOCK', priceBrl: 12.5, paymentCondition: 'PIX',
        freshnessUntil: new Date(now.getTime() + 15 * 60 * 1000),
      }),
      () => gateway.appendFreightQuote({
        id: 'quote-1', offerObservationId: 'observation-1', destinationCep: '01310-100',
        quantity: 1, state: 'QUOTED', amountBrl: 0, quotedAt: now, observedAt: now,
        sourceUrl: null, failureCode: null,
      }),
    ];

    for (const call of calls) {
      expect(call).toThrow(/persistence is disabled/i);
    }
    expect(queryRaw).not.toHaveBeenCalled();
  });

  it('rejects integer inputs outside PostgreSQL int4 before issuing a query', () => {
    const queryRaw = vi.fn(async (_query: Sql) => []);
    const gateway = createPrismaCatalogWriteGateway({ $queryRaw: queryRaw });
    const verify = (volumeMl: number | null, unitsPerPack: number | null) =>
      gateway.verifyPresentation({
        presentationId: 'presentation-1', volumeMl, packageUnit: 'CAN',
        unitsPerPack, verificationState: 'VERIFIED', verifiedAt: new Date(),
      });

    expect(() => verify(2_147_483_648, 1)).toThrow(/volumeMl.*int4/i);
    expect(() => verify(355, -2_147_483_649)).toThrow(/unitsPerPack.*int4/i);
    expect(() => gateway.appendFreightQuote({
      id: 'quote-1', offerObservationId: 'observation-1', destinationCep: '01310-100',
      quantity: 2_147_483_648, state: 'QUOTED', amountBrl: 0,
      quotedAt: new Date(), observedAt: new Date(), sourceUrl: null, failureCode: null,
    })).toThrow(/quantity.*int4/i);
    expect(queryRaw).not.toHaveBeenCalled();
  });
});
