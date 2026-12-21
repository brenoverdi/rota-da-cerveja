import { expect, it } from 'vitest';
import { consolidateLabels } from '../../src/services/catalog/consolidate-labels';
import type { RetailLabel, RetailOffer } from '../../src/services/catalog/retail-snapshot';

function label(id: string, name: string, abv: number | null = 5): RetailLabel {
  const offer = { id, name, stock: 'in_stock', price: 12 } as RetailOffer;
  return { id, name: 'Teste', brewery: 'Casa', abv, style: 'IPA', edition: null, indexedAt: '2026-12-01',
    presentations: [{ id, volumeMl: 350, container: 'Lata', offers: [offer] }] };
}

it('keeps every offer and package alias, regardless of retailer syntax', () => {
  const a = label('a', 'Lata Cerveja Casa Teste 350 ml');
  const b = label('b', 'Cj. Casa - Teste Lt 350ml');
  const c = label('c', 'Teste 330ml Longneck - Casa');
  c.presentations[0].volumeMl = 330;
  c.presentations[0].container = 'Garrafa';
  const result = consolidateLabels([b, a, c]);
  expect(result).toHaveLength(1);
  expect(result[0].presentations).toHaveLength(2);
  expect(result[0].presentations[0].aliasIds).toEqual(['b']);
  expect(result[0].presentations.flatMap(p => p.offers.map(o => o.id)).sort()).toEqual(['a', 'b', 'c']);
  expect(result[0].aliasIds).toEqual(['b', 'c']);
});

it('does not bridge conflicting strengths using an unknown one', () => {
  expect(consolidateLabels([4.6, null, 3.8].map((v,i) => label(String(i), 'Casa Teste', v)))).toHaveLength(3);
});

it('keeps recipe markers even when the display name is the same', () => {
  const variants = ['', '2024', '2025', '#1', '#2', '0,0% 350ml', 'Sem Glúten', 'Manga', 'Goiaba', 'Batch 4'];
  expect(consolidateLabels(variants.map((v,i) => label(String(i), 'Casa Teste ' + v)))).toHaveLength(variants.length);
});

it('does not propagate an unconfirmed score across shops or join conflicting beer IDs', () => {
  const a = label('a', 'Casa Teste');
  a.rating = { beerId: 1, source: 'https://untappd.com/beer/1', score: 4, count: 50, checkedOn: '2026-12-01', needsReview: true };
  const b = label('b', 'Casa Teste');
  b.rating = { ...a.rating, beerId: 2 };
  expect(consolidateLabels([a,b])).toHaveLength(2);
  const merged = consolidateLabels([a,label('c', 'Casa Teste')]);
  expect(merged).toHaveLength(1);
  expect(merged[0].rating).toBeUndefined();
});
