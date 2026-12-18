import { expect, it } from 'vitest';
import { currentStock, reconcileOffers, indexRetailSnapshot } from '../../src/services/catalog/retail-history';

const first = '2026-12-17T03:00:00.000Z';
const second = '2026-12-18T03:00:00.000Z';
const offer = { name: 'IPA 2026', url: 'https://test.example/ipa', stock: 'in_stock' as const, price: 21, observedAt: first };
const old = { offers: [offer], name: 'A', listing: 'https://test.example', checkedAt: first };

it('preserves partial coverage without renewing the age and never infers a sale from a timeout', () => {
  const [retained] = reconcileOffers(old, [], false, second);
  expect(retained).toEqual(offer);
  expect(currentStock(retained, Date.parse(second))).toBe(true);
  expect(currentStock(retained, Date.parse(first) + 36 * 3600000)).toBe(false);
  expect(reconcileOffers(old, [{ ...offer, stock: 'out_of_stock', observedAt: second }], false, second)[0].stock).toBe('out_of_stock');
});

it('suspends after one complete absence, retires after two different scans and restores on reappearance', () => {
  const missing = reconcileOffers(old, [], true, second);
  expect(missing[0].stock).toBe('unknown');
  const absent = { ...old, offers: missing };
  expect(reconcileOffers(absent, [], true, second)).toEqual(missing);
  expect(reconcileOffers(absent, [], true, '2026-12-19T03:00:00.000Z')).toHaveLength(0);
  expect(reconcileOffers(absent, [{ ...offer, observedAt: second }], true, second)[0].stock).toBe('in_stock');
});

it('keeps only real price changes and rejects stale observations', () => {
  const updated = { ...offer, price: 19, observedAt: second };
  expect(reconcileOffers({ ...old, offers: [updated] }, [offer], true, second)[0].price).toBe(19);
  const a = indexRetailSnapshot([old], undefined, first);
  const b = indexRetailSnapshot([{ ...old, offers: [updated] }], a, second);
  const c = indexRetailSnapshot(b.stores, b, second);
  expect(Object.values(c.history!)[0].prices).toEqual([{ at: first, cents: 2100 }, { at: second, cents: 1900 }]);
});
