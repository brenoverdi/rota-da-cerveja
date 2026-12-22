import { retailProductPhoto } from '../../src/services/catalog/retail-product-photo';
import { createHash } from 'node:crypto';
import { ratingCoverage, ratingCoverageByShop, ratingGap } from '../../src/modules/backoffice/use-cases/rating-coverage';
import { mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { repairRetailText } from '../../src/services/catalog-adapters/beer-metadata';
import { reviewedLabels } from '../../src/services/catalog-adapters/reviewed-labels';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';
import { currentRetailRating, groupRetailOffers, readRetailCatalog, retailCatalogRevision } from '../../src/services/catalog/retail-snapshot';
import { retailOfferFingerprint, type RetailCorrection } from '../../src/services/catalog/retail-corrections';
import { findRetailDestination, labelDetails } from '../../src/modules/catalog/use-cases/catalog-view';

const example = reviewedLabels[1];
const [bcs, vitrine] = example.offers;
const stock = 'in_stock' as const;
const snapshot = {
  schemaVersion: 2,
  collectedAt: '2026-12-17T00:00:00Z',
  stores: [
    { name: 'Beer Club Store', listing: publicCatalogSources.find(shop => shop.id === 'beer-club-store')!.listing, offers: [{ ...bcs, price: 24, stock }] },
    { name: 'Vitrine da Cerveja', listing: publicCatalogSources.find(shop => shop.id === 'vitrine-da-cerveja')!.listing, offers: [{ ...vitrine, price: 23.50, stock }] },
  ],
};
const review = {
  offerName: bcs.name, offerImageUrl: bcs.imageUrl, beerId: 6224094, beerName: 'Hazy IPA',
  brewery: 'Cervejaria Dogma', source: 'https://untappd.com/b/cervejaria-dogma-hazy-ipa/6224094',
  score: 3.86, count: 819, checkedOn: '2026-12-17',
};

describe('commercial retail comparison', () => {
  it('keeps saved presentations attached to their own volume when reviews link two shops', () => {
    const offers = [355, 473].map(ml => ({
      ...bcs, url: new URL('/teste-' + ml, bcs.url).href, name: 'Dogma Hazy IPA Lata ' + ml + 'ml',
      stock, price: 25,
    }));
    const source = { ...snapshot, stores: [{ ...snapshot.stores[0], offers }] };
    const previous = groupRetailOffers(source, {}).flatMap(label => label.presentations);
    const matches = Object.fromEntries(offers.map(o => [o.url, { ...review, offerName: o.name }]));
    const [linked] = groupRetailOffers(source, matches);
    expect(linked.rating?.beerId).toBe(review.beerId);
    expect(linked.presentations).toHaveLength(2);
    for (const pack of previous) {
      expect(linked.presentations.filter(p => p.aliasIds?.includes(pack.id)).map(p => p.volumeMl)).toEqual([pack.volumeMl]);
    }
  });

  it('keeps stores with no visible offers in monitoring and out of the public filters', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'rota-catalog-'));
    const file = join(folder, 'snapshot.json');
    const changed = structuredClone(snapshot);
    changed.stores[1].offers = [];
    await writeFile(file, JSON.stringify(changed));
    vi.stubEnv('ROTA_CATALOG_SNAPSHOT_PATH', file);
    try {
      const current = await readRetailCatalog();
      expect(current.shops.map(shop => shop.id)).toEqual(['beer-club-store']);
      expect(current.storeReports.find(shop => shop.id === 'vitrine-da-cerveja')?.offers).toBe(0);
      const hidden = await readRetailCatalog([{ kind: 'shop', targetId: 'beer-club-store' }]);
      expect(hidden.shops).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      await unlink(file);
      await rmdir(folder);
    }
  });

  it('ignores historical offers from a supermarket removed from the source directory', () => {
    const listing = 'https://www.giassi.com.br/bebidas-alcoolicas/cervejas/artesanais';
    const offer = { name: 'Cerveja Pilsen Garrafa 600ml', url: 'https://www.giassi.com.br/cerveja-pilsen/p', price: 4, stock };
    const oldSnapshot = { ...snapshot, stores: [...snapshot.stores, { name: 'Giassi Supermercados', listing, offers: [offer] }] };
    const labels = groupRetailOffers(oldSnapshot, {});
    expect(labels).toEqual(groupRetailOffers(snapshot, {}));
    expect(labels.flatMap(label => label.presentations.flatMap(presentation => presentation.offers)).map(item => item.url))
      .not.toContain(offer.url);
  });

  it('lists reviewed equivalent cans together and attaches the exact Untappd record', () => {
    const [label, extra] = groupRetailOffers(snapshot, { [bcs.url]: review });
    expect(extra).toBeUndefined();
    expect(label.rating).toMatchObject({ beerId: 6224094, score: 3.86 });
    expect(label).toMatchObject({ abv: 6.2, style: 'Hazy IPA', indexedAt: snapshot.collectedAt });
    expect(label.presentations).toHaveLength(1);
    expect(label.presentations[0]).toMatchObject({ volumeMl: 355, container: 'Lata' });
    expect(label.presentations[0].offers.map(offer => offer.price)).toEqual([23.50, 24]);
  });

  it('keeps a different advertised recipe out of the verified Estigma comparison', () => {
    const [estigma, excluded] = reviewedLabels[0].offers;
    const changed = structuredClone(snapshot);
    changed.stores[0].offers = [{ ...estigma, price: 46, stock }];
    changed.stores[1].offers = [{ ...excluded, price: 45.9, stock }];
    const labels = groupRetailOffers(changed, {});
    expect(labels).toHaveLength(2);
    expect(labels.every(label => label.presentations[0].offers.length === 1)).toBe(true);
  });

  it('isolates a changed listing and declines the previous rating and non-matching Untappd IDs', () => {
    const edited = structuredClone(snapshot);
    edited.stores[0].offers[0].imageUrl = 'https://retailer.example/different-edition.png';
    const labels = groupRetailOffers(edited, { [bcs.url]: review });
    expect(labels).toHaveLength(2);
    expect(labels.every(label => !label.rating)).toBe(true);
    const [label] = groupRetailOffers(snapshot, { [bcs.url]: { ...review, beerId: 100 } });
    expect(label.rating).toBeUndefined();
  });

  it('accepts a new verified binding when a store changes a previously reviewed offer', () => {
    const updated = structuredClone(snapshot);
    const imageUrl = 'https://retailer.example/current-product.png';
    updated.stores[0].offers[0].imageUrl = imageUrl;
    const rechecked = { ...review, offerImageUrl: imageUrl, checkedOn: '2026-12-18' };
    const labels = groupRetailOffers(updated, { [bcs.url]: review }, { [bcs.url]: rechecked });
    expect(labels.find(label => label.rating)?.rating).toMatchObject({ beerId: review.beerId, checkedOn: '2026-12-18' });
  });

  it('does not expose raw offer URLs or paid-only destinations in the free plan', () => {
    const [label] = groupRetailOffers(snapshot, {});
    const offers = label.presentations[0].offers;
    offers.push({ ...offers[0], id: 'hidden', price: 0.01, shop: 'Outra loja' });
    const free = labelDetails(label, false);
    expect(free.presentations[0].hiddenOffers).toBe(1);
    expect(free.presentations[0].offers[0]).not.toHaveProperty('url');
    expect(() => findRetailDestination(label, 'hidden', false)).toThrow('indisponível');
    expect(labelDetails(label, true).presentations[0].offers).toHaveLength(3);
    expect(findRetailDestination(label, 'hidden', true)).toBe(offers[0].url);
    label.presentations.push({...label.presentations[0], volumeMl: 750,
      offers: [{...offers[0], id:'large', price:999}, {...offers[0], id:'second', price:998}]});
    const restricted = labelDetails(label, false).presentations.flatMap(p => p.offers);
    expect(restricted.map(o => o.price)).toEqual([999,998]);
    expect(() => findRetailDestination(label, offers[0].id, false)).toThrow('indisponível');
    expect(labelDetails(label, true).presentations.flatMap(p => p.offers)).toHaveLength(5);
  });
});

