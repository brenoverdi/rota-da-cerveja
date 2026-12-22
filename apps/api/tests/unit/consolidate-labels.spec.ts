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

it('matches reviewed producer spellings with the same full recipe, strength and style', () => {
  const a = { ...label('a', 'Cerveja Dortmund Pils 600ml', 4.5), brewery: 'Dortmund', name: 'Pils', style: 'Premium Lager' };
  const b = { ...label('b', 'Cerveja Dortmund Pils 600ml', 4.5), brewery: 'Cervejaria Dortmund', name: 'Pils', style: 'Premium Lager',
    rating: { beerId: 273459, source: 'https://untappd.com/beer/273459', score: 3.7, count: 100, checkedOn: '2026-12-22' } };
  const result = consolidateLabels([a, b]);
  expect(result).toHaveLength(1);
  expect(result[0].id).toBe('b');
  expect(result[0].aliasIds).toContain('a');
  expect(result[0].presentations.flatMap(p => p.offers.map(o => o.id)).sort()).toEqual(['a', 'b']);
});

it('recognizes the explicit style suffix without erasing unverified variants', () => {
  const first = () => ({ ...label('a', 'Cerveja Casa - Teste', 8.6), style: 'Double Hazy IPA' });
  const second = (variant = '') => ({ ...label('b', 'Casa Teste ' + variant + ' Double NEIPA 473ml', 8.6), style: 'Double Hazy IPA' });
  expect(consolidateLabels([first(), second()])).toHaveLength(1);
  for (const variant of ['2025', '#16', 'Pêssego', 'Lote 3', 'Sem Álcool', 'Sem Glúten', 'Barrel Aged', 'Leve 3 e pague 2']) {
    expect(consolidateLabels([first(), second(variant)])).toHaveLength(2);
  }
  for (const conflict of [{ style: 'Hazy IPA' }, { style: null }, { abv: null }, { abv: 8.5 }, { edition: '2026' },
    { brewery: 'Cervejaria Casa' }, { name: 'Outro' }]) {
    expect(consolidateLabels([first(), { ...second(), ...conflict }])).toHaveLength(2);
  }
  expect(consolidateLabels([first(), second()], new Set(['a']))).toHaveLength(2);
  const excluded = first();
  excluded.presentations[0].offers[0].discoveryExcluded = true;
  expect(consolidateLabels([excluded, second()])).toHaveLength(2);
  const rating = { beerId: 1, source: 'https://untappd.com/beer/1', score: 4, count: 50, checkedOn: '2026-12-22' };
  expect(consolidateLabels([{ ...first(), rating: { ...rating, needsReview: true } }, second()])).toHaveLength(2);
  expect(consolidateLabels([{ ...first(), rating }, { ...second(), rating: { ...rating, beerId: 2 } }])).toHaveLength(2);
  const pending = { ...label('c', 'Casa Teste Double Hazy IPA 473ml', 8.6), style: 'Double Hazy IPA',
    rating: { ...rating, beerId: 2, needsReview: true } };
  expect(consolidateLabels([{ ...first(), rating }, second(), pending])).toHaveLength(3);
});
