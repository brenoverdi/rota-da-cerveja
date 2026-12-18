import 'reflect-metadata';
import { describe, expect, it, vi } from 'vitest';
import axios from 'axios';
import { scrapeUntappdBeer, scrapeUntappdBeers } from '../../src/services/scraper/untappd-scraper';
import { stripUntappdMetrics } from '../../src/middlewares/strip-untappd-metrics.middleware';
import { GetPopularBeersUseCase } from '../../src/modules/beers/use-cases/_get-popular';

vi.mock('axios');

describe('disabled Untappd integration', () => {
  it('never sends HTTP requests and returns no scraped values', async () => {
    const single = await scrapeUntappdBeer('sample');
    const batch = await scrapeUntappdBeers(['Sample', 'SAMPLE']);

    expect(single).toEqual({ success: false, error: 'Untappd integration is disabled' });
    expect(batch).toEqual(new Map([['sample', null]]));
    expect(vi.mocked(axios.get)).not.toHaveBeenCalled();
  });

  it('does not expose legacy popular results from cache or database', async () => {
    expect(await new GetPopularBeersUseCase().execute()).toEqual({ results: [] });
  });

  it('removes previously stored Untappd metrics from nested API responses', () => {
    expect(stripUntappdMetrics({
      beer: { name: 'Sample', ratingScore: 4.2, rating_count: 12, check_ins: 40 },
      items: [{ beerName: 'Another', rating_score: 3.9 }],
    })).toEqual({
      beer: { name: 'Sample' },
      items: [{ beerName: 'Another' }],
    });
  });
});