it('expires public stock but keeps the last confirmed score and its original date through a failed refresh', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'rota-fresh-'));
  const file = join(folder, 'snapshot.json');
  const ratings = join(folder, 'ratings.json');
  const source = structuredClone(snapshot);
  source.stores[1].offers = [];
  await writeFile(file, JSON.stringify(source));
  await writeFile(ratings, JSON.stringify({ [bcs.url]: { ...review, checkedOn: '2026-12-10' } }));
  vi.stubEnv('ROTA_CATALOG_SNAPSHOT_PATH', file);
  vi.stubEnv('ROTA_CATALOG_RATINGS_PATH', ratings);
  vi.stubEnv('ROTA_CATALOG_DISCOVERED_RATINGS_PATH', join(folder, 'missing.json'));
  try {
    const now = Date.parse(snapshot.collectedAt);
    const [active] = (await readRetailCatalog([], true, now)).labels;
    expect(active.rating).toMatchObject({ beerId: review.beerId, score: review.score, checkedOn: '2026-12-10', stale: true });
    expect(ratingGap(active)).toBe('Revalidar nota');
    expect(ratingCoverage([active])).toMatchObject({ rated: 1, stale: 1, refresh: 0 });
    expect((await readRetailCatalog([], true, now, true)).labels[0].rating?.score).toBe(review.score);
    expect((await readRetailCatalog([], true, now + 36 * 3600000)).labels).toHaveLength(0);
    expect((await readRetailCatalog()).labels).toHaveLength(1);
    Object.assign(source.stores[0].offers[0], { stock: 'out_of_stock' });
    await writeFile(file, JSON.stringify(source));
    expect((await readRetailCatalog([], true, now)).labels).toHaveLength(0);
  } finally {
    vi.unstubAllEnvs();
    await unlink(file);
    await unlink(ratings);
    await rmdir(folder);
  }
});

