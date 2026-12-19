import { expect, it, vi } from 'vitest';
import { collectPublicCatalog } from '../../src/services/catalog-adapters/public-catalog';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';

const shop = publicCatalogSources.find(s => s.id === 'mamae-bebidas')!;
function card(slug: string, button = 'Comprar') {
  const url = 'https://mamaebebidas.com.br/produtos/nao-categorizado/' + slug;
  return `<div class="item"><a class="image-adjust" href="${url}"></a><img alt="Tarin IPA 473ml">
    <div class="price"><div class="value">R$ 19,90</div></div><a class="theme-btn" href="${url}">${button}</a></div>`;
}

it('reads beer categories across pages, discards cases and excludes sold out offers', async () => {
  vi.stubGlobal('fetch', async (url: URL) => {
    if (url.pathname === '/robots.txt') return new Response('', {status:404});
    const body = url.search ? card('ipa-2') : card('ipa-cx-c-12') + card('ipa','Produto indisponível') +
      card('ipa-1') + '<a href="?page_number=2&">2</a>';
    return new Response(body, {headers:{'Content-Type':'text/html'}});
  });
  try {
    const result = await collectPublicCatalog(shop);
    expect(result.coverage).toMatchObject({listingPages:2, unavailable:1, status:'complete'});
    expect(result.offers.filter(o => o.stock === "in_stock").map(o => o.url.split('/').pop())).toEqual(['ipa-1','ipa-2']);
    expect(result.offers[0].stock).toBe("out_of_stock");
    expect(result.offers[1]).toMatchObject({stock:'in_stock', price:19.9, sourceType:'public_html'});
  } finally { vi.unstubAllGlobals(); }
});
