import express from 'express';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import offersRouter from '../../src/modules/offers/offers.route';
import shopsRouter from '../../src/modules/shops/shops.route';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';
import { listCatalogVisibilityBlocks } from '../../src/services/db/catalog/catalog-visibility.db';

vi.mock('../../src/services/db/catalog/catalog-corrections.db', () => ({
  listCatalogCorrections: vi.fn(async () => []),
  listBackofficeChanges: vi.fn(async () => []),
}));
vi.mock('../../src/services/db/catalog/catalog-visibility.db', () => ({
  listCatalogVisibilityBlocks: vi.fn(async () => []),
}));

describe('shop directory and verified offers contract', () => {
  const app = express();
  app.use('/api', shopsRouter);
  app.use('/api', offersRouter);

  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;

  beforeAll(async () => {
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('lists the retail sources without claiming their inventory is checked', async () => {
    const response = await fetch(`${baseUrl}/api/shops`);
    const body = await response.json();

    expect(response.status).toBe(200);
    const ids = body.shops.map((shop: { id: string }) => shop.id);
    expect(ids).toEqual(expect.arrayContaining(publicCatalogSources.map(source => source.id)));
    expect(ids).toEqual(expect.arrayContaining(['costi-bebidas', 'hop-door', 'mundo-da-cerveja', 'cellars', 'loja-da-cerveja-br', 'kraken-cervejas-especiais', 'grampian', 'mamae-bebidas', 'vale-beer', 'emporio-telmar']));
    for (const id of ['costi-bebidas', 'cellars', 'grampian', 'kraken-cervejas-especiais', 'emporio-telmar']) {
      expect(body.shops.find((shop: { id: string }) => shop.id === id).directoryStatus).toBe('listed');
    }
    expect(body.shops.find((shop: { id: string }) => shop.id === 'mundo-da-cerveja').directoryStatus).toBe('candidate');
    expect(new Set(ids).size).toBe(ids.length);
    expect(body.shops.every((shop: { countryCode: string }) => shop.countryCode === 'BR')).toBe(true);
    expect(ids).not.toContain('a-loja-da-cerveja-pt');
    expect(body.shops.every((shop: { countryCode: string; websiteUrl: string }) =>
      shop.countryCode === 'BR' && shop.websiteUrl.startsWith('https://'),
    )).toBe(true);
    expect(body.inventoryStatus).toBe('not_checked');
    expect(body.inventoryCheckedAt).toBeNull();
  });

  it('returns no offers until SKU, presentation, stock and freshness are verified', async () => {
    const response = await fetch(`${baseUrl}/api/offers/search?q=IPA`);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.offers).toEqual([]);
    expect(body.status).toBe('no_verified_offers');
    expect(body.verifiedOfferCount).toBe(0);
    expect(body.checkedAt).toBeNull();
    expect(body.message).toContain('SKU/apresentação');
    expect(body.message).toContain('estoque recente');
  });

  it('omits a shop suspended in the backoffice', async () => {
    const shop = publicCatalogSources[0];
    vi.mocked(listCatalogVisibilityBlocks).mockResolvedValueOnce([
      { kind: 'shop', targetId: shop.id, actorId: 1, reason: 'Fonte em revisão', createdAt: new Date() },
    ]);
    const response = await fetch(baseUrl + '/api/shops');
    const body = await response.json();
    expect(body.shops.map((entry: { id: string }) => entry.id)).not.toContain(shop.id);
  });
});
