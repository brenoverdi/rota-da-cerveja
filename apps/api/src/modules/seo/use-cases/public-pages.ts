import { freeOffers } from '../../catalog/use-cases/catalog-view';
import { readPublicRetailCatalog } from '../../../services/catalog/public-retail-catalog';
import { searchText, type RetailLabel, type RetailOffer } from '../../../services/catalog/retail-snapshot';
import { guides, stylePages } from '../models/editorial';
import { escapeHtml, linkList, type EditorialPage } from '../views/page';

const pageSize = 36;
const stockWindowMs = 36 * 3_600_000;
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const catalogAction = '<p><a class="action" href="/">Buscar e comparar no catálogo</a></p>';
const slug = (text: string) => searchText(text).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 100);
const fullName = (label: RetailLabel) => [label.brewery, label.name, label.edition && !label.name.includes(label.edition) ? label.edition : null].filter(Boolean).join(' · ');
const productPath = (label: RetailLabel) => '/cervejas/' + (slug(fullName(label)) || 'rotulo') + '-' + label.id;
const pendingBrewery = '/cervejarias/a-confirmar';
const labelCount = (n: number) => n.toLocaleString('pt-BR') + (n === 1 ? ' rótulo' : ' rótulos');

export async function readSeoCatalog(now = Date.now()) {
  return buildSeoCatalog(await readPublicRetailCatalog(now), now);
}

export function buildSeoCatalog(
  { labels, shops, collectedAt }: Pick<Awaited<ReturnType<typeof readPublicRetailCatalog>>, 'labels' | 'shops' | 'collectedAt'>,
  now: number,
) {
  const isFresh = (offer: RetailOffer) => {
    const time = Date.parse(offer.observedAt ?? collectedAt ?? '');
    return offer.stock === 'in_stock' && Number.isFinite(time) && time <= now && now - time <= stockWindowMs;
  };
  // The directory counts every public edition. The sitemap has stricter editorial criteria.
  const directory = labels.map(label => ({ label, fresh: [...freeOffers(label)].filter(isFresh), path: productPath(label) }));
  const candidates = directory.filter(({ label, fresh }) => fresh.length && label.brewery && label.style);
  candidates.sort((a, b) => b.fresh.length - a.fresh.length || a.label.id.localeCompare(b.label.id));
  const published = new Map<string, (typeof candidates)[number]>();
  for (const candidate of candidates) {
    const key = slug(fullName(candidate.label));
    // Keep distinct offer records. Index one page for ambiguous duplicate names without merging their listings.
    if (!published.has(key)) published.set(key, candidate);
  }
  const entries = [...published.values()].sort((a, b) => fullName(a.label).localeCompare(fullName(b.label), 'pt-BR'));
  // A store may have stock without a fully catalogued label eligible for SEO.
  const stores = shops.map(shop => {
    const entriesForShop = entries.flatMap(entry => {
      const fresh = entry.fresh.filter(offer => offer.shopId === shop.id);
      return fresh.length ? [{ ...entry, fresh }] : [];
    });
    return { ...shop, path: '/lojas/' + shop.id, entries: entriesForShop };
  });
  const breweries = new Map<string, { name: string; path: string; entries: typeof entries }>();
  for (const entry of directory.sort((a, b) => fullName(a.label).localeCompare(fullName(b.label), 'pt-BR'))) {
    const id = slug(entry.label.brewery ?? '') || 'a-confirmar';
    const name = entry.label.brewery?.trim() || 'Cervejaria a confirmar';
    const brewery = breweries.get(id) ?? { name, path: '/cervejarias/' + id, entries: [] };
    brewery.entries.push(entry);
    breweries.set(id, brewery);
  }
  const styles = stylePages.map(style => ({
    ...style, path: '/estilos/' + style.slug, entries: entries.filter(entry => style.matches.test(entry.label.style ?? '')),
  }));
  return {
    labels, entries, stores, styles, breweries: [...breweries.values()].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')), isFresh,
  };
}

export type SeoCatalog = Awaited<ReturnType<typeof readSeoCatalog>>;
type Entry = SeoCatalog['entries'][number];

function checked(when?: string) {
  return when && Number.isFinite(Date.parse(when))
    ? 'Atualizado em ' + new Date(when).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) + ' (Brasília)'
    : 'Horário de atualização indisponível';
}

