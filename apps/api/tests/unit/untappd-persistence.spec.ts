import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/services/prisma/index', () => ({
  default: {
    beer: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      create: vi.fn().mockResolvedValue({ id: 'sample' }),
      update: vi.fn().mockResolvedValue({ id: 'sample' }),
    },
  },
}));

import prisma from '../../src/services/prisma/index';
import { findSearchableBeerDetailsByIds, upsertBeer } from '../../src/services/db/beers/beers.db';

describe('beer catalog persistence without Untappd fields', () => {
  const verifiedBeer = (overrides = {}) => ({
      id: 'sample',
      query: 'Sample',
      beer_name: 'Sample',
      brewery: 'Brewery',
      style: 'IPA',
      abv: 5.2,
      ibu: null,
      description: null,
      ...overrides,
    });

  const evidence = { sourceUrl: 'https://catalog.example/beer/sample', observedAt: new Date('2026-12-15T12:00:00Z'), verified: true as const };

  it('does not write or overwrite legacy Untappd columns', async () => {
    await upsertBeer(verifiedBeer(), evidence);

    const [args] = vi.mocked(prisma.beer.create).mock.calls[0];
    expect(args.data).not.toHaveProperty('checkIns');
    expect(args.data).not.toHaveProperty('ratingScore');
    expect(args.data).not.toHaveProperty('ratingCount');
  });

  it('preserves known metadata when incoming values are null, empty, or Unknown', async () => {
    const knownRecord = { id: 'sample', brewery: 'Known Brewery', style: 'IPA' };
    vi.mocked(prisma.beer.findUnique).mockResolvedValueOnce(knownRecord as never);
    await upsertBeer(verifiedBeer({ brewery: ' Unknown ', style: '', abv: null, ibu: null, description: '  ' }), evidence);
    expect(prisma.beer.update).not.toHaveBeenCalled();
  });

  it('updates only verified fields and omits unknown fields from partial updates', async () => {
    vi.mocked(prisma.beer.findUnique).mockResolvedValueOnce({ id: 'sample' } as never);
    await upsertBeer(verifiedBeer({ brewery: 'Verified Brewery', style: 'Unknown', abv: null, ibu: null }), evidence);
    const [args] = vi.mocked(prisma.beer.update).mock.calls[0];
    expect(args.data).toEqual({ brewery: 'Verified Brewery' });
  });

  it('requires source evidence and refuses to create a placeholder record', async () => {
    vi.mocked(prisma.beer.create).mockClear();
    await expect(upsertBeer(verifiedBeer({ brewery: 'Unknown', style: 'Unknown', abv: null }), evidence))
      .rejects.toThrow('New beer records require verified name, brewery, and style');
    await expect(upsertBeer(verifiedBeer(), { sourceUrl: 'file:///secret', observedAt: new Date(), verified: true }))
      .rejects.toThrow('Beer persistence requires valid source evidence');
    await expect(upsertBeer(verifiedBeer(), { ...evidence, verified: false } as never))
      .rejects.toThrow('Beer persistence requires valid source evidence');
    expect(prisma.beer.create).not.toHaveBeenCalled();
  });

  it('reads only catalog fields and never selects Untappd metrics', async () => {
    await findSearchableBeerDetailsByIds(['sample']);
    const [args] = vi.mocked(prisma.beer.findMany).mock.calls[0];
    expect(args.select).toEqual({
      id: true,
      beerName: true,
      brewery: true,
      style: true,
      abv: true,
      ibu: true,
      description: true,
    });
    expect(args.select).not.toHaveProperty('checkIns');
    expect(args.select).not.toHaveProperty('ratingScore');
    expect(args.select).not.toHaveProperty('ratingCount');
  });

  it('checks record existence using only the id column', async () => {
    vi.mocked(prisma.beer.findUnique).mockClear();
    await upsertBeer(verifiedBeer(), evidence);
    const [args] = vi.mocked(prisma.beer.findUnique).mock.calls[0];
    expect(args.select).toEqual({ id: true });
  });
});