it('keeps failures and invalid dates from replacing evidence and respects review and moderation', async () => {
  const now = Date.parse(snapshot.collectedAt);
  const observed = { ...review, checkedOn: '2026-12-14', verifiedAt: now - 72 * 3600000 };
  const read = async (entry = observed, change = {}, hidden = false) => {
    const blocks = hidden ? [{ kind: 'rating', targetId: String(entry.beerId) }] : [];
    return (await readRetailCatalog(blocks, true, now, false, [], {
      data: [snapshot, { [bcs.url]: entry }, { updates: { [entry.beerId]: change } }, {}],
    })).labels[0].rating;
  };
  expect(await read(observed, { attemptedAt: now })).toMatchObject({ stale: true, score: review.score, verifiedAt: observed.verifiedAt });
  const update = { verifiedAt: now, score: 3.92, count: review.count + 1, checkedOn: review.checkedOn };
  expect(await read(observed, { ...update, verifiedAt: now + 1 })).toMatchObject({ stale: true, score: review.score });
  expect(await read(observed, { ...update, checkedOn: 'invalid' })).toMatchObject({ stale: true, score: review.score });
  expect(await read(observed, update)).toMatchObject(update);
  expect((await read(observed, update))?.stale).toBeFalsy();
  expect((await read({ ...observed, verifiedAt: now + 1 }))?.score).toBeNull();
  expect(await read(Object.assign({}, observed, { needsReview: true }), update)).toBeUndefined();
  expect(await read(observed, update, true)).toBeUndefined();
});

