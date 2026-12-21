import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { renderPage } from '../../src/modules/seo/views/page';
import { guidePage, sitemapPaths } from '../../src/modules/seo/use-cases/public-pages';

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
