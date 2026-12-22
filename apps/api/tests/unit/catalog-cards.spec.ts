import { expect, it, vi } from 'vitest';
import { catalogCards, listRetailLabels } from '../../src/modules/catalog/use-cases/catalog-view';
import { retailFilters } from '../../src/modules/catalog/use-cases/catalog-filters';

vi.mock('../../src/services/catalog/public-retail-catalog', () => ({
  readPublicRetailCatalog: async () => ({
    shops: [], labels: Array.from({ length: 14 }, (_, i) => ({
      id: String(i), name: i === 12 ? 'IPA 11' : 'IPA ' + i, brewery: 'Casa', abv: i === 12 ? 5.6 : 5.4,
      presentations: [{ volumeMl: 330, offers: [{ id: String(i), name: 'IPA', shop: 'Loja', stock: 'in_stock', price: 10 + i }] }],
    })),
  }),
}));

it('keeps editions across the 12-item boundary together and applies filters before grouping', async () => {
  vi.stubEnv('ROTA_CATALOG_REDIS_URL', undefined);
  try {
    const filters = retailFilters.parse({ sort: 'price' });
    const first = await listRetailLabels(filters, 1, false, true);
    const second = await listRetailLabels(filters, 2, false, true);
    expect(first.results).toMatchObject({ total: 14, cardCount: 13 });
    expect(first.results.labels[11]).toMatchObject({ id: '11', otherEditions: [{ id: '12', price: 22 }] });
    expect(second.results.labels.map(l => l.id)).toEqual(['13']);
    const filtered = await listRetailLabels({ ...filters, minAbv: 5.5 }, undefined, false, true);
    expect(filtered.results.labels.map(l => l.id)).toEqual(['12']);
    expect(filtered.results.labels[0]).not.toHaveProperty('otherEditions');
    const flat = await listRetailLabels(filters, 2);
    expect(flat.results.labels.map(l => l.id)).toEqual(['12', '13']);
  } finally {
    vi.unstubAllEnvs();
  }
});

it('groups identical headings before pagination without transferring edition data', () => {
  const a = { id: 'a', brewery: 'BrewDog', name: 'Punk IPA', abv: 5.4, rating: 3.7, price: 26.95 };
  const b = { id: 'b', brewery: 'Brewdog', name: 'Punk IPA', abv: null, price: 43 };
  const c = { ...a, id: 'c', abv: 5.6, price: 33 };
  const zero = { ...a, id: 'zero', name: 'Punk IPA Sem Álcool', abv: 0.5 };
  const other = { ...b, id: 'other', brewery: 'Outra' };
  const unknown = { ...b, id: 'd', brewery: null };
  const rows = [a, zero, other, unknown, b, c];
  const cards = catalogCards(rows);
  expect(cards).toEqual([{ ...a, otherEditions: [b, c] }, zero, other, unknown]);
  expect(a).not.toHaveProperty('otherEditions');
  expect(catalogCards([b, a])).toEqual([{ ...b, otherEditions: [a] }]);
  expect(catalogCards([unknown, { ...unknown, id: 'e' }])).toHaveLength(2);
});
