import { describe, expect, it, vi } from 'vitest';
import { readPublicRetailCatalog } from '../../src/services/catalog/public-retail-catalog';
import { retailArrivals } from '../../src/modules/catalog/use-cases/catalog-view';

vi.mock('../../src/services/catalog/public-retail-catalog', () => ({ readPublicRetailCatalog: vi.fn() }));

describe('shop arrivals', () => {
  it('keeps new entries visible to followers after they leave the active snapshot', async () => {
    const indexedAt = '2026-12-17T14:00:00.000Z';
    const offer = (title: string, lastPrice: number) => ({ title, lastPrice, indexedAt });
    vi.mocked(readPublicRetailCatalog).mockResolvedValue({
      labels: [],
      collectedAt: indexedAt,
      shops: [
        { id: 'one', name: 'Uma loja', logoUrl: '', websiteUrl: 'https://one.example/' },
        { id: 'two', name: 'Outra loja', logoUrl: '', websiteUrl: 'https://two.example/' },
      ],
      history: {
        'https://one.example/ipa\nipa': offer('IPA', 20),
        'https://two.example/lager\nlager': offer('Lager', 15),
      },
      storeReports: [],
    });
    const { entries } = await retailArrivals(['one'], '2026-12-17T13:00:00.000Z');
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ name: 'IPA', shopId: 'one', labelId: null, indexedAt });
    expect(entries[0].id).toMatch(/^[a-f0-9]{24}$/);
    expect((await retailArrivals(['one'], indexedAt)).entries).toEqual([]);
  });
});
