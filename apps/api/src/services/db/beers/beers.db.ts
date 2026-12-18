import prisma from '../../prisma/index';

// ── Types ────────────────────────────────────────────────────────────────────

export interface NormalizedBeer {
  id: string;
  query: string;
  beer_name: string;
  brewery: string;
  style: string;
  abv: number | null;
  ibu: number | null;
  description: string | null;
}

// ── DB helpers ───────────────────────────────────────────────────────────────

export const slugify = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 200);

export interface BeerVerificationEvidence {
  sourceUrl: string;
  observedAt: Date;
  verified: true;
}

export const upsertBeer = async (beer: NormalizedBeer, evidence: BeerVerificationEvidence) => {
  if (!isValidEvidence(evidence)) throw new Error('Beer persistence requires valid source evidence');
  const id = slugify(beer.beer_name);
  const updateData = {
    ...(isKnownText(beer.brewery) ? { brewery: beer.brewery.trim() } : {}),
    ...(isKnownText(beer.style) ? { style: beer.style.trim() } : {}),
    ...(isKnownNumber(beer.abv) ? { abv: beer.abv } : {}),
    ...(isKnownNumber(beer.ibu) ? { ibu: beer.ibu } : {}),
    ...(isKnownText(beer.description) ? { description: beer.description.trim() } : {}),
  };
  const existing = await prisma.beer.findUnique({ where: { id }, select: { id: true } });
  if (existing) {
    return Object.keys(updateData).length > 0
      ? prisma.beer.update({ where: { id }, data: updateData })
      : existing;
  }

  const createData = {
    id,
    beerName: beer.beer_name.trim(),
    brewery: isKnownText(beer.brewery) ? beer.brewery.trim() : '',
    style: isKnownText(beer.style) ? beer.style.trim() : '',
    abv: isKnownNumber(beer.abv) ? beer.abv : null,
    ibu: isKnownNumber(beer.ibu) ? beer.ibu : null,
    description: isKnownText(beer.description) ? beer.description.trim() : null,
  };
  if (!isKnownText(createData.beerName) || !createData.brewery || !createData.style) {
    throw new Error('New beer records require verified name, brewery, and style');
  }
  return prisma.beer.create({ data: createData });
};

const isKnownText = (value: string | null | undefined): value is string =>
  typeof value === 'string' && value.trim().length > 0 && value.trim().toLowerCase() !== 'unknown';

const isKnownNumber = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const isValidEvidence = (evidence: BeerVerificationEvidence): boolean => {
  try {
    const url = new URL(evidence.sourceUrl);
    return evidence.verified === true && ['http:', 'https:'].includes(url.protocol) &&
      evidence.observedAt instanceof Date && Number.isFinite(evidence.observedAt.getTime());
  } catch {
    return false;
  }
};

export interface SearchableBeerDetails {
  id: string;
  beerName: string;
  brewery: string;
  style: string;
  abv: number | null;
  ibu: number | null;
  description: string | null;
}

export const findSearchableBeerDetailsByIds = async (ids: string[]): Promise<SearchableBeerDetails[]> =>
  prisma.beer.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      beerName: true,
      brewery: true,
      style: true,
      abv: true,
      ibu: true,
      description: true,
    },
  }) as Promise<SearchableBeerDetails[]>;

// Compatibility helper retained with a safe explicit projection.
export const findBeersByIds = findSearchableBeerDetailsByIds;

export const recordSearchHistory = async (
  userId: number | null,
  query: string,
  source: string,
  resultCount: number,
) =>
  prisma.searchHistory.create({ data: { userId, query, source, resultCount } });

