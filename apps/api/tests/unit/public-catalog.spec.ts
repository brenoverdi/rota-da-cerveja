import { describe, expect, it, vi } from 'vitest';
import { allowsCatalogPath, collectPublicCatalog, readCatalogProduct, readInfinitePayPage, readPublicBeerMenu, readVtexCategoryOffer } from '../../src/services/catalog-adapters/public-catalog';

const url = new URL('https://loja.example/cervejas/pilsen');

describe('public catalog', () => {
  it('uses the single InfinitePay variation and excludes kits, overdue batches and unverified stock', () => {
    const listing = new URL('https://loja.infinitepay.io/paraisocervejeiro');
    const variant = { price: 2150, promotional_price: 1950, quantity: 3, stock_control: true, down_payment_price: 0,
      description: 'Pilsner\nABV 5,0%\nValidade: 29/12/2026' };
    const entry = (slug: string, name: string, overrides = {}) => ({
      path: '/paraisocervejeiro/' + slug,
      info: { sales_product: { slug, name, product_type: 'physical', variations: [{ ...variant, ...overrides }] } },
    });
    const result = readInfinitePayPage({ success: true, categories: [
      { slug: '1563934-cervejas', name: 'Cervejas' }, { slug: '2-exemplo', name: 'Exemplo' },
    ], data: [
      entry('pilsner', 'Exemplo Pilsner Garrafa 330ml'),
      entry('kit', 'Exemplo Kit 4 cervejas Pilsner'),
      entry('old', 'Exemplo Pilsner', { description: 'Pilsner\nValidade: 30 11 2026' }),
      entry('unknown', 'Exemplo Pilsner', { stock_control: false }),
      entry('reserved', 'Exemplo Pilsner', { down_payment_price: 1000 }),
      { ...entry('external', 'Exemplo Pilsner'), path: '/outra-loja/pilsner' },
    ], meta: { current_page: 1, total_count: 6, next_page: null } }, listing, '1563934-cervejas', '2026-12-17');
    expect(result.products[0].offer).toMatchObject({ brewery: 'Exemplo', price: 19.50, regularPrice: 21.50,
      stock: 'in_stock', abv: 5, url: 'https://loja.infinitepay.io/paraisocervejeiro/pilsner' });
    expect(result.products.filter(product => product.skipped)).toHaveLength(2);
    expect(result.products.filter(product => product.reason)).toHaveLength(3);
  });

  it('uses the exact Bierbrau product and reads its stated stock and packaging', () => {
    const url = new URL('https://loja.example/cervejas/moldava-1');
    const name = 'Moldava (Hop Mundi) LT 473ML';
    const product = { '@type': 'Product', name, brand: { name: 'Hop Mundi' }, offers: {
      url: url.href, price: '35.00', priceCurrency: 'BRL', availability: 'https://schema.org/InStock',
    } };
    const html = () => `<h2>${name}</h2><div class="bg-secondary"><div>ABV</div><div>5%</div></div>` +
      `<div class="bg-secondary"><div>Tipo</div><div>Lager</div></div>` +
      `<script type="application/ld+json">${JSON.stringify(product)}</script>`;
    expect(readCatalogProduct(html(), url, 'bierbrau')).toMatchObject({
      name: 'Moldava (Hop Mundi) Lata 473ML', price: 35, stock: 'in_stock', brewery: 'Hop Mundi', abv: 5, style: 'Lager',
    });
    expect(readCatalogProduct(html(), new URL('/cervejas/outro', url), 'bierbrau')).toBeUndefined();
    product.brand.name = 'A definir';
    const partial = readCatalogProduct(html().replace('5%', '0%'), url, 'bierbrau');
    expect(partial?.brewery).toBeUndefined();
    expect(partial?.abv).toBeUndefined();
    product.offers.availability = '';
    expect(readCatalogProduct(html(), url, 'bierbrau')).toBeUndefined();
  });

  it('records a storefront cooldown and stops when the store responds with HTTP 429', async () => {
    const fetchCatalog = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, {
      status: 429, headers: { 'Retry-After': '300' },
    }));
    try {
      const start = Date.now();
      const result = await collectPublicCatalog({ id: 'boxerbeers', name: 'Loja', listing: new URL('/', url).href,
        productLinks: 'a', logoUrl: '' });
      expect(fetchCatalog).toHaveBeenCalledTimes(1);
      expect(result.coverage).toMatchObject({ status: 'blocked', checked: 0 });
      expect(Date.parse(result.coverage.retryAfter!) - start).toBeGreaterThanOrEqual(300_000);
    } finally {
      fetchCatalog.mockRestore();
    }
  });

  it('counts exact zero-priced sold-out items without publishing them or including kits', async () => {
    const listing = new URL('/', url);
    const fichas = ['/produto/esgotada', '/produto/kit'].map(path => new URL(path, listing).href);
    const sitemap = `<urlset>${fichas.map(href => `<url><loc>${href}</loc></url>`).join('')}</urlset>`;
    const productPage = (href: string, name: string, price: number, availability: string) => {
      const product = { '@type': 'Product', name, offers: { url: href, price, priceCurrency: 'BRL', availability } };
      return `<link rel="canonical" href="${href}"><script type="application/ld+json">${JSON.stringify(product)}</script>`;
    };
    const pages = new Map([
      [new URL('/robots.txt', listing).href, ['text/plain', 'User-agent: *\nDisallow:\nSitemap: ' + new URL('/sitemap.xml', listing).href]],
      [new URL('/sitemap.xml', listing).href, ['application/xml', sitemap]],
      [fichas[0], ['text/html', productPage(fichas[0], 'Cerveja Pilsen 330 ml', 0, 'https://schema.org/OutOfStock')]],
      [fichas[1], ['text/html', productPage(fichas[1], 'Kit 4 cervejas Pilsen', 50, 'https://schema.org/InStock')]],
    ]);
    vi.useFakeTimers();
    const fetchCatalog = vi.spyOn(globalThis, 'fetch').mockImplementation(async input => {
      const [type, body] = pages.get(String(input))!;
      return new Response(body, { headers: { 'content-type': type } });
    });
    try {
      const run = collectPublicCatalog({ id: 'cerveja-lenta-market', name: 'Loja', listing: listing.href,
        productLinks: 'a', logoUrl: '', format: 'structured-product', verifyBeerCategory: true });
      await vi.runAllTimersAsync();
      const result = await run;
      expect(result.offers).toEqual([]);
      expect(result.coverage).toMatchObject({ status: 'complete', checked: 2, unavailable: 1, unresolved: 0 });
    } finally {
      fetchCatalog.mockRestore();
      vi.useRealTimers();
    }
  });

  it('uses the public menu item ID and admits only unit offers with explicit stock and price', () => {
    const listing = new URL('https://menu.example/');
    const item = {
      id: 33, nome: 'IPA 473ml', descricao: 'Estilo American IPA - Teor 6% - Cervejaria Exemplo.',
      tipoDeVenda: 'Unidade', qtdeMinima: 1, categoria: { nome: 'Cervas' }, removido: false,
      preco: 20, temEstoque: true, exibirPrecoNoCardapio: true, disponivelParaDelivery: true,
    };
    const raw = { sucesso: true, data: { categorias: [{ nome: 'Cervas' }], produtos: [
      item,
      { ...item, id: 44, nome: 'Kit 4 cervejas IPA 473ml' },
      { ...item, id: 55, temEstoque: undefined },
      { ...item, id: 66, categoria: { nome: 'Hambúrgueres' } },
      { ...item, id: 77, qtdeMinima: 2 },
    ] } };
    const result = readPublicBeerMenu(raw, listing, '');
    expect(result.candidates).toBe(2);
    expect(result.offers).toHaveLength(1);
    expect(result.offers[0]).toMatchObject({
      brewery: 'Exemplo', price: 20, abv: 6, stock: 'in_stock', url: 'https://menu.example/?c=33',
    });
    expect(result.problems.map(problem => problem.url)).toEqual(['https://menu.example/?c=55']);
  });

  it('uses a public category offer only for the exact product and a single explicit stock and price', () => {
    const offer = { price: 18.9, priceCurrency: 'BRL', availability: 'https://schema.org/InStock' };
    const item = { '@id': url.href, name: 'Cerveja Pilsen Garrafa 600ml', brand: { name: 'Exemplo' }, offers: offer };
    expect(readVtexCategoryOffer(item, url)).toMatchObject({
      brewery: 'Exemplo', price: 18.9, style: 'Pilsen', stock: 'in_stock', url: url.href,
    });
    expect(readVtexCategoryOffer(item, new URL('/cervejas/outra', url))).toBeUndefined();
    expect(readVtexCategoryOffer({ ...item, offers: [offer, offer] }, url)).toBeUndefined();
    expect(readVtexCategoryOffer({ ...item, offers: { ...offer, availability: '' } }, url)).toBeUndefined();
    expect(readVtexCategoryOffer({ ...item, name: 'Kit 4 cervejas Pilsen' }, url)).toBeUndefined();
  });

  it('uses the specific robots group and most specific matching rule', () => {
    const rules = [
      'User-agent: *',
      'Disallow: /',
      'User-agent: RotaDaCervejaDemo',
      'Disallow: /cervejas/*',
      'Allow: /cervejas/pilsen$',
    ].join('\n');
    expect(allowsCatalogPath(rules, url)).toBe(true);
    expect(allowsCatalogPath(rules, new URL(url.href + '?variant=123'))).toBe(false);
    expect(allowsCatalogPath('User-agent: *\nDisallow: /cervejas', url)).toBe(false);
  });

  it('reads the public price and sold-out state from a product offer', () => {
    const html = '<h1>Pilsen</h1><p>R$ 10,00 para assinantes</p>' +
      '<script type="application/ld+json">{"@type":"Product","offers":{"price":15,"priceCurrency":"BRL","availability":"https://schema.org/OutOfStock"}}</script>';
    expect(readCatalogProduct(html, url)).toEqual({ name: 'Pilsen', style: 'Pilsen', price: 15, stock: 'out_of_stock', url: url.href });
  });

  it('reads the ABV in the current product details instead of the related products', () => {
    const html = '<h1>Edição especial</h1><meta itemprop="price" content="23.50">' +
      '<aside>ABV 10%</aside><section id="descricao"><p>Estilo: Double NEIPA</p><p>ABV: 7,7%</p></section>';
    expect(readCatalogProduct(html, url)).toMatchObject({ abv: 7.7, style: 'Double Hazy IPA' });
  });

  it('uses the storefront photo when its URL resolves to HTTPS', () => {
    const offer = '<h1>Pilsen</h1><meta itemprop="price" content="13.50">';
    const photo = '<meta property="og:image" content="//images.example/pilsen.jpg">';
    const insecure = '<meta property="og:image" content="http://images.example/pilsen.jpg">';
    const secure = '<meta property="og:image:secure_url" content="https://images.example/pilsen.jpg">';
    expect(readCatalogProduct(offer + photo, url)?.imageUrl).toBe('https://images.example/pilsen.jpg');
    expect(readCatalogProduct(offer + insecure, url)?.imageUrl).toBeUndefined();
    expect(readCatalogProduct(offer + insecure + secure, url)?.imageUrl).toBe('https://images.example/pilsen.jpg');
  });

  it('keeps stock unknown when a product publishes only its price', () => {
    const html = '<h1>Pilsen</h1><meta itemprop="price" content="13.50">';
    expect(readCatalogProduct(html, url)?.stock).toBe('unknown');
    expect(readCatalogProduct('<h1>Pilsen</h1>', url)).toBeUndefined();
  });

  it.each([
    'Cerveja artesanal em caixa com 12',
    'Bierbaum Pilsen 12 unidades de 500 ml',
    'Kit Mutt NEIPA',
    'Kozel Lager Pack 4un 500ml',
    'IPA 6-pack',
    'Pilsen 2 × 355 ml',
    'Copo Lager 330 ml',
    'Cerveja Trooper IPA 473ml + Copo 500ml',
  ])('excludes non-single offers such as %s', (title) => {
    expect(readCatalogProduct('<h1>' + title + '</h1><meta itemprop="price" content="90">', url)).toBeUndefined();
  });

  it('accepts a single Double IPA and uses the offer for its product page', () => {
    const offers = [
      { '@type': 'Product', name: 'Stout', offers: { url: '/cervejas/stout', priceCurrency: 'BRL', price: 99 } },
      { '@type': 'Product', name: 'Double IPA 473ml', offers: { url: url.href + '/?variant=1', priceCurrency: 'BRL', price: 26 } },
    ];
    const html = '<h1>Double IPA 473ml</h1><script type="application/ld+json">' + JSON.stringify(offers) + '</script>';
    expect(readCatalogProduct(html, url)).toMatchObject({ name: 'Double IPA 473ml', price: 26 });
  });

  it('excludes an offer that requires a minimum purchase of more than one unit', () => {
    const html = '<h1>Pilsen</h1><script type="application/ld+json">' +
      '{"@type":"Product","offers":{"price":15,"priceCurrency":"BRL","eligibleQuantity":{"minValue":6}}}</script>';
    expect(readCatalogProduct(html, url)).toBeUndefined();
  });

  it('uses the unit offer inside a retailer aggregate and keeps the product photo', () => {
    const data = { '@type': 'Product', '@id': url.href, name: 'Pilsen',
      brand: { name: 'Cervejaria A' }, image: 'https://images.example/pilsen.jpg',
      offers: { '@type': 'AggregateOffer', offerCount: 1, lowPrice: 14.5, highPrice: 14.5,
        offers: [{ '@type': 'Offer', priceCurrency: 'BRL', price: 14.5, availability: 'https://schema.org/InStock' }] } };
    const html = () => '<h1>Pilsen</h1><script type="application/ld+json">' + JSON.stringify(data) + '</script>';
    expect(readCatalogProduct(html(), url)).toMatchObject({
      price: 14.5, stock: 'in_stock', brewery: 'Cervejaria A', imageUrl: data.image,
    });
    expect(readCatalogProduct(html(), new URL('/cervejas/outra', url))).toBeUndefined();
    data.offers.offerCount = 2;
    expect(readCatalogProduct(html(), url)).toBeUndefined();
  });

  it('uses the matching structured product title without treating its catalog supplier as the brewery', () => {
    const node = { '@type': 'Product', name: 'Cerveja Pilsen 330ml', brand: { name: 'Fornecedor da loja' },
      offers: { url: url.href, price: 18, priceCurrency: 'BRL', availability: 'https://schema.org/InStock' } };
    const html = '<head><link rel="canonical" href="' + url.href + '"></head>' +
      '<script type="application/ld+json">' + JSON.stringify(node) + '</script>';
    expect(readCatalogProduct(html, url, 'structured-product')).toMatchObject({
      name: node.name, price: 18, stock: 'in_stock',
    });
    expect(readCatalogProduct(html, url, 'structured-product')?.brewery).toBeUndefined();
    expect(readCatalogProduct(html, new URL('/cervejas/outra', url), 'structured-product')).toBeUndefined();
  });

  it('uses the current product metadata when Nuvemshop publishes structured offers only for recommendations', () => {
    const meta = '<meta property="og:url" content="' + url.href + '">' +
      '<meta property="nuvemshop:price" content="18.90"><meta property="nuvemshop:stock" content="0">';
    const unrelated = '<script type="application/ld+json">' +
      '{"@type":"Product","offers":{"url":"/cervejas/stout","price":49,"priceCurrency":"BRL"}}</script>';
    expect(readCatalogProduct('<head>' + meta + '</head><h1>Pilsen</h1>' + unrelated, url))
      .toMatchObject({ price: 18.9, stock: 'out_of_stock' });
  });

  it('reads the public unit price from CervejaBox and ignores the member price', () => {
    const html = '<head><link rel="canonical" href="' + url.href + '"></head><h1>Cerveja Salva APA 473ml</h1>' +
      '<div class="wrapper marca"><a class="brandName">Salva</a></div>' +
      '<div class="wrapper preco"><div class="valor-de"><strong class="skuListPrice">R$ 34,98</strong></div>' +
      '<div class="valor-por"><strong class="skuBestPrice">R$ 28,98</strong></div><p>Preço Sócio R$ 23,99</p></div>' +
      '<a class="buy-button buy-button-ref" style="display:block">Comprar</a>' +
      '<img id="image-main" src="https://images.example/salva.jpg">';
    expect(readCatalogProduct(html, url, 'cervejabox')).toMatchObject({
      price: 28.98, regularPrice: 34.98, stock: 'in_stock', brewery: 'Salva', imageUrl: 'https://images.example/salva.jpg',
    });
    expect(readCatalogProduct(html, new URL('/cervejas/outra', url), 'cervejabox')).toBeUndefined();
  });

  it('reads the unit price from Imigrantes without using prices for cases or recommendations', () => {
    const html = '<head><link rel="canonical" href="' + url.href + '"></head><h1>Cerveja Pilsen 350ml</h1>' +
      '<aside><span class="productItem__price">R$ 2,99 por unidade</span></aside>' +
      '<div class="productPage__priceBox"><span class="productPage__priceFrom">R$ 6,89</span>' +
      '<span class="productPage__price">R$ 4,96 <small>por unidade</small></span></div>' +
      '<button class="productPage__buy" disabled>Indisponível</button>';
    expect(readCatalogProduct(html, url, 'imigrantes')).toMatchObject({
      price: 4.96, regularPrice: 6.89, stock: 'unknown',
    });
    expect(readCatalogProduct(html.replace('por unidade</small>', 'por caixa</small>'), url, 'imigrantes')).toBeUndefined();
  });
});


it('collects the gallery photo for a GRAT Cellars product whose first OG image is the storefront logo', () => {
  const product = new URL('https://www.gratcellars.com.br/cerveja-obolon-svitle-500ml');
  const logo = 'https://assets.betalabs.net/fit-in/512x512/production/gratcellars/extra_fields/74/phpbheuC71788534831.png';
  const picture = 'https://assets.betalabs.net/production/gratcellars/item-images/obolon.jpg';
  const result = readCatalogProduct(`
    <h1>Cerveja Obolon Svitle 500ml</h1>
    <meta property="og:image" content="${logo}">
    <meta property="og:image" content="${picture}">
    <script type="application/ld+json">
      {"@type":"Product","name":"Cerveja Obolon Svitle 500ml","url":"${product}",
       "offers":{"@type":"Offer","url":"${product}","price":"25","priceCurrency":"BRL","availability":"https://schema.org/InStock"}}
    </script>
  `, product);
  expect(result).toMatchObject({ imageUrl: logo, productPhotoUrl: picture, price: 25, stock: 'in_stock' });
});
