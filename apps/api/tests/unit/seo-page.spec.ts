import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../../src/modules/seo/views/page';
import { guidePage, sitemapPaths } from '../../src/modules/seo/use-cases/public-pages';
import { guides } from '../../src/modules/seo/models/editorial';

it('keeps the catalog discoverable before Vue starts and protects it with the age gate', () => {
  const home = readFileSync(new URL('../../../web/index.html', import.meta.url), 'utf8');
  expect(home).toContain('data-age-check');
  expect(home).toContain('property="og:image"');
  expect(home).toContain('"@type":"WebSite"');
  for (const path of ['cervejas', 'estilos', 'cervejarias', 'lojas', 'guias']) {
    expect(home).toContain('href="/' + path + '"');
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

it('routes crawler files to the API and scopes the production noindex header', () => {
  const config = JSON.parse(readFileSync(new URL('../../../../vercel.json', import.meta.url), 'utf8')) as {
    rewrites: { source: string; destination: string }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };
  const fallback = config.rewrites.findIndex(({ source }) => source === '/:path*');
  expect(fallback).toBeGreaterThan(-1);
  for (const source of ['/robots.txt', '/sitemap.xml']) {
    expect(config.rewrites.slice(0, fallback)).toContainEqual({ source, destination: '/api/index' });
  }
  expect(config.headers).toContainEqual({
    source: '/(api|conta|backoffice|login|register|verify-email|ir|demo|acesso-restrito)(/.*)?',
    headers: [{ key: 'X-Robots-Tag', value: 'noindex' }],
  });
});
