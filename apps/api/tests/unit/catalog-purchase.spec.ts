import { describe, expect, it } from 'vitest';
import { optimizePurchase, selectBundle } from '../../src/modules/catalog/use-cases/catalog-purchase';
import type { RetailLabel } from '../../src/services/catalog/retail-snapshot';

const line = (labelId: string, cents: number, style: string, rating: number | null) => ({
  labelId, cents, style, rating, name: labelId, brewery: null, presentationId: 'original',
  volumeMl: 473, shop: 'Loja A', shopId: 'a',
});

function label(id: string, offers: { shop: string; price: number }[]): RetailLabel {
  return {
    id, name: id, brewery: null, edition: null, style: 'IPA', abv: 6, indexedAt: '2026-12-17',
    presentations: [{
      id: 'original', volumeMl: 473, container: 'Lata',
      offers: offers.map(({ shop, price }) => ({
        id: id + shop, shop, shopId: shop, name: id, price, stock: 'in_stock', shopLogoUrl: '',
        url: 'https://test.example/' + id, indexedAt: '2026-12-17',
      })),
    }],
  };
}

describe('Premium purchase tools', () => {
  it('reserves enough budget to fill the package before preferring the highest note', () => {
    const choices = [line('Imperial IPA', 9000, 'IPA', 4.8), line('Pilsen', 2500, 'Pilsen', 4),
      line('Sour', 2500, 'Sour', 4.5), line('Stout', 2500, 'Stout', 4.2)];
    expect(selectBundle(choices, 7500, 3, 'rating').map(item => item.name)).toEqual(['Sour', 'Stout', 'Pilsen']);
    expect(selectBundle(choices, 5100, 3, 'price')).toHaveLength(2);
  });

  it('compares equivalent presentations and lists single-store and multi-store subtotals', () => {
    const first = label('IPA', [{ shop: 'a', price: 18 }, { shop: 'b', price: 12 }]);
    const second = label('Sour', [{ shop: 'a', price: 22 }]);
    const original = first.presentations[0];
    first.presentations.push({ ...original, id: 'mini', volumeMl: 220,
      offers: [{ ...original.offers[0], price: 5 }] });
    const result = optimizePurchase([first, second], [
      { labelId: first.id, presentationId: 'original' }, { labelId: second.id },
    ]);
    expect(result.split.cents).toBe(3400);
    expect(result.oneStore?.cents).toBe(4000);
    expect(result.split.rows[0].volumeMl).toBe(473);
  });

  it('does not silently replace an unavailable selected package', () => {
    const first = label('IPA', [{ shop: 'a', price: 18 }]);
    const result = optimizePurchase([first], [{ labelId: first.id, presentationId: 'retired' }]);
    expect(result.split.rows).toEqual([]);
    expect(result.oneStore).toBeNull();
    expect(result.unavailable).toEqual(['IPA']);
  });
});
