import { expect, it } from 'vitest';
import { load } from 'cheerio';
import { allowsCatalogPath } from '../../src/services/catalog-adapters/public-catalog';
import { publicCatalogSources } from '../../src/services/catalog-adapters/retailer-sources';

it('respects wildcard query exclusions without dropping the category', () => {
  const robots = 'User-agent: *\nDisallow: *?*page=*';
  const base = new URL('https://www.costibebidas.com.br/cervejas');
  expect(allowsCatalogPath(robots, base)).toBe(true);
  expect(allowsCatalogPath(robots, new URL('?page=2', base))).toBe(false);
});

it.each([
  ['cellars', 'product-default', '', '/cerveja-bodebrown-473-ml', '/suco-250-ml'],
  ['grampian', 'item', 'js-product-item-image-link-private', '/produtos/lata-cerveja-bruder/', '/produtos/vinho/'],
  ['emporio-telmar', 'showcase-catalog', '', '/cerveja-baden-baden', '/cerveja-baden-baden-na-caixa'],
  ['kraken-cervejas-especiais', 'product-miniature', 'product-thumbnail', '/434-captain-brew-padoca.html', '/contato'],
  ['costi-bebidas', 'item', 'product-link', '/cerveja-cozalinda-750ml', '/copo-de-cerveja'],
])('discovers category products at %s', (id, parent, cls, product, other) => {
  const source = publicCatalogSources.find(s => s.id === id)!;
  const $ = load(`<div class="${parent}"><div class="product"><a class="${cls}" href="${product}"></a>
    <a class="${id === 'kraken-cervejas-especiais' ? '' : cls}" href="${other}"></a></div></div>`);
  expect($(source.productLinks).map((_, el) => $(el).attr('href')).get()).toEqual([product]);
});
