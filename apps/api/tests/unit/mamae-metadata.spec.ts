import { afterEach, expect, it, vi } from 'vitest';
import { createProductMetadataLookup } from '../../src/services/catalog-adapters/public-catalog';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';

const shop = publicCatalogSources.find(source => source.id === 'mamae-bebidas')!;
const href = 'https://mamaebebidas.com.br/produtos/nao-categorizado/zalaz-passiflora-safra-2020-500ml-26507';
const photo = 'https://cdn.izap.com.br/mamaebebidas.com.br/plus/images?src=2022/zalaz/passiflora.jpg&';
const title = 'Zalaz Passiflora Safra 2020 500ml';
const page = `<head><link rel="canonical" href="${href}"></head>
  <div class="recommendations"><h1>Outra versão</h1><p>ABV : 12%</p></div>
  <div class="show-product-images"><img class="show-product-image" src="${photo}mode=max&width=500&height=500"></div>
  <div class="show-product-details"><div class="show-product-name" itemprop="name">${title}</div></div>
  <div id="show-product-description-0"><div class="show-product-description">
    <p><strong>ESTILO : </strong>Brazilian Wild Ale</p><p><strong>ABV :&nbsp;</strong>4,1%&nbsp;</p>
  </div></div>`;

afterEach(() => vi.unstubAllGlobals());

async function lookup(html: string, robots = '') {
  vi.stubGlobal('fetch', vi.fn(async (url: URL) => url.pathname === '/robots.txt'
    ? new Response(robots)
    : new Response(html, { headers: { 'Content-Type': 'text/html' } })));
  return createProductMetadataLookup()(shop, href);
}

it('reads the exact Mamãe product and preserves the card photo identifier', async () => {
  expect(await lookup(page)).toEqual({ name: title, imageUrl: photo, abv: 4.1, style: 'Brazilian Wild Ale' });
});

it('preserves more specific style wording and reports changed identity to the caller', async () => {
  const name = 'Dilema Hop Impact West Coast Ipa Lt 473ml';
  const next = page.replace(title, name).replace('Brazilian Wild Ale', 'American IPA')
    .replace('4,1%', '6.1%').replace('passiflora.jpg', 'hop-impact.jpg');
  expect(await lookup(next)).toEqual({ name, abv: 6.1, style: 'West Coast IPA',
    imageUrl: photo.replace('passiflora.jpg', 'hop-impact.jpg') });
});

it.each([
  page.replace('26507', '26508'),
  page.replace('safra-2020', 'safra-2021'),
  page.replace('mode=max', 'src=other'),
  page.replace('cdn.izap.com.br', 'example.com'),
  page.replace('4,1%', '41%'),
  page.replace('4,1%', '4,1%</p><p>ABV : 5%'),
  page.replace('show-product-description-0', 'show-product-description-1'),
  page.replace(title, 'Kit de 2 cervejas 500ml'),
])('rejects ambiguous or unrelated evidence %#', async (html) => {
  expect(await lookup(html)).toBeUndefined();
});

it('obeys restrictions on the product path before fetching the page', async () => {
  expect(await lookup(page, 'User-agent: *\nDisallow: /produtos/')).toBeUndefined();
  expect(fetch).toHaveBeenCalledTimes(1);
});