it('counts active labels once across shops and distinguishes missing data from expired scores', () => {
  const [label] = groupRetailOffers(snapshot, {});
  const ready = { ...label, style: 'IPA', brewery: 'Praça', abv: 0 };
  const rating = { beerId: 123, source: 'https://untappd.com/b/praca/123', score: 3.8, count: 15, checkedOn: '2026-12-17' };
  const missing = { ...ready, style: null };
  expect(ratingGap(missing)).toBe('Conferir estilo');
  expect(ratingCoverage([ready, missing, { ...ready, rating }, { ...ready, rating: { ...rating, score: null } }]))
    .toEqual({ total: 4, pending: 1, missingData: 1, rated: 1, stale: 0, refresh: 1 });
});

it('separates cached searches when the list of shops changes for the same snapshot', async () => {
  const revision = await retailCatalogRevision();
  const previous = publicCatalogSources.filter(source => source.id !== 'chopp-sm');
  expect(previous.length).toBeLessThan(publicCatalogSources.length);
  expect(revision.sources).not.toBe(createHash('sha256').update(JSON.stringify(previous)).digest('hex'));
  expect(revision.sources).toBe((await retailCatalogRevision()).sources);
});

it('counts two presentations in the same store as one rated label in each shop', () => {
  const [label] = groupRetailOffers(snapshot, {});
  const presentation = label.presentations[0];
  const [offer] = presentation.offers;
  const verifiedAt = Date.parse('2026-12-17T17:00:00Z');
  const rating = { beerId: 123, source: 'https://untappd.com/b/praca/123', score: 3.8, count: 15, checkedOn: '2026-12-17', verifiedAt };
  const merged = { ...label, rating, presentations: [
    presentation, { ...presentation, id: 'outra-lata', offers: [offer, { ...offer, shopId: 'outra-loja' }] },
  ] };
  const byShop = ratingCoverageByShop([merged]);
  expect(byShop.get(offer.shopId)).toMatchObject({ total: 1, rated: 1 });
  expect(byShop.get('outra-loja')).toMatchObject({ total: 1, rated: 1 });
  expect(currentRetailRating(rating, verifiedAt + 72 * 3600000)).toBe(false);
  expect(currentRetailRating(rating, verifiedAt - 1000)).toBe(false);
  expect(currentRetailRating(rating, verifiedAt + 71 * 3600000)).toBe(true);
});

it('publishes a current manual observation without merging editions and drops overrides if the offer changes', async () => {
  const folder = await mkdtemp(join(tmpdir(), 'rota-manual-'));
  const file = join(folder, 'snapshot.json');
  const current = structuredClone(snapshot);
  const updatedAt = new Date('2026-12-17T12:00:00Z');
  Object.assign(current.stores[0].offers[0], { stock: 'unknown' });
  current.stores[1].offers = [];
  const [label] = groupRetailOffers(current, {});
  const [offer] = label.presentations[0].offers;
  const entries = [
    { kind: 'stock', value: { kind: 'stock', availability: 'in_stock', priceCents: 2499 } },
    { kind: 'name', value: { kind: 'name', name: 'Nome conferido' } },
    { kind: 'rating', value: { kind: 'rating', source: review.source, score: 3.9, count: 821, exactEdition: true } },
  ] satisfies Pick<RetailCorrection, 'kind' | 'value'>[];
  const corrections = entries.map(entry => ({ ...entry, offerId: offer.id, fingerprint: offer.sourceFingerprint, updatedAt }));
  vi.stubEnv('ROTA_CATALOG_SNAPSHOT_PATH', file);
  vi.stubEnv('ROTA_CATALOG_RATINGS_PATH', join(folder, 'unused.json'));
  vi.stubEnv('ROTA_CATALOG_DISCOVERED_RATINGS_PATH', join(folder, 'unused.json'));
  const now = updatedAt.getTime() + 1000;
  try {
    await writeFile(file, JSON.stringify(current));
    expect((await readRetailCatalog([], true, now)).labels).toEqual([]);
    const [active] = (await readRetailCatalog([], true, now, false, corrections)).labels;
    expect(active).toMatchObject({ id: label.id, name: 'Nome conferido', rating: { beerId: review.beerId, score: 3.9 } });
    expect(active.presentations[0].offers[0]).toMatchObject({ price: 24.99, manualStock: true, stock: 'in_stock' });
    expect((await readRetailCatalog([{ kind: 'offer', targetId: offer.id }], true, now, false, corrections)).labels).toEqual([]);
    expect((await readRetailCatalog([], true, updatedAt.getTime() + 36 * 3600000, false, corrections)).labels).toEqual([]);

    Object.assign(current.stores[0].offers[0], { missingSince: new Date(now).toISOString() });
    await writeFile(file, JSON.stringify(current));
    expect((await readRetailCatalog([], true, now, false, corrections)).labels).toEqual([]);

    Object.assign(current.stores[0].offers[0], { imageUrl: 'https://retailer.example/a-different-edition.png' });
    await writeFile(file, JSON.stringify(current));
    const [changed] = (await readRetailCatalog([], false, now, false, corrections)).labels;
    expect(changed.name).not.toBe('Nome conferido');
    expect(changed.rating).toBeUndefined();
  } finally {
    vi.unstubAllEnvs();
    await unlink(file);
    await rmdir(folder);
  }
});


