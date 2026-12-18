import { describe, expect, it } from 'vitest';
import { scrapeUntappdBeer, scrapeUntappdBeers } from '../../src/services/scraper/untappd-scraper';

describe('Untappd integration remains disabled', () => {
  it('does not perform an external integration call', async () => {
    expect(await scrapeUntappdBeer('sample')).toMatchObject({
      success: false,
      error: 'Untappd integration is disabled',
    });
    expect(await scrapeUntappdBeers(['Sample'])).toEqual(new Map([['sample', null]]));
  });
});
