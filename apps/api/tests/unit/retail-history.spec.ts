import { describe, expect, it } from 'vitest';
import { indexRetailSnapshot, latestPriceChange, nightlyStockChanges, storeOfferCoverage } from '../../src/services/catalog/retail-history';

const first = '2026-12-16T12:00:00Z';
const second = '2026-12-17T12:00:00Z';
const third = '2026-12-18T12:00:00Z';
const url = 'https://cervejas.example/produto/ipa';
const stores = (name: string, price: number) => [{ name: 'Loja', listing: 'https://cervejas.example/', offers: [{ name, price, url, stock: 'in_stock' as const }] }];

describe('retail indexing history', () => {
  it('counts changed stock only from observations in this collection', () => {
    const offer = (name: string, stock: 'in_stock' | 'out_of_stock', observedAt: string) =>
      ({ name, url: 'https://cervejas.example/produto/' + name, price: 20, observedAt, stock });
    const store = { name: 'Loja', listing: 'https://cervejas.example/' };
    const previous = indexRetailSnapshot([{ ...store, offers: [
      offer('desapareceu', 'in_stock', first), offer('sem-leitura', 'in_stock', first),
      offer('reposto', 'out_of_stock', first), offer('esgotou', 'in_stock', first),
    ] }], undefined, first);
    const current = indexRetailSnapshot([{ ...store, offers: [
      offer('sem-leitura', 'in_stock', first), offer('reposto', 'in_stock', third),
      offer('esgotou', 'out_of_stock', third), offer('estreia', 'in_stock', third),
    ] }], previous, third);
    expect(nightlyStockChanges(previous, current, second)).toEqual({
      inStock: 2, newlyIndexed: 1, backInStock: 1, noLongerInStock: 1, unconfirmed: 2, pricesChanged: 0,
    });
  });

  it('keeps the first observed date through repricing and temporary catalogue removal', () => {
    const initial = { schemaVersion: 2, collectedAt: first, stores: stores('IPA 2026', 25) };
    const lowered = indexRetailSnapshot(stores('IPA 2026', 21), initial, second);
    expect(lowered.stores[0].offers[0]).toMatchObject({ indexedAt: first, lastPriceDropAt: second });
    const empty = indexRetailSnapshot([], lowered, second);
    const back = indexRetailSnapshot(stores('IPA 2026', 24), empty, third);
    expect(back.stores[0].offers[0]).toMatchObject({ indexedAt: first, lastPriceDropAt: second });
  });

  it('starts a new index entry when a product URL is reused for another edition', () => {
    const initial = indexRetailSnapshot(stores('IPA 2026', 25), undefined, first);
    const next = indexRetailSnapshot(stores('IPA 2027', 21), initial, second);
    expect(next.stores[0].offers[0].indexedAt).toBe(second);
    expect(next.stores[0].offers[0].lastPriceDropAt).toBeUndefined();
  });
});

it('separates stale stock, known prices and the last confirmed price change', () => {
  const store = { name: 'Loja', listing: 'https://cervejas.example/' };
  const offer = (name: string, price: number, stock: 'in_stock' | 'out_of_stock' | 'unknown', observedAt: string) =>
    ({ name, price, stock, observedAt, url: store.listing + name });
  const initial = indexRetailSnapshot([{ ...store, offers: [
    offer('red', 25, 'in_stock', first),
    offer('stout', 20, 'in_stock', first),
    offer('pilsen', 18, 'in_stock', first),
  ] }], undefined, first);
  const updated = indexRetailSnapshot([{ ...store, offers: [
    offer('red', 22, 'in_stock', third),
    offer('stout', 23, 'out_of_stock', third),
    offer('sour', 32, 'unknown', third),
    offer('pilsen', 18, 'in_stock', first),
  ] }], initial, third);
  expect(storeOfferCoverage(updated.stores[0].offers, updated.history, Date.parse(third))).toEqual({
    stock: { total: 4, confirmed: 2, inStock: 1, soldOut: 1, pending: 2 },
    prices: { total: 4, confirmed: 3, pending: 1, increases: 1, decreases: 1 },
  });
  const [red, , sour] = updated.stores[0].offers;
  expect(latestPriceChange(red, updated.history, Date.parse(third))).toEqual({ beforeCents: 2500, afterCents: 2200, at: third });
  expect(latestPriceChange(sour, updated.history, Date.parse(third))).toBeNull();
  expect(latestPriceChange(red, updated.history, Date.parse(third) + 8 * 86400000)).toBeNull();
});
