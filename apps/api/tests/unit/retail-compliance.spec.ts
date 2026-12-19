import { expect, it } from 'vitest';
import { RegisterSchema } from '../../src/modules/auth/auth.model';
import { labelDetails } from '../../src/modules/catalog/use-cases/catalog-view';
import { groupRetailOffers } from '../../src/services/catalog/retail-snapshot';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';
import { guidePage } from '../../src/modules/seo/use-cases/public-pages';
import { renderPage } from '../../src/modules/seo/views/page';

it('requires explicit acceptance for registration', () => {
  const account = { username:'pessoa', email:'teste@example.org', password:'password-test' };
  expect(RegisterSchema.safeParse(account).success).toBe(false);
  expect(RegisterSchema.safeParse({...account,acceptedTerms:false}).success).toBe(false);
  expect(RegisterSchema.safeParse({...account,acceptedTerms:true}).success).toBe(true);
});

it('preserves the time and affiliation of the specific offer without exposing the destination', () => {
  const shop = publicCatalogSources.find(s => s.id === 'clube-do-malte')!;
  const observedAt = '2026-12-19T13:02:11Z';
  const [label] = groupRetailOffers({schemaVersion:2,collectedAt:'2026-12-19T17:10:00Z',stores:[
    {name:shop.name,listing:shop.listing,offers:[{name:'Cerveja BrewDog Punk IPA 330ml',url:shop.listing+'/ipa',
      price:19,stock:'in_stock',observedAt,sourceType:'affiliate_feed'}]},
  ]},{});
  const offer = labelDetails(label,false).presentations[0].offers[0];
  expect(offer.lastCheckedAt).toBe(observedAt);
  expect(offer.sponsored).toBe(true);
  expect(offer).not.toHaveProperty('url');
});

it('serves the festival guide with crawlable text behind the shared age gate', () => {
  const html = renderPage(guidePage('festivais-de-cerveja-no-brasil')!);
  expect(html).toContain('data-age-check');
  expect(html).toContain('/rota-policy.js');
  expect(html).toContain('Blumenau');
});
