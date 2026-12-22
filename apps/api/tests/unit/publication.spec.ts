import { describe, expect, it } from 'vitest';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';
import { assertRatingContinuity, preparePublication, priorAdmissions, storeSize } from '../../src/services/catalog/publication';
import { readRetailCatalog } from '../../src/services/catalog/retail-snapshot';
import { isIndividualBeer } from '../../src/services/catalog-adapters/beer-metadata';
import type { RetailSnapshot } from '../../src/services/catalog/retail-history';

const now = Date.parse('2026-12-22T10:00:00Z');
const checkedOn = new Date(now).toISOString();
const shop = publicCatalogSources.find(s => s.id === 'beer-club-store')!;
const origin = new URL(shop.listing).origin;
const offer = { name: 'Cerveja Casa Aurora 2025 473ml', brewery: 'Casa', imageUrl: origin + '/item.png',
  url: origin + '/product/42', stock: 'in_stock' as const, price: 18, abv: 6, observedAt: checkedOn };
const note = { offerName: offer.name, offerImageUrl: offer.imageUrl, beerName: 'Aurora 2025', brewery: 'Casa',
  beerId: 42, source: 'https://untappd.com/b/casa-aurora-2025/42', score: 3.8, count: 123, checkedOn, verifiedAt: now };
function raw(item = offer): RetailSnapshot {
  return { schemaVersion: 2, collectedAt: checkedOn, stores: [{ name: shop.name, listing: shop.listing, offers: [item] }] };
}
function read(snapshot: RetailSnapshot, review?: Partial<typeof note> & { needsReview?: boolean }, inventory = false) {
  return readRetailCatalog([], true, now, false, [], {
    inventory, data: [snapshot, review ? { [offer.url]: { ...note, ...review } } : {}, {}, {}],
  });
}

