import { describe, expect, it, vi } from 'vitest';
import {
  activateCatalogOffer,
  appendFreightQuote,
  appendOfferObservation,
  assertObservationInvariant,
  assertFreightQuoteInvariant,
  assertOfferCanBeEnabled,
  CATALOG_WRITE_GATEWAY_CONNECTED,
  OFFER_VERIFICATION_MAX_AGE_MS,
  verifyCatalogPresentation,
  type OfferEvidence,
} from '../../src/services/catalog/catalog-invariants';

const verifiedOffer = (): OfferEvidence => ({
  enabled: false,
  shopSku: 'sku-123',
  productUrl: 'https://shop.example/products/sku-123',
  verificationState: 'VERIFIED',
  verifiedAt: new Date(),
  presentation: {
    volumeMl: 355,
    packageUnit: 'CAN',
    unitsPerPack: 1,
    verificationState: 'VERIFIED',
    verifiedAt: new Date(),
  },
});

describe('catalog offer/freight invariants', () => {
  it('rejects offer activation without verified SKU, URL, and complete presentation', async () => {
    const invalid = verifiedOffer();
    invalid.shopSku = null;
    expect(() => assertOfferCanBeEnabled({ ...invalid, enabled: true })).toThrow('verified store SKU');
    expect(() => assertOfferCanBeEnabled({
      ...verifiedOffer(),
      presentation: { ...verifiedOffer().presentation, packageUnit: 'UNKNOWN' },
    })).toThrow('verified, complete presentation');
  });

  it('blocks Prisma activation until the controlled SQL gateway is connected', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([]);
    const client = { $queryRaw };

    expect(CATALOG_WRITE_GATEWAY_CONNECTED).toBe(false);
    await expect(activateCatalogOffer(client, 'offer-1'))
      .rejects.toThrow('controlled SQL gateway is integrated');
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it('accepts verification exactly at the TTL boundary and rejects stale or future evidence', () => {
    const now = new Date('2026-12-15T12:00:00Z');
    const boundary = verifiedOffer();
    boundary.verifiedAt = new Date(now.getTime() - OFFER_VERIFICATION_MAX_AGE_MS);
    boundary.presentation.verifiedAt = new Date(now.getTime() - OFFER_VERIFICATION_MAX_AGE_MS);
    assertOfferCanBeEnabled(boundary, now);

    const stale = verifiedOffer();
    stale.verifiedAt = new Date(now.getTime() - OFFER_VERIFICATION_MAX_AGE_MS - 1);
    stale.presentation.verifiedAt = new Date(now.getTime() - 1);
    expect(() => assertOfferCanBeEnabled(stale, now)).toThrow('Offer verification is stale');

    const future = verifiedOffer();
    future.verifiedAt = new Date(now.getTime() + 1);
    future.presentation.verifiedAt = new Date(now.getTime() - 1);
    expect(() => assertOfferCanBeEnabled(future, now)).toThrow('no later than now');

    const stalePresentation = verifiedOffer();
    stalePresentation.verifiedAt = new Date(now.getTime() - 1);
    stalePresentation.presentation.verifiedAt = new Date(
      now.getTime() - OFFER_VERIFICATION_MAX_AGE_MS - 1,
    );
    expect(() => assertOfferCanBeEnabled(stalePresentation, now))
      .toThrow('Presentation verification is stale');
  });

  it('does not activate offers with stale or future verifiedAt', async () => {
    for (const verifiedAt of [
      new Date(Date.now() - OFFER_VERIFICATION_MAX_AGE_MS - 1),
      new Date(Date.now() + 60_000),
    ]) {
      const offer = verifiedOffer();
      offer.verifiedAt = verifiedAt;
      expect(() => assertOfferCanBeEnabled({ ...offer, enabled: true })).toThrow();
    }
  });

  it('rejects activation when the presentation verification timestamp is in the future', async () => {
    const offer = verifiedOffer();
    offer.presentation.verifiedAt = new Date(Date.now() + 60_000);
    expect(() => assertOfferCanBeEnabled({ ...offer, enabled: true })).toThrow('no later than now');
  });

  it('rejects activation when the presentation verification is older than the freshness window', async () => {
    const offer = verifiedOffer();
    offer.verifiedAt = new Date();
    offer.presentation.verifiedAt = new Date(Date.now() - OFFER_VERIFICATION_MAX_AGE_MS - 1);
    expect(() => assertOfferCanBeEnabled({ ...offer, enabled: true }))
      .toThrow('Presentation verification is stale');
  });

  it('treats a quoted zero as free and requires amount plus timestamp for quotes', () => {
    expect(() => assertFreightQuoteInvariant({
      state: 'QUOTED', amountBrl: 0, quotedAt: new Date('2026-12-15T10:00:00Z'),
    })).not.toThrow();
    expect(() => assertFreightQuoteInvariant({ state: 'QUOTED', amountBrl: null, quotedAt: null }))
      .toThrow('non-negative amount');
    expect(() => assertFreightQuoteInvariant({
      state: 'UNKNOWN', amountBrl: 5, quotedAt: null,
    })).toThrow('cannot carry an amount');
  });

  it('validates freight states before append-only creation', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([]);
    const client = { $queryRaw };
    const validQuote = {
      offerObservationId: 'obs-1', destinationCep: '01310-100', quantity: 1,
      state: 'QUOTED', amountBrl: 0, quotedAt: new Date('2026-12-15T10:00:00Z'),
      observedAt: new Date('2026-12-15T10:01:00Z'), sourceUrl: null, failureCode: null,
    } as const;
    await expect(appendFreightQuote(client, validQuote))
      .rejects.toThrow('controlled SQL gateway is integrated');
    expect($queryRaw).not.toHaveBeenCalled();
    await expect(appendFreightQuote(client, {
      offerObservationId: 'obs-1', destinationCep: '01310-100', quantity: 1,
      state: 'UNKNOWN', amountBrl: 4, quotedAt: null,
      observedAt: new Date('2026-12-15T10:01:00Z'), sourceUrl: null, failureCode: null,
    })).rejects.toThrow('cannot carry an amount');
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it('blocks direct Prisma observation writes until the controlled SQL gateway is connected', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([]);
    const client = { $queryRaw };
    const observation = {
      observedAt: new Date('2026-12-15T11:00:00Z'),
      stockState: 'IN_STOCK',
      priceBrl: 20,
      paymentCondition: 'PIX',
      freshnessUntil: null,
    } as const;

    expect(() => assertObservationInvariant(observation)).not.toThrow();
    await expect(appendOfferObservation(client, 'offer-1', observation))
      .rejects.toThrow('controlled SQL gateway is integrated');
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it('rejects invalid monetary values, stock states, and payment conditions before write', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([]);
    const client = { $queryRaw };
    const base = {
      observedAt: new Date(), stockState: 'IN_STOCK' as const,
      priceBrl: 0, paymentCondition: 'PIX' as const, freshnessUntil: null,
    };

    await expect(appendOfferObservation(client, 'offer-1', { ...base, priceBrl: -0.01 }))
      .rejects.toThrow('finite and non-negative');
    await expect(appendOfferObservation(client, 'offer-1', { ...base, priceBrl: Number.NaN }))
      .rejects.toThrow('finite and non-negative');
    await expect(appendOfferObservation(client, 'offer-1', { ...base, priceBrl: Number.POSITIVE_INFINITY }))
      .rejects.toThrow('finite and non-negative');
    await expect(appendOfferObservation(client, 'offer-1', { ...base, stockState: 'AVAILABLE' as never }))
      .rejects.toThrow('stockState is invalid');
    await expect(appendOfferObservation(client, 'offer-1', { ...base, paymentCondition: 'CRYPTO' as never }))
      .rejects.toThrow('paymentCondition is invalid');
    expect($queryRaw).not.toHaveBeenCalled();

    expect(() => assertObservationInvariant(base)).not.toThrow();
    await expect(appendOfferObservation(client, 'offer-1', base))
      .rejects.toThrow('controlled SQL gateway is integrated');
    expect($queryRaw).not.toHaveBeenCalled();
  });

  it('keeps presentation verification fail-closed before Prisma is queried', async () => {
    const $queryRaw = vi.fn().mockResolvedValue([]);
    await expect(verifyCatalogPresentation({ $queryRaw }, {
      presentationId: 'presentation-1', volumeMl: 355, packageUnit: 'CAN',
      unitsPerPack: 1, verificationState: 'VERIFIED', verifiedAt: new Date(),
    })).rejects.toThrow('controlled SQL gateway is integrated');
    expect($queryRaw).not.toHaveBeenCalled();
  });
});
