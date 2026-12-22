import { expect, it } from 'vitest';
import { buildSeoCatalog, collections, productPage, sitemapPaths } from '../../src/modules/seo/use-cases/public-pages';
import type { RetailLabel, RetailOffer } from '../../src/services/catalog/retail-snapshot';

const collectedAt = '2026-12-22T11:00:00Z';
const now = Date.parse(collectedAt);

function beer(id: string, brewery: string | null, style: string | null): RetailLabel {
  const offers = [20, 30, 40].map(price => ({
    id: id + price, stock: 'in_stock', price, observedAt: collectedAt, shop: 'Loja',
    url: 'https://loja.example/' + id + price,
  } as RetailOffer));
  return { id, name: 'Clássica', brewery, abv: null, style, edition: null, indexedAt: collectedAt,
    presentations: [{ id, volumeMl: 350, container: 'Lata', offers }] };
}

it('counts all public editions once, independent of style, spelling and sitemap eligibility', () => {
  const labels = [beer('a', 'São Bento', 'IPA'), beer('b', 'Sao Bento', 'IPA'), beer('c', 'São Bento', null),
    beer('d', null, 'Lager'), beer('e', null, null)];
  const data = buildSeoCatalog({ labels, shops: [], collectedAt }, now);
  expect(data.breweries.flatMap(row => row.entries.map(entry => entry.label.id)).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  const page = collections(data, 'cervejarias')!;
  expect(page.description).toContain('5 rótulos');
  expect(page.description).toContain('1 cervejaria identificada');
  expect(page.description).toContain('2 rótulos com cervejaria a confirmar');
  expect(collections(data, 'cervejarias', 'a-confirmar')?.indexable).toBe(false);
  const brewery = collections(data, 'cervejarias', 'sao-bento')!;
  expect(brewery.body).toContain('30,00');
  expect(brewery.body).not.toContain('20,00');
  expect(data.entries).toHaveLength(1);
  expect(sitemapPaths(data)).not.toContain('/cervejarias/a-confirmar');
  expect(productPage(data, 'c')?.indexable).toBe(false);
});

it('keeps stale prices and unverified scores off public pages', () => {
  const label = beer('a', 'Teste', 'IPA');
  label.rating = { score: 3.7, needsReview: true, source: 'https://untappd.com/b/teste/2' } as RetailLabel['rating'];
  const data = buildSeoCatalog({ labels: [label], shops: [], collectedAt }, now + 48 * 3600000);
  const row = collections(data, 'cervejarias', 'teste')!;
  expect(row.body).toContain('Preço a confirmar');
  expect(row.body).not.toContain('Infinity');
  expect(productPage(data, 'a')?.body).not.toContain('untappd.com');
});
