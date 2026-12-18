/**
 * Untappd access is disabled until the intended use is authorized in writing.
 * These compatibility stubs preserve existing imports without making requests.
 */

export interface UntappdBeerResult {
  beer_name: string;
  brewery: string;
  style: string;
  abv: number | null;
  ibu: number | null;
  description: string | null;
}

interface ScrapeAttemptResult {
  success: false;
  error: string;
}

export const scrapeUntappdBeer = async (_beerName: string): Promise<ScrapeAttemptResult> => ({
  success: false,
  error: 'Untappd integration is disabled',
});

export const scrapeUntappdBeers = async (
  beerNames: string[],
  _concurrency = 3,
): Promise<Map<string, UntappdBeerResult | null>> =>
  new Map(beerNames.map((name) => [name.toLowerCase(), null]));