it('fills only missing metadata while the observed offer identity is still current', () => {
  const product = { name: 'Cerveja Exemplo - Edição 2026', abv: 6, price: 24, stock,
    url: 'https://beerclubstore.com/products/teste-edicao-2026' };
  const make = (name: string) => ({
    ...snapshot, stores: [{ ...snapshot.stores[0], offers: [{ ...product, name }] }],
  });
  const observation = { source: product.url, fingerprint: retailOfferFingerprint(product),
    checkedAt: snapshot.collectedAt, style: 'Brown Ale', abv: 8 };
  const observations = { [product.url]: observation };
  const [label] = groupRetailOffers(make(product.name), {}, {}, observations);
  expect(label).toMatchObject({ abv: 6, style: 'Brown Ale' });
  expect(label.rating).toBeUndefined();
  const [changed] = groupRetailOffers(make('Cerveja Exemplo - Edição 2025'), {}, {}, observations);
  expect(changed.style).toBeNull();
});

it('repairs Latin-1 mojibake without changing valid titles or edition numbers', () => {
  expect(repairRetailText('ImigraÃ§Ã£o Export 2026')).toBe('Imigração Export 2026');
  expect(repairRetailText('Capitão 2025')).toBe('Capitão 2025');
});

it('rejects store and generic artwork while retaining an alternate photo of the same reviewed label', () => {
  const logo = 'https://assets.betalabs.net/fit-in/256x256/production/gratcellars/extra_fields/74/phpbheuC71788534831.png';
  expect(retailProductPhoto(logo)).toBeUndefined();
  expect(retailProductPhoto('https://cdn.example.com/images/sem-imagem.jpg')).toBeUndefined();
  expect(retailProductPhoto(publicCatalogSources.find(shop => shop.id === 'beer-club-store')!.logoUrl)).toBeUndefined();
  const actualPhoto = 'https://shop.example/215-large_default/hazy-ipa.jpg';
  expect(retailProductPhoto(actualPhoto)).toBe(actualPhoto);

  const changed = structuredClone(snapshot);
  const a = changed.stores[0].offers[0];
  const b = changed.stores[1].offers[0];
  a.imageUrl = logo;
  b.imageUrl = actualPhoto;
  const [label, extra] = groupRetailOffers(changed, {
    [a.url]: { ...review, offerName: a.name, offerImageUrl: a.imageUrl },
    [b.url]: { ...review, offerName: b.name, offerImageUrl: b.imageUrl },
  });
  expect(extra).toBeUndefined();
  expect(label.imageUrl).toBe(actualPhoto);
  expect(label.presentations.flatMap(p => p.offers).map(o => o.imageUrl)).toContain(logo);
});
