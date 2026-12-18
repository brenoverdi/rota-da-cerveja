import { describe, expect, it } from 'vitest';
import { catalogDate, nextCatalogMidnight } from '../../src/services/catalog/catalog-clock';

describe('catalog day in Brasília', () => {
  it('switches the cache and collection day together at midnight', () => {
    const midnight = Date.parse('2026-12-18T03:00:00Z');
    expect(catalogDate(midnight - 1)).toBe('2026-12-17');
    expect(catalogDate(midnight)).toBe('2026-12-18');
    expect(nextCatalogMidnight(midnight - 1)).toBe(midnight);
    expect(nextCatalogMidnight(midnight)).toBe(Date.parse('2026-12-19T03:00:00Z'));
  });
});
