import { describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { scrapeUntappdBeer, scrapeUntappdBeers } from '../../src/services/scraper/untappd-scraper';

vi.mock('axios');

describe('disabled Untappd scraper compatibility surface', () => {
  it('does not make requests or return fetched data', async () => {
    expect(await scrapeUntappdBeer('sample')).toEqual({
      success: false,
      error: 'Untappd integration is disabled',
    });
    expect(await scrapeUntappdBeers(['Sample'])).toEqual(new Map([['sample', null]]));
    expect(vi.mocked(axios.get)).not.toHaveBeenCalled();
  });
});
