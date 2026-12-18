import { load } from 'cheerio';
import { describe, expect, it } from 'vitest';
import { collectSitemapProducts, isVtexProductUnavailable, nextCatalogPage, vtexCategoryProducts, vtexClassicPagination,
  vtexClassicTotal } from '../../src/services/catalog-adapters/catalog-discovery';

const category = new URL('https://loja.example/cervejas?marca=A&pagina=6');

describe('catalog discovery', () => {
  it('prefers the public category link when a Tray page also advertises its alternate paging route', () => {
    const url = new URL('/cervejas', category);
    const $ = load('<head><link rel="next" href="/loja/catalogo.php?loja=1&amp;categoria=2&amp;pg=2"></head>' +
      '<a rel="next" href="/cervejas?pg=2">Próxima</a>');
    expect(nextCatalogPage($, url, 1, { trayPaging: true }).next?.href).toBe(url.href + '?pg=2');
  });

  it('reads a flat sitemap and keeps only product pages on the store origin', async () => {
    const origin = category.origin;
    const xml = '<urlset><url><loc>' + origin + '/produto/ipa</loc></url><url><loc>' + origin + '/blog/guia</loc></url>' +
      '<url><loc>https://outra.example/produto/ipa</loc></url></urlset>';
    expect(await collectSitemapProducts(category, 'Sitemap: ' + origin + '/sitemap.xml', async () => xml, '/produto/'))
      .toEqual({ products: [origin + '/produto/ipa'], documents: 1 });
  });

  it('follows the advertised next page without dropping the category filters', () => {
    const $ = load('<head><link rel="next" href="?marca=A&amp;pagina=7"></head>');
    expect(nextCatalogPage($, category, 6).next?.href).toBe('https://loja.example/cervejas?marca=A&pagina=7');
    expect(nextCatalogPage(load('<a rel="next" href="?pagina=7">Próxima</a>'), category, 6))
      .toEqual({ advertised: true });
    expect(nextCatalogPage(load('<a rel="next" href="https://outra.example/cervejas?pagina=7">Próxima</a>'), category, 6))
      .toEqual({ advertised: true });
    expect(nextCatalogPage(load('<a rel="next" href="#">Próxima</a>'), category, 6))
      .toEqual({ advertised: false });
  });

  it('loads published product sitemap parts and skips unrelated sitemap sections', async () => {
    const origin = category.origin;
    const requests: string[] = [];
    const result = await collectSitemapProducts(category, 'Sitemap: ' + origin + '/sitemap.xml', async url => {
      requests.push(url.pathname);
      return url.pathname === '/sitemap.xml'
        ? '<sitemapindex>' + ['/sitemap/product-1.xml', '/sitemap/category-1.xml', '/sitemap/product-2.xml']
          .map(path => '<sitemap><loc>' + origin + path + '</loc></sitemap>').join('') + '</sitemapindex>'
        : '<urlset><url><loc>' + origin + url.pathname.replace('/sitemap', '/cervejas') + '</loc></url></urlset>';
    });
    expect(requests).toEqual(['/sitemap.xml', '/sitemap/product-1.xml', '/sitemap/product-2.xml']);
    expect(result).toEqual({ documents: 3, products: [origin + '/cervejas/product-1.xml', origin + '/cervejas/product-2.xml'] });
  });

  it('recognizes explicit zero stock only when all sellers of the matching product declare it', () => {
    const page = new URL('/red-lager/p', category);
    const html = (available: number | null) => load('<script>__RUNTIME__ = {}\n__STATE__ = ' + JSON.stringify({
      'Product:red-lager': { items: [{ id: 'item' }] },
      'Product:recommendation': { items: [{ id: 'unrelated' }] },
      item: { sellers: [{ id: 'seller' }] },
      seller: { commertialOffer: { id: 'offer' } },
      offer: { AvailableQuantity: available },
      unrelated: { sellers: [{ id: 'otherSeller' }] },
      otherSeller: { commertialOffer: { id: 'otherOffer' } },
      otherOffer: { AvailableQuantity: 42 },
    }) + '</script>');
    expect(isVtexProductUnavailable(html(0), page)).toBe(true);
    expect(isVtexProductUnavailable(html(null), page)).toBe(false);
    expect(isVtexProductUnavailable(html(1), page)).toBe(false);
    expect(isVtexProductUnavailable(html(0), new URL('/recommendation/p', category))).toBe(false);
    expect(isVtexProductUnavailable(html(0), new URL('/missing/p', category))).toBe(false);
  });

  it('uses the paging route and total published by the classic storefront', () => {
    const $ = load('<span class="resultado-busca-numero">Produtos encontrados: <b>124</b></span>' +
      '<script>pagecount_30224971 = 6; panel.load(\'/buscapagina?ft=cerveja&PS=24&PageNumber=\' + pageclickednumber);</script>');
    expect(vtexClassicTotal($)).toBe(124);
    expect(vtexClassicPagination($, category)).toMatchObject({
      endpoint: new URL('/buscapagina?ft=cerveja&PS=24&PageNumber=', category), pages: 6,
    });
  });

  it('adds product pages from the public category ItemList to the visible cards', () => {
    const $ = load('<script type="application/ld+json">' + JSON.stringify({
      '@graph': [
        { '@type': 'BreadcrumbList', itemListElement: [{ item: { '@id': '/cervejas' } }] },
        { '@type': 'ItemList', itemListElement: [
          { item: { '@id': '/label-a/p' } }, { item: { '@id': '/label-b/p' } },
          { item: { '@id': 'https://outra.example/label/p' } },
        ] },
      ],
    }) + '</script>');
    expect([...vtexCategoryProducts($, category).keys()]).toEqual([
      category.origin + '/label-a/p', category.origin + '/label-b/p',
    ]);
  });
});
