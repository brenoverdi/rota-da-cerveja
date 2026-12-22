import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../../src/modules/seo/views/page';
import { buildSeoCatalog, collections, guidePage, productPage, sitemapPaths } from '../../src/modules/seo/use-cases/public-pages';
import { guides } from '../../src/modules/seo/models/editorial';
import type { RetailLabel, RetailOffer } from '../../src/services/catalog/retail-snapshot';

describe('respostas públicas sobre preços por edição', () => {
  const collectedAt = '2026-12-22T01:15:00Z';
  const now = Date.parse(collectedAt);
  const origin = 'https://rota.example';
  const shops = ['A & B', 'C', 'Reservada'].map((name, i) => ({
    id: 'loja-' + i, name, logoUrl: '', websiteUrl: 'https://loja.example',
  }));
  function beer(id: string, price: number): RetailLabel {
    const offers = [price, price + 1, 1.99].map((amount, i) => ({
      id: id + i, stock: 'in_stock', price: amount, observedAt: collectedAt, shopId: shops[i].id, shop: shops[i].name,
    } as RetailOffer));
    return { id, name: 'Rubi ' + id, edition: '2024', brewery: 'Brasileira', style: 'IPA', abv: 5.2,
      indexedAt: collectedAt, presentations: [{ id, volumeMl: 500, container: 'Lata', offers }] };
  }
  const catalog = (...labels: RetailLabel[]) => buildSeoCatalog({ labels, shops, collectedAt }, now);

  it('responde onde comprar sem revelar preços ou nomes reservados e separa os volumes', () => {
    const label = beer('a', 25);
    label.presentations.push({ id: 'b', volumeMl: 350, container: 'Garrafa', offers: [label.presentations[0].offers.splice(1, 1)[0]] });
    const page = productPage(catalog(label), 'a', origin)!;
    const html = renderPage(page, origin).replaceAll('\u00a0', ' ');
    expect(html).toContain('data-age-check');
    expect(html).toContain('Rubi a · 2024');
    expect(html).toContain('onde comprar');
    expect(html).toContain('2 lojas');
    expect(html).toContain('href="/lojas/loja-0">A &amp; B</a>');
    expect(html).toContain('R$ 50,00 por litro');
    expect(html).toContain('R$ 74,29 por litro');
    expect(html).toContain('21/12/2026');
    expect(html).toContain('href="/guias/como-comparar-preco-de-cerveja"');
    expect(html).not.toMatch(/Reservada|1[,.]99|AggregateOffer/);
  });

  it('remove preços sem estoque e omite o cálculo por litro sem volume', () => {
    const label = beer('b', 25);
    const pack = label.presentations[0];
    pack.volumeMl = null;
    pack.offers[1].stock = 'out_of_stock';
    const html = renderPage(productPage(catalog(label), 'b', origin)!, origin);
    expect(html).toContain('1 loja');
    expect(html).not.toMatch(/por litro|26,00|1[,.]99|Infinity/);
    pack.offers[0].observedAt = '2026-11-30T12:00:00Z';
    const stale = productPage(catalog(label), 'b', origin)!;
    expect(stale.indexable).toBe(false);
    expect(stale.description).toContain('Sem oferta');
    expect(stale.body).not.toContain('R$');
  });

  it('mostra a mediana por volume com uma observação por rótulo, somente para amostra suficiente', () => {
    const labels = [beer('a', 10), beer('b', 20), beer('c', 35), beer('d', 90)];
    labels[3].presentations[0].volumeMl = 350;
    const style = () => collections(catalog(...labels), 'estilos', 'ipa')!.body.replaceAll('\u00a0', ' ');
    expect(style()).toContain('Quanto custa uma cerveja IPA');
    expect(style()).toContain('3 rótulos de 500 ml');
    expect(style()).toContain('R$ 20,00 por unidade');
    expect(style()).toContain('21/12/2026');
    expect(style()).not.toContain('1,99');
    labels[2].presentations[0].volumeMl = null;
    expect(style()).not.toContain('mediana');
  });

  it('exibe links curtos do Untappd apenas para o ID confirmado', () => {
    const label = beer('c', 25);
    label.rating = { beerId: 7, score: 3.8, source: 'https://untappd.com/beer/7', count: 125,
      checkedOn: '2026-12-15', stale: false, statusUntappd: 'confirmada' };
    const body = () => productPage(catalog(label), 'c', origin)!.body;
    expect(body()).toContain('href="https://untappd.com/beer/7"');
    for (const source of ['https://untappd.com/beer/8', 'https://untappd.com/b/rubi/8',
      'https://untappd.com/beer/7?other=8', 'https://other.example/beer/7']) {
      label.rating.source = source;
      expect(body()).not.toContain('Nota do');
    }
  });

  it('identifica uma nota histórica com data e fonte, sem usá-la em dados estruturados', () => {
    const label = beer('c', 25);
    label.rating = { beerId: 7, score: 3.8, source: 'https://untappd.com/b/rubi/7', count: 125,
      checkedOn: '2026-12-15', stale: true, statusUntappd: 'confirmada' };
    const page = productPage(catalog(label), 'c', origin)!;
    expect(page.body).toContain('Nota histórica');
    expect(page.body).toContain('<time datetime="2026-12-15">15/12/2026</time>');
    expect(page.body).toContain('https://untappd.com/b/rubi/7');
    expect(JSON.stringify(page.structured)).not.toContain('3.8');
    label.rating.needsReview = true;
    expect(productPage(catalog(label), 'c', origin)!.body).not.toContain('untappd.com');
  });
});

