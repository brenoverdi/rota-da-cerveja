import express from 'express';
import { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/modules/beers/use-cases/index', () => ({}));

import beersRouter from '../../src/modules/beers/beers.route';
import { catalogAdapters } from '../../src/services/catalog-adapters/registry';
import { TEST_DESTINATIONS } from '../../src/config/test-destinations';
import { stripUntappdMetricsMiddleware } from '../../src/middlewares/strip-untappd-metrics.middleware';

describe('unsafe and unlicensed beer sources', () => {
  const app = express();
  app.use(express.json());
  app.use(stripUntappdMetricsMiddleware);
  app.use('/api', beersRouter);
  app.get('/test/legacy-metrics', (_req, res) =>
    res.json({ beer: { name: 'Sample', ratingScore: 4.1, check_ins: 15 } }),
  );

  let server: ReturnType<typeof app.listen>;
  let baseUrl: string;

  beforeAll(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  it('rejects URL search before invoking any URL scraper', async () => {
    const response = await fetch(`${baseUrl}/api/beers/search-from-url`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: 'http://127.0.0.1:5432/private' }),
    });

    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ code: 'URL_SEARCH_DISABLED' });
  });

  it('keeps each shop adapter disabled and fails closed', async () => {
    expect(catalogAdapters).toHaveLength(5);
    expect(catalogAdapters.every((adapter) => adapter.enabled === false)).toBe(true);
    await expect(catalogAdapters[0].collect()).rejects.toThrow('disabled pending source authorization');
  });

  it('records only the two requested public sample destinations', () => {
    expect(TEST_DESTINATIONS.map(({ cep, city, state }) => [cep, city, state])).toEqual([
      ['01310-100', 'São Paulo', 'SP'],
      ['50010-000', 'Recife', 'PE'],
    ]);
    expect(TEST_DESTINATIONS.every((destination) =>
      destination.purpose === 'sample_destination_only' &&
      destination.productionAllowed === false &&
      destination.deliveryProof === false,
    )).toBe(true);
  });

  it('strips legacy Untappd fields from actual JSON responses', async () => {
    const response = await fetch(`${baseUrl}/test/legacy-metrics`);

    expect(await response.json()).toEqual({ beer: { name: 'Sample' } });
  });
});