function listLabels(entries: Entry[]) {
  return linkList(entries.map(({ label, path, fresh }) => ({
    path, title: fullName(label),
    detail: [label.style, label.abv === null ? null : label.abv.toLocaleString('pt-BR') + '% ABV',
      fresh.length ? 'Oferta visível por ' + money.format(Math.min(...fresh.map(offer => offer.price))) : 'Preço a confirmar',
      fresh.length ? checked([...fresh].sort((a,b) => a.price-b.price)[0]?.observedAt) : null].filter(Boolean).join(' · '),
  })));
}

export function beerDirectory(data: SeoCatalog, page: number): EditorialPage | undefined {
  const pages = Math.max(1, Math.ceil(data.entries.length / pageSize));
  if (page < 1 || page > pages) return;
  const path = page === 1 ? '/cervejas' : '/cervejas/pagina/' + page;
  const previous = page <= 1 ? '' : '<a href="' + (page === 2 ? '/cervejas' : '/cervejas/pagina/' + (page - 1)) + '">Anterior</a>';
  const next = page >= pages ? '' : '<a href="/cervejas/pagina/' + (page + 1) + '">Próxima</a>';
  return {
    path, title: page === 1 ? 'Cervejas para comparar' : 'Cervejas para comparar — página ' + page,
    description: 'Encontre cervejas pelo rótulo e pela cervejaria. Compare embalagens, preços e estoque nas lojas.' +
      (page > 1 ? ' Página ' + page + ' de ' + pages + '.' : ''),
    body: linkList([{ path: '/estilos', title: 'Explorar por estilo' }, { path: '/cervejarias', title: 'Buscar por cervejaria' },
      { path: '/lojas', title: 'Conhecer as lojas' }, { path: '/guias', title: 'Guias de compra' }]) +
      listLabels(data.entries.slice((page - 1) * pageSize, page * pageSize)) +
      '<nav class="page-links" aria-label="Paginação">' + previous + next + '</nav>' + catalogAction,
    indexable: data.entries.length > 0,
  };
}

export function productPage(data: SeoCatalog, id: string, origin?: string): EditorialPage | undefined {
  const label = data.labels.find(item => item.id === id || item.aliasIds?.includes(id));
  if (!label) return;
  const path = productPath(label);
  const title = fullName(label);
  const facts = [label.brewery, label.style, label.abv === null ? null : label.abv.toLocaleString('pt-BR') + '% ABV'].filter(Boolean).join(' · ');
  const allowed = freeOffers(label);
  const presentations = label.presentations.flatMap(presentation => {
    const offers = presentation.offers.filter(offer => allowed.has(offer) && data.isFresh(offer));
    return offers.length ? [{ ...presentation, offers }] : [];
  });
  const brewery = data.breweries.find(item => item.path === '/cervejarias/' + slug(label.brewery ?? ''));
  const style = data.styles.find(item => item.entries.length && item.matches.test(label.style ?? ''));
  const trail = '<p class="trail"><a href="/cervejas">Cervejas</a>' +
    (brewery ? ' / <a href="' + brewery.path + '">' + escapeHtml(brewery.name) + '</a>' : '') +
    (style ? ' / <a href="' + style.path + '">' + escapeHtml(style.name) + '</a>' : '') + '</p>';
  const visibleOffers = presentations.map(presentation =>
    '<h2>' + escapeHtml([presentation.container, presentation.volumeMl ? presentation.volumeMl + ' ml' : null].filter(Boolean).join(' · ') || 'Ofertas consultadas') + '</h2>' +
    '<ul class="cards">' + presentation.offers.map(offer =>
      '<li><strong>' + escapeHtml(offer.shop) + '</strong><p>' + money.format(offer.price) + ' por unidade</p><small>' + checked(offer.observedAt) + '</small></li>',
    ).join('') + '</ul>',
  ).join('');
  const indexable = data.entries.some(entry => entry.label.id === label.id);
  const current = presentations.length === 1 && presentations[0].volumeMl && presentations[0].container
    ? presentations[0].offers : [];
  const prices = current.map(offer => offer.price);
  const structuredOffer = current.length === 1
    ? { '@type': 'Offer', price: prices[0], priceCurrency: 'BRL', availability: 'https://schema.org/InStock',
      seller: { '@type': 'Organization', name: current[0].shop } }
    : current.length > 1 ? { '@type': 'AggregateOffer', priceCurrency: 'BRL', lowPrice: Math.min(...prices),
      highPrice: Math.max(...prices), offerCount: prices.length } : undefined;
  const breadcrumbs = origin && [
    { '@type': 'ListItem', position: 1, name: 'Cervejas', item: origin + '/cervejas' },
    ...(brewery ? [{ '@type': 'ListItem', position: 2, name: brewery.name, item: origin + brewery.path }] : []),
    ...(style ? [{ '@type': 'ListItem', position: brewery ? 3 : 2, name: style.name, item: origin + style.path }] : []),
    { '@type': 'ListItem', position: 2 + Number(Boolean(brewery)) + Number(Boolean(style)), name: title, item: origin + path },
  ];
  return {
    path, title, description: [title, facts, 'Compare preços por embalagem e confira a disponibilidade nas lojas.'].filter(Boolean).join('. '),
    body: trail + (visibleOffers || '<p>Sem oferta com estoque recente confirmado para esta ficha.</p>') +
      '<p class="source">Preço e disponibilidade observados na coleta. O valor final e a entrega são confirmados pela loja.</p>' +
      (label.rating?.score != null && !label.rating.needsReview && label.rating.statusUntappd !== 'revisao' ? '<p>Fonte: Untappd ' +
        '<a href="' + escapeHtml(label.rating.source) + '" target="_blank" rel="noopener noreferrer">' +
        escapeHtml(label.rating.score.toLocaleString('pt-BR')) + ' de 5</a></p>' : '') +
      '<p><a class="action" href="/?rotulo=' + label.id + '">Abrir ficha no catálogo</a></p>',
    indexable,
    structured: indexable && breadcrumbs ? [
      { '@type': 'BreadcrumbList', itemListElement: breadcrumbs },
      { '@type': 'Product', name: label.name, brand: { '@type': 'Brand', name: label.brewery }, url: origin + path,
        ...(structuredOffer && { offers: structuredOffer }) },
    ] : undefined,
  };
}