it('keeps the catalog discoverable before Vue starts and protects it with the age gate', () => {
  const home = readFileSync(new URL('../../../web/index.html', import.meta.url), 'utf8');
  expect(home).toContain('data-age-check');
  expect(home).toContain('property="og:image"');
  expect(home).toContain('"@type":"WebSite"');
  expect(home.match(/<h1>/g)).toHaveLength(1);
  expect(home).toContain('<main class="rota-intro">');
  expect(home).not.toContain('R$');
  for (const path of ['cervejas', 'estilos', 'cervejarias', 'lojas', 'guias', 'premium', 'parcerias',
    'estilos/ipa', 'estilos/pilsen', 'estilos/stout', 'estilos/sour', 'guias/como-comparar-preco-de-cerveja']) {
    expect(home).toContain('href="/' + path + '"');
  }
});

it('links the public partnership page and keeps contact voluntary with no form or prices', () => {
  const catalog = { labels: [], entries: [], stores: [], styles: [], breweries: [], isFresh: () => false };
  const html = readFileSync(new URL('../../../web/public/parcerias.html', import.meta.url), 'utf8');
  const policy = readFileSync(new URL('../../../web/public/rota-policy.js', import.meta.url), 'utf8');
  expect(html).toContain('rel="canonical" href="https://www.rotadacerveja.beer/parcerias"');
  expect(html).toContain('data-age-check');
  expect(html).toContain('src="/rota-policy.js"');
  expect(html).toContain('href="mailto:contato@rotadacerveja.beer"');
  expect(html).toContain('dados fictícios');
  expect(html).toContain('Edição');
  expect(html).not.toMatch(/noindex|<form|R\$/i);
  expect(policy).toContain('href="/parcerias"');
  expect(collections(catalog, 'lojas')!.body).toContain('href="/parcerias"');
  expect(sitemapPaths(catalog).filter(path => path === '/parcerias')).toHaveLength(1);
  for (const [, href] of html.matchAll(/<a [^>]*href="(\/[^"]*)"/g)) {
    if (href.startsWith('/guias/')) expect(guidePage(href.slice(7))).toBeDefined();
  }
});

it('publishes the five new guides once and links all articles to their real images and breadcrumbs', () => {
  const origin = 'https://rota.example';
  const overview = guidePage()!.body;
  const paths = sitemapPaths({ labels: [], entries: [], stores: [], styles: [], breweries: [], isFresh: () => false });
  expect(guides.map(g => g.slug)).toEqual(expect.arrayContaining([
    'o-que-e-ibu-na-cerveja', 'weiss-e-witbier-diferencas', 'stout-ou-porter',
    'german-pils-ou-munich-helles', 'como-ler-nota-untappd',
  ]));
  for (const guide of guides) {
    const path = '/guias/' + guide.slug;
    expect(paths.filter(item => item === path)).toHaveLength(1);
    expect(overview).toContain('href="' + path + '"');
    const article = renderPage(guidePage(guide.slug, origin)!, origin);
    expect(article).toContain('rel="canonical" href="' + origin + path + '"');
    expect(article).toContain('property="og:type" content="article"');
    expect(article).not.toContain('property="og:image:alt" content=""');
    expect(article).toContain('href="/conta"');
    expect(article).toContain('data-age-check');
    const data = JSON.parse(article.split('<script type="application/ld+json">')[1].split('</script>')[0]);
    expect(data['@graph'][0]).toMatchObject({ '@type': 'Article', headline: guide.title,
      mainEntityOfPage: origin + path, image: [origin + guide.image] });
    expect(data['@graph'][1].itemListElement.at(-1).item).toBe(origin + path);
    expect(readFileSync(new URL('../../../web/public' + guide.image, import.meta.url)).length).toBeGreaterThan(0);
    for (const link of guide.links.filter(l => l.path.startsWith('/guias/'))) {
      expect(paths).toContain(link.path);
    }
  }
  expect(guidePage('desconhecido')).toBeUndefined();
});

describe('SEO page metadata', () => {
  it('adds an absolute social preview image only when a canonical origin exists', () => {
    const page = { path: '/cervejas', title: 'Cervejas', description: 'Compare rótulos.', body: '' };
    const html = renderPage(page, 'https://rota.example');

    expect(html).toContain('<meta property="og:image" content="https://rota.example/rota-lupulo.png">');
    expect(html).toContain('<meta property="og:image:alt" content="Rota da Cerveja">');
    expect(html).toContain('<meta name="twitter:card" content="summary">');
    expect(html).toContain('<meta name="twitter:image" content="https://rota.example/rota-lupulo.png">');
    expect(renderPage(page)).not.toContain('property="og:image"');
  });
});

