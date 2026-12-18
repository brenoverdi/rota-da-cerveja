import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { backofficeDashboard, backofficeOffers } from '../../src/modules/backoffice/use-cases/backoffice';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';
import { listCatalogVisibilityBlocks } from '../../src/services/db/catalog/catalog-visibility.db';

vi.mock('../../src/services/prisma', () => ({ default: { user: { count: vi.fn(async () => 0) } } }));
vi.mock('../../src/services/db/billing/stripe-webhooks.db', () => ({ recentStripeWebhooks: vi.fn(async () => []) }));
vi.mock('../../src/services/db/catalog/catalog-corrections.db', () => ({
  listCatalogCorrections: vi.fn(async () => []),
  listBackofficeChanges: vi.fn(async () => []),
}));
vi.mock('../../src/services/db/catalog/catalog-visibility.db', () => ({
  listCatalogVisibilityBlocks: vi.fn(async () => []),
  listCatalogAuditEvents: vi.fn(async () => []),
}));

it('reports observed stock and prices separately from public label ratings and exposes the same gaps in offers', async () => {
  const first = publicCatalogSources.find(shop => shop.id === 'grab-beer')!;
  const second = publicCatalogSources.find(shop => shop.id === 'delibeery')!;
  const now = '2026-12-17T17:00:00Z';
  const recent = '2026-12-17T12:00:00Z';
  const old = '2026-12-15T12:00:00Z';
  const stock = 'in_stock' as const;
  const makeOffer = (listing: string, slug: string, name: string, observedAt = recent) => ({
    url: new URL('/teste/' + slug, listing).href, name, stock, price: 25,
    imageUrl: 'https://images.example/' + slug + '.jpg', observedAt,
  });
  const can = makeOffer(first.listing, 'lata', 'Aurora Lata 473 ml');
  const bottle = makeOffer(first.listing, 'garrafa', 'Aurora Garrafa 500 ml');
  const otherStore = makeOffer(second.listing, 'outra-lata', 'Aurora Lata 500 ml');
  const expired = makeOffer(first.listing, 'antiga', 'Stout antiga', old);
  const review = Object.fromEntries([can, bottle, otherStore].map(offer => [offer.url, {
    offerName: offer.name, offerImageUrl: offer.imageUrl, beerId: 123, beerName: 'Aurora',
    brewery: 'Praça', style: 'IPA', abv: 6, score: 4.1, count: 32, checkedOn: '2026-12-17',
    source: 'https://untappd.com/b/praca-aurora/123',
  }]));
  const folder = await mkdtemp(join(tmpdir(), 'rota-coverage-test-'));
  const snapshot = join(folder, 'stock.json');
  const ratings = join(folder, 'ratings.json');
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
  try {
    await writeFile(snapshot, JSON.stringify({
      schemaVersion: 2, collectedAt: now, stores: [
        { listing: first.listing, offers: [can, bottle, expired] },
        { listing: second.listing, offers: [otherStore] },
      ],
    }));
    await writeFile(ratings, JSON.stringify(review));
    vi.stubEnv('ROTA_CATALOG_SNAPSHOT_PATH', snapshot);
    vi.stubEnv('ROTA_CATALOG_RATINGS_PATH', ratings);
    vi.stubEnv('ROTA_CATALOG_DISCOVERED_RATINGS_PATH', join(folder, 'unused.json'));
    const overview = await backofficeDashboard();
    const { backofficeRatingQueue } = await import('../../src/modules/backoffice/use-cases/backoffice');
    expect((await backofficeRatingQueue()).rows).toEqual([]);
    expect(overview.ratings).toMatchObject({ total: 1, rated: 1 });
    expect(overview.shops.find(shop => shop.id === first.id)).toMatchObject({
      stock: { total: 3, confirmed: 2, pending: 1 },
      prices: { total: 3, confirmed: 2, pending: 1 },
      ratings: { total: 1, rated: 1 },
    });
    const base = { shopId: first.id, q: '', page: 1 };
    for (const mode of ['stock-pending', 'price-pending'] as const) {
      expect(await backofficeOffers({ ...base, mode })).toMatchObject({
        total: 1, rows: [{ url: expired.url, stock: 'unknown', priceConfirmed: false }],
      });
    }
    vi.mocked(listCatalogVisibilityBlocks).mockResolvedValue([{ kind: 'rating', targetId: '123', actorId: 1, reason: 'Nota em conferência', createdAt: new Date(now) }]);
    const queue = await backofficeRatingQueue();
    expect(queue.rows).toHaveLength(1);
    expect(queue.rows[0]).toMatchObject({ stores: 2, beerId: null, source: null });
    expect(await backofficeOffers({ ...base, mode: 'unrated' })).toMatchObject({ total: 2 });
  } finally {
    vi.mocked(listCatalogVisibilityBlocks).mockResolvedValue([]);
    vi.unstubAllEnvs();
    clock.mockRestore();
    await Promise.all([snapshot, ratings].map(file => unlink(file).catch(() => undefined)));
    await rmdir(folder);
  }
});