describe('publication of new beer editions', () => {
  it('distinguishes a quantity promotion from a single beer', () => {
    expect(isIndividualBeer('Pilsner Urquell lata 500 ml — promoção leve 3 e pague 2')).toBe(false);
    expect(isIndividualBeer('Pilsner Urquell lata 500 ml')).toBe(true);
  });

  it('keeps provisional imports for review only, until an exact independently verified match replaces the hint', async () => {
    const provisional = { ...note, needsReview: true, beerId: 99, source: 'https://untappd.com/beer/99', statusUntappd: 'revisao' as const };
    const data = { [offer.url]: provisional };
    expect((await read(raw(), provisional)).labels[0].rating).toBeUndefined();
    expect((await read(raw(), provisional, true)).labels[0].rating?.beerId).toBe(99);
    const fresh = await readRetailCatalog([], true, now, false, [], {
      data: [raw(), data, { matches: { [offer.url]: note } }, {}],
    });
    expect(fresh.labels[0].rating?.beerId).toBe(42);
  });
  it('holds a new edition across successive releases and publishes it only after verification', async () => {
    const input = raw();
    const { labels } = await read(input);
    expect(labels).toHaveLength(1);
    const first = preparePublication(input, labels, new Set(), now);
    expect(first.pendingLabels).toBe(1);
    expect(storeSize(first.snapshot.stores[0])).toBe(1);
    expect(input.stores[0].offers).toEqual([offer]);
    const hidden = await read(first.snapshot);
    expect(hidden.labels).toHaveLength(0);
    expect(hidden.shops).toHaveLength(0);
    const admin = await read(first.snapshot, undefined, true);
    expect(admin.labels).toHaveLength(1);
    expect(admin.pending.size).toBe(1);
    const ledger = priorAdmissions(first.snapshot, labels);
    expect(preparePublication(input, labels, ledger, now).pendingLabels).toBe(1);
    const next = preparePublication(input, (await read(input, {})).labels, ledger, now);
    expect(next.newLabels).toBe(1);
    expect((await read(next.snapshot, {})).labels[0].rating?.score).toBe(3.8);
    expect((await read(next.snapshot, { verifiedAt: now - 73 * 3600000 })).labels[0].rating).toMatchObject({ score: 3.8, stale: true });
  });

  it('blocks loss, ID substitution or rollback on the same live offer even if other ratings increased', async () => {
    const before = (await read(raw(), {})).labels;
    const changedPrice = raw({ ...offer, price: 20 });
    const missing = (await read(changedPrice)).labels;
    const changedId = (await read(raw(), { beerId: 99, source: 'https://untappd.com/beer/99' })).labels;
    const older = (await read(raw(), { verifiedAt: now - 1 })).labels;
    for (const after of [missing, changedId, older]) expect(() => assertRatingContinuity(before, after)).toThrow('Rating regression');
    expect(() => assertRatingContinuity(before, [])).not.toThrow();
    const updated = (await read(changedPrice, { score: 3.79 })).labels;
    expect(() => assertRatingContinuity(before, updated)).not.toThrow();
    const reused = (await read(raw({ ...offer, name: 'Aurora 2026' }))).labels;
    expect(() => assertRatingContinuity(before, reused)).not.toThrow();
  });

  it('admits discovered /beer links only with the same Untappd ID and the observed strength', async () => {
    for (const [source, expected] of [['https://untappd.com/beer/42', 1], ['https://untappd.com/beer/43', 0],
      ['https://untappd.com/beer/42?x=1', 0], ['https://example.org/beer/42', 0]] as const) {
      const found = { ...note, abv: 6, source };
      const { labels } = await readRetailCatalog([], true, now, false, [], {
        data: [raw(), {}, { matches: { [offer.url]: found } }, {}],
      });
      expect(preparePublication(raw(), labels, new Set(), now).newLabels).toBe(expected);
    }
  });

  it('rejects a confirmed import with inconsistent strength', async () => {
    const confirmed = { ...note, statusUntappd: 'confirmada' as const, abv: 7 };
    const { labels } = await readRetailCatalog([], true, now, false, [], {
      data: [raw(), { [offer.url]: confirmed }, {}, {}],
    });
    expect(labels[0].rating).toBeUndefined();
    expect(preparePublication(raw(), labels, new Set(), now).newLabels).toBe(0);
  });

  it('does not trust provisional, expired, wrong edition, hidden, inconsistent or empty ratings', async () => {
    for (const review of [{ needsReview: true }, { verifiedAt: now - 72 * 3600000 }, { beerName: 'Aurora 2024' },
      { abv: 7 }, { source: 'https://untappd.com/b/casa/43' }, { score: 0 }, { count: 0 }]) {
      const first = await read(raw(), review);
      expect(preparePublication(raw(), first.labels, new Set(), now).newLabels).toBe(0);
    }
    const blocked = await readRetailCatalog([{ kind: 'rating', targetId: '42' }], true, now, false, [],
      { data: [raw(), { [offer.url]: note }, {}, {}] });
    expect(preparePublication(raw(), blocked.labels, new Set(), now).newLabels).toBe(0);
  });

  it('keeps existing offers and their history through price changes, stock gaps and ID changes without trusting reused URLs', async () => {
    const old = raw();
    const legacy = priorAdmissions(old, (await read(old)).labels);
    const updated = raw({ ...offer, price: 29 });
    const first = preparePublication(updated, (await read(updated)).labels, legacy, now);
    expect(first.snapshot.stores[0].offers[0].price).toBe(29);
    const missing = raw({ ...offer, observedAt: new Date(now - 37 * 3600000).toISOString() });
    expect((await read(missing, {})).labels).toHaveLength(0);
    const empty = preparePublication(missing, [], legacy, now);
    expect((await read(empty.snapshot)).labels).toHaveLength(0);
    const saved = priorAdmissions(empty.snapshot, []);
    expect(preparePublication(old, (await read(old)).labels, saved, now).pendingLabels).toBe(0);
    const reused = raw({ ...offer, name: 'Cerveja Casa Aurora 2026 473ml' });
    expect(preparePublication(reused, (await read(reused)).labels, saved, now).pendingLabels).toBe(1);
  });
});