export function collections(data: SeoCatalog, kind: 'estilos' | 'lojas' | 'cervejarias', id?: string): EditorialPage | undefined {
  const pending = data.breweries.find(row => row.path === pendingBrewery)?.entries.length ?? 0;
  const known = data.breweries.length - Number(pending > 0);
  const types = {
    estilos: { title: 'Estilos de cerveja', description: 'Explore a seleção atual por estilo e encontre rótulos para comparar.', rows: data.styles },
    lojas: { title: 'Lojas de cerveja', description: 'Veja as lojas com ofertas observadas pela Rota da Cerveja.', rows: data.stores },
    cervejarias: { title: 'Cervejarias no catálogo', description: labelCount(data.labels.length) + ' no catálogo. ' +
      known + (known === 1 ? ' cervejaria identificada.' : ' cervejarias identificadas.') +
      (pending ? ' ' + labelCount(pending) + ' com cervejaria a confirmar.' : ''), rows: data.breweries },
  };
  const { title, description, rows } = types[kind];
  if (!id) return {
    path: '/' + kind, title, description, indexable: rows.some(row => row.entries.length),
    body: (kind === 'lojas' ? '<p><a class="action" href="/parcerias">Como incluir minha loja</a></p>' : '') +
      linkList(rows.filter(row => kind === 'lojas' || row.entries.length).map(row => ({
      path: row.path, title: row.name, detail: row.entries.length ? labelCount(row.entries.length) + (kind === 'cervejarias' ? '' : ' em destaque') : 'Ver loja no catálogo',
    }))) + catalogAction,
  };
  const row = rows.find(item => item.path === '/' + kind + '/' + id);
  if (!row) return;
  // Use os mesmos links nos dois sentidos para que uma nova publicação apareça também na página do estilo.
  const related = kind === 'estilos' ? guides.filter(guide => guide.links.some(link => link.path === row.path)) : [];
  return {
    path: row.path, title: kind === 'estilos' ? 'Cervejas ' + row.name : 'Cervejas · ' + row.name,
    description: 'description' in row && typeof row.description === 'string'
      ? row.description : 'Veja os rótulos e as ofertas recentes de ' + row.name + ' no catálogo da Rota.',
    body: (related.length ? '<nav aria-label="Guias sobre o estilo">' +
      linkList(related.map(guide => ({ path: '/guias/' + guide.slug, title: guide.title }))) + '</nav>' : '') +
      listLabels(row.entries) + (kind === 'lojas' && !row.entries.length
      ? '<p>Esta loja tem estoque no catálogo. Alguns preços são exclusivos do Premium.</p>' : '') + catalogAction,
    indexable: row.path !== pendingBrewery && row.entries.length >= 2,
  };
}

const guideImages: Record<string, string> = {
  '/rota-guias.jpg': 'Caderno de degustação e copos de cerveja sobre a mesa',
  '/rota-degustacao.jpg': 'Três copos com cervejas de diferentes cores',
  '/premium-pack.jpg': 'Seleção de cervejas para comparar estilos',
  '/premium-ratings.jpg': 'Avaliação de rótulos de cerveja',
  '/rota-comparar.jpg': 'Comparação de embalagens de cerveja',
  '/rota-cerveja-hero.jpg': 'Copo de cerveja em detalhe',
};

