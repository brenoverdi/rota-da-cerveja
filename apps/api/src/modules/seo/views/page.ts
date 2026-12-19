export function escapeHtml(value: string | number) {
  return String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char]!);
}

export type EditorialPage = {
  path: string; title: string; description: string; body: string;
  indexable?: boolean; structured?: object[];
  image?: { path: string; alt: string };
  guide?: 'index' | 'article';
};

export function renderPage(page: EditorialPage, origin?: string) {
  const { title, description, body } = page;
  const canonical = origin ? origin + page.path : null;
  const indexable = Boolean(canonical && page.indexable !== false);
  const image = page.image;
  const previewImage = origin + (image?.path ?? '/rota-lupulo.png');
  const data = page.structured?.length
    ? '<script type="application/ld+json">' + JSON.stringify({
      '@context': 'https://schema.org', '@graph': page.structured,
    }).replace(/</g, '\\u003c') + '</script>' : '';
  return '<!doctype html><html lang="pt-BR" data-age-check><head>' +
    '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtml(title + ' | Rota da Cerveja') + '</title><meta name="description" content="' + escapeHtml(description) + '">' +
    '<meta name="robots" content="' + (indexable ? 'index, follow' : 'noindex, follow') + '">' +
    (canonical ? '<link rel="canonical" href="' + escapeHtml(canonical) + '"><meta property="og:url" content="' + escapeHtml(canonical) + '">' : '') +
    '<meta property="og:type" content="website"><meta property="og:title" content="' + escapeHtml(title) + '">' +
    '<meta property="og:description" content="' + escapeHtml(description) + '">' +
    (canonical ? '<meta property="og:image" content="' + escapeHtml(previewImage) + '">' +
      '<meta property="og:image:alt" content="' + escapeHtml(image?.alt ?? 'Rota da Cerveja') + '">' +
      '<meta name="twitter:card" content="' + (image ? 'summary_large_image' : 'summary') + '"><meta name="twitter:image" content="' + escapeHtml(previewImage) + '">' : '') +
    '<link rel="icon" href="/rota-lupulo.png"><link rel="stylesheet" href="/rota-publica.css"><link rel="stylesheet" href="/rota-header.css">' + data +
    '<link rel="stylesheet" href="/rota-policy.css"><script defer src="/rota-policy.js"></script></head><body><header class="rota-header"><div class="rota-header-inner"><a class="rota-header-brand" href="/catalogo"><img src="/rota-lupulo.png" alt="" width="40" height="40">Rota da Cerveja</a>' +
    '<nav class="rota-header-nav" aria-label="Principal"><a class="rota-nav-button" href="/guias"' +
    (page.guide === 'index' ? ' aria-current="page"' : '') + '>Guias</a><a class="rota-nav-button" href="/lojas">Lojas</a>' +
    '<a class="rota-nav-button" href="/premium">Premium <span aria-hidden="true">↗</span></a><a class="rota-nav-button" href="/conta">Minha conta</a></nav></div></header>' +
    '<main' + (page.guide ? ' class="guide-' + page.guide + '"' : '') + '>' +
    (page.guide === 'article' ? '<nav class="guide-back" aria-label="Guias"><a href="/guias">← Todos os guias</a></nav>' : '') +
    (image ? '<div class="editorial-lead"><div>' : '') +
    '<h1>' + escapeHtml(title) + '</h1><p class="intro">' + escapeHtml(description) + '</p>' +
    (image ? '</div><img src="' + escapeHtml(image.path) + '" alt="' + escapeHtml(image.alt) +
      '" width="900" height="600" fetchpriority="high"></div>' : '') +
    body + '</main>' +
    '</body></html>';
}

export function linkList(items: { path: string; title: string; detail?: string }[]) {
  return '<ul class="cards">' + items.map(item =>
    '<li><a href="' + escapeHtml(item.path) + '">' + escapeHtml(item.title) + '</a>' +
    (item.detail ? '<p>' + escapeHtml(item.detail) + '</p>' : '') + '</li>',
  ).join('') + '</ul>';
}
