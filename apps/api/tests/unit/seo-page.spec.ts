import { describe, expect, it } from 'vitest';
import { renderPage } from '../../src/modules/seo/views/page';
import { guidePage } from '../../src/modules/seo/use-cases/public-pages';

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