export function guidePage(id?: string, origin?: string): EditorialPage | undefined {
  if (!id) return {
    path: '/guias', title: 'Guias de compra de cerveja', guide: 'index',
    description: 'Entenda os estilos, o amargor e as notas do Untappd. Compare rótulos, embalagens e preços com frete para o seu CEP.',
    image: { path: '/rota-guias.jpg', alt: 'Copos de cerveja artesanal e caderno de degustação sobre a mesa' },
    body: '<ul class="guide-grid">' + guides.map(guide =>
      '<li><a href="/guias/' + escapeHtml(guide.slug) + '"><img src="' + escapeHtml(guide.image) +
      '" alt="" width="360" height="210" loading="lazy"><div><p class="guide-topic">' + escapeHtml(guide.topic) +
      '</p><h2>' + escapeHtml(guide.title) + '</h2><p>' + escapeHtml(guide.description) +
      '</p><span class="guide-cta" aria-hidden="true">Ler guia →</span></div></a></li>',
    ).join('') + '</ul>',
  };
  const guide = guides.find(item => item.slug === id);
  if (!guide) return;
  const path = '/guias/' + id;
  const related = guide.links.filter(link => /^\/[a-z0-9-]+(?:\/[a-z0-9-]+)*$/.test(link.path));
  const publishedOn = guide.publishedOn ?? '2026-12-17';
  const formattedDate = publishedOn.split('-').reverse().join('/');
  return {
    path, title: guide.title, description: guide.description, guide: 'article',
    image: { path: guide.image, alt: guideImages[guide.image] ?? guide.topic },
    body: '<p class="source">Equipe Rota da Cerveja · <time datetime="' + publishedOn + '">' + formattedDate + '</time></p>' +
      '<figure class="guide-figure"><figcaption>' + escapeHtml(guide.summary.title) + '</figcaption><dl>' +
      guide.summary.entries.map(({ term, value }) => '<div><dt>' + escapeHtml(term) + '</dt><dd>' +
        escapeHtml(value) + '</dd></div>').join('') + '</dl></figure>' +
      '<div class="guide-reading">' + guide.sections.map(section => '<section><h2>' + escapeHtml(section.title) +
        '</h2><p>' + escapeHtml(section.text) + '</p></section>').join('') + '</div>' +
      (related.length ? '<section class="guide-related" aria-labelledby="guide-related-title"><h2 id="guide-related-title">Continue a consulta</h2>' +
      linkList(related) + '</section>' : '') +
      '<aside class="guide-account"><div><h2>Quer acompanhar um rótulo?</h2>' +
      '<p>Crie sua conta grátis. A lista de desejos e os alertas de loja fazem parte do Premium.</p></div>' +
      '<a class="action" href="/conta">Conhecer minha conta</a></aside>',
    structured: origin ? [
      { '@type': 'Article', headline: guide.title, description: guide.description, inLanguage: 'pt-BR',
        image: [origin + guide.image], mainEntityOfPage: origin + path, articleSection: guide.topic,
        author: { '@type': 'Organization', name: 'Equipe Rota da Cerveja', url: origin + '/guias' },
        publisher: { '@type': 'Organization', name: 'Rota da Cerveja', url: origin + '/' },
        datePublished: publishedOn, url: origin + path },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Início', item: origin + '/' },
        { '@type': 'ListItem', position: 2, name: 'Guias', item: origin + '/guias' },
        { '@type': 'ListItem', position: 3, name: guide.title, item: origin + path },
      ] },
    ] : undefined,
  };
}

export function sitemapPaths(data: SeoCatalog) {
  const directories = (['estilos', 'lojas', 'cervejarias'] as const).flatMap(kind => {
    const page = collections(data, kind);
    return page?.indexable ? [page.path] : [];
  });
  const catalogPaths = data.entries.length ? ['/cervejas', ...directories,
    ...Array.from({ length: Math.ceil(data.entries.length / pageSize) - 1 }, (_, index) => '/cervejas/pagina/' + (index + 2)),
    ...data.entries.map(entry => entry.path),
    ...[...data.styles, ...data.stores, ...data.breweries].filter(row => row.path !== pendingBrewery && row.entries.length >= 2).map(row => row.path),
  ] : [];
  return ['/', '/premium', '/parcerias', ...catalogPaths, '/guias', ...guides.map(guide => '/guias/' + guide.slug)];
}
