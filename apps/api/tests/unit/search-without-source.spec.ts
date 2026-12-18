import 'reflect-metadata';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/db/beers/beers.db', () => ({
  slugify: (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 200),
  findSearchableBeerDetailsByIds: vi.fn(),
  recordSearchHistory: vi.fn(),
  upsertBeer: vi.fn(),
}));
vi.mock('../../src/services/db/users/users.db', () => ({
  getUserById: vi.fn(),
}));
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { generateContent: vi.fn() };
  },
}));

import * as beersDb from '../../src/services/db/beers/beers.db';
import { SearchBeersUseCase } from '../../src/modules/beers/use-cases/_search';

describe('beer search while catalog sources are disabled', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns existing known fields without overwriting them or reading Untappd columns', async () => {
    vi.mocked(beersDb.findSearchableBeerDetailsByIds).mockResolvedValue([{
      id: 'known-label',
      beerName: 'Known Label',
      brewery: 'Known Brewery',
      style: 'Porter',
      abv: 6.1,
      ibu: 42,
      description: 'Known description',
    }] as never);

    const result = await new SearchBeersUseCase().execute('Known Label', undefined, undefined);

    expect(result.results[0]).toMatchObject({
      beer_name: 'Known Label', brewery: 'Known Brewery', style: 'Porter',
      abv: 6.1, ibu: 42, description: 'Known description',
    });
    expect(beersDb.upsertBeer).not.toHaveBeenCalled();
    expect(beersDb.findSearchableBeerDetailsByIds).toHaveBeenCalledWith(['known-label']);
  });

  it('returns an empty placeholder for a new name but never persists it', async () => {
    vi.mocked(beersDb.findSearchableBeerDetailsByIds).mockResolvedValue([]);

    const result = await new SearchBeersUseCase().execute('New Label', undefined, undefined);

    expect(result.results[0]).toMatchObject({ beer_name: 'New Label', brewery: 'Unknown', style: 'Unknown' });
    expect(beersDb.upsertBeer).not.toHaveBeenCalled();
    expect(beersDb.recordSearchHistory).toHaveBeenCalledOnce();
  });

  it('selects only catalog metadata fields, never Untappd metrics', async () => {
    vi.mocked(beersDb.findSearchableBeerDetailsByIds).mockResolvedValue([]);
    await new SearchBeersUseCase().execute('Sample Label', undefined, undefined);

    const query = vi.mocked(beersDb.findSearchableBeerDetailsByIds).mock.calls[0][0];
    expect(query).toEqual(['sample-label']);
    expect(beersDb.findSearchableBeerDetailsByIds).not.toHaveProperty('checkIns');
    expect(beersDb.findSearchableBeerDetailsByIds).not.toHaveProperty('ratingScore');
  });
});