it('keeps canonical guide URLs and provides navigation back to the guide index', () => {
  const overview = renderPage(guidePage()!, 'https://rota.example');
  const article = renderPage(guidePage('como-conferir-estoque-e-frete')!, 'https://rota.example');
  expect(overview).toContain('<main class="guide-index">');
  expect(overview).toContain('href="/guias" aria-current="page"');
  expect(article).toContain('<main class="guide-article">');
  expect(article).toContain('href="/guias">← Todos os guias</a>');
  expect(article).toContain('rel="canonical" href="https://rota.example/guias/como-conferir-estoque-e-frete"');
  expect(article).toContain('<figure class="guide-figure">');
  expect(article).not.toContain('aria-current="page"');
});

it('lists and links the pack comparison guide with its own publication date', () => {
  const slug = 'pack-ou-cerveja-avulsa';
  const path = '/guias/' + slug;
  const origin = 'https://rota.example';
  const article = renderPage(guidePage(slug, origin)!, origin);
  const emptyCatalog = { labels: [], entries: [], stores: [], styles: [], breweries: [], isFresh: () => false };

  expect(sitemapPaths(emptyCatalog)).toContain(path);
  expect(sitemapPaths(emptyCatalog).filter(url => url === '/')).toHaveLength(1);
  expect(guidePage()!.body).toContain('href="' + path + '"');
  expect(guidePage('como-comparar-preco-de-cerveja')!.body).toContain('href="' + path + '"');
  expect(article).toContain('rel="canonical" href="' + origin + path + '"');
  expect(article).toContain('<time datetime="2026-12-21">21/12/2026</time>');
  expect(article).toContain('"datePublished":"2026-12-21"');
});

it('serves Premium with its own crawlable metadata before Vue starts', () => {
  const premium = readFileSync(new URL('../../../web/premium.html', import.meta.url), 'utf8');
  const canonical = 'https://www.rotadacerveja.beer/premium';
  expect(premium).toContain('data-age-check');
  expect(premium).toContain('<title>Rota Premium | Rota da Cerveja</title>');
  expect(premium).toContain('name="description" content="Compare o preço');
  expect(premium).toContain('property="og:url" content="' + canonical + '"');
  expect(premium).toContain('rel="canonical" href="' + canonical + '"');
  expect(premium).toContain('src="/src/main.js"');
  expect(premium).not.toContain('noindex');
  const paths = sitemapPaths({ labels: [], entries: [], stores: [], styles: [], breweries: [], isFresh: () => false });
  expect(paths.filter(path => path === '/premium')).toHaveLength(1);
});

it('keeps Vue deep links and private headers without rewriting unknown pages to a 200 response', () => {
  const config = JSON.parse(readFileSync(new URL('../../../../vercel.json', import.meta.url), 'utf8')) as {
    rewrites: { source: string; destination: string }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const destination = (path: string) => config.rewrites.find(({ source }) => {
    const pattern = source.replace(/\/:path\*/g, '(?:/.*)?').replace(/:\w+/g, '[^/]+');
    return new RegExp('^' + pattern + '$').test(path);
  })?.destination;
  for (const source of ['/robots.txt', '/sitemap.xml']) {
    expect(destination(source)).toBe('/api/index');
  }
  for (const path of ['/catalogo', '/demo/catalog', '/search', '/login', '/register', '/verify-email',
    '/favorites', '/lists', '/lists/exemplo', '/festivals', '/festivals/1', '/breweries', '/conta',
    '/backoffice', '/activity', '/ir/rotulo/oferta']) {
    expect(destination(path), path).toBe('/index.html');
  }
  expect(destination('/premium')).toBe('/premium.html');
  expect(destination('/parcerias')).toBe('/parcerias.html');
  expect(destination('/parcerias/inexistente')).toBeUndefined();
  for (const path of ['/rota-inexistente-seo', '/conta/inexistente', '/ir/incompleto', '/premium/foo', '/lists/1/2']) {
    expect(destination(path), path).toBeUndefined();
  }
  const errorPage = readFileSync(new URL('../../../web/public/404.html', import.meta.url), 'utf8');
  expect(errorPage).toContain('noindex, follow');
  expect(errorPage).not.toContain('rel="canonical"');
  const noindex = (path: string) => config.headers.some(({ source, headers }) =>
    new RegExp('^' + source + '$').test(path) && headers.some(h => h.key === 'X-Robots-Tag' && h.value === 'noindex'));
  for (const path of ['/conta', '/backoffice', '/login', '/verify-email', '/lists/2', '/api/health', '/ir/1/2', '/demo/catalog']) {
    expect(noindex(path), path).toBe(true);
  }
  for (const path of ['/', '/premium', '/parcerias', '/guias', '/cervejas', '/lojas', '/cervejarias', '/estilos']) {
    expect(noindex(path), path).toBe(false);
  }
});
