import { load, type CheerioAPI } from 'cheerio';
import type { CatalogScope } from './retailer-sources';

function sameOrigin(href: string, base: URL) {
  try {
    const url = new URL(href, base);
    if (url.origin === base.origin && !url.username && !url.password) return url;
  } catch {
    // Links that cannot be resolved provide no paging evidence.
  }
}

export function nextCatalogPage($: CheerioAPI, page: URL, pageNumber: number, scope?: CatalogScope) {
  // Loja Integrada renders an end-of-list arrow with a bare hash on the last page.
  const links = $('head link[rel="next"], a[rel="next"]').toArray()
    .map(element => $(element).attr('href')?.trim()).filter((value): value is string => Boolean(value && value !== '#'));
  let trayPage: URL | undefined;
  for (const href of links) {
    const next = sameOrigin(href, page);
    if (!next || next.hash) continue;
    const pageKey = ['page', 'pagina', 'pg'].find(name => next.searchParams.get(name) === String(pageNumber + 1));
    if (!pageKey) continue;
    if (pageNumber === 1 && scope?.trayPaging && next.pathname === '/loja/catalogo.php' && next.searchParams.size === 3 &&
      /^\d+$/.test(next.searchParams.get('loja') ?? '') && /^\d+$/.test(next.searchParams.get('categoria') ?? '')) {
      // Some Tray pages also publish a next link on the storefront category. Use it when available.
      trayPage ??= next;
      continue;
    }
    if (next.pathname !== page.pathname) continue;
    const currentFilters = new URLSearchParams(page.search);
    const nextFilters = new URLSearchParams(next.search);
    currentFilters.delete(pageKey);
    nextFilters.delete(pageKey);
    // Some VTEX collections add their public text mapping on the first move.
    if (pageNumber === 1 && !currentFilters.has('map') && nextFilters.get('map') === 'ft') nextFilters.delete('map');
    currentFilters.sort();
    nextFilters.sort();
    if (currentFilters.toString() === nextFilters.toString()) return { advertised: true, next };
  }
  return trayPage ? { advertised: true, next: trayPage } : { advertised: links.length > 0 };
}

export function vtexTotal($: CheerioAPI) {
  const text = $('[class*="totalProducts"]').first().text().replace(/\s+/g, ' ').trim();
  const count = /^([\d.]+)\s+Produtos?$/i.exec(text)?.[1];
  return count === undefined ? undefined : Number(count.replace(/\./g, ''));
}

export function vtexCategoryProducts($: CheerioAPI, page: URL) {
  const products = new Map<string, Record<string, unknown> | undefined>();
  for (const script of $('script[type="application/ld+json"]').toArray()) {
    try {
      const data = JSON.parse($(script).text());
      const nodes = [data?.['@graph'] ?? data].flat();
      for (const node of nodes) {
        if (node?.['@type'] !== 'ItemList' || !Array.isArray(node.itemListElement)) continue;
        for (const entry of node.itemListElement) {
          const href = entry?.item?.['@id'] ?? entry?.item?.url ?? entry?.url;
          const url = typeof href === 'string' ? sameOrigin(href, page) : undefined;
          if (url && url.pathname.endsWith('/p')) {
            products.set(url.href, entry?.item?.['@type'] === 'Product' ? entry.item : undefined);
          }
        }
      }
    } catch {
      // The visible links remain available if the schema markup cannot be read.
    }
  }
  return products;
}

export function vtexClassicPagination($: CheerioAPI, page: URL) {
  for (const script of $('script:not([src])').toArray()) {
    const text = $(script).text();
    const raw = /\.load\(\s*['"]([^'"]*\/buscapagina\?[^'"]*&PageNumber=)['"]\s*\+\s*pageclickednumber/.exec(text)?.[1];
    const pages = Number(/\bpagecount_\d+\s*=\s*(\d+)\s*;/.exec(text)?.[1]);
    const endpoint = raw && sameOrigin(raw, page);
    if (endpoint && endpoint.pathname === '/buscapagina' && Number.isSafeInteger(pages) && pages > 0) {
      return { endpoint, pages };
    }
  }
}

export function vtexClassicTotal($: CheerioAPI) {
  const label = $('.resultado-busca-numero').first().text().replace(/\s+/g, ' ').trim();
  const amount = /^(?:produtos encontrados:\s*)?([\d.]+)$/i.exec(label)?.[1];
  return amount === undefined ? undefined : Number(amount.replace(/\./g, ''));
}

export function isVtexProductUnavailable($: CheerioAPI, page: URL) {
  const slug = /^\/([a-z0-9_-]+)\/p\/?$/i.exec(page.pathname)?.[1];
  if (!slug) return false;
  for (const script of $('script:not([src])').toArray()) {
    const state = /^\s*__STATE__\s*=\s*(\{[^\r\n]*\})\s*;?\s*$/m.exec($(script).text())?.[1];
    if (!state) continue;
    try {
      type CacheRecord = { items?: unknown; sellers?: unknown; commertialOffer?: unknown; AvailableQuantity?: unknown };
      const cache = JSON.parse(state) as Record<string, CacheRecord>;
      const resolve = (ref: unknown) => ref && typeof ref === 'object' && 'id' in ref && typeof ref.id === 'string'
        ? cache[ref.id] : undefined;
      const items = cache['Product:' + slug]?.items;
      const quantities = Array.isArray(items) ? items.flatMap(item => {
        const sellers = resolve(item)?.sellers;
        if (!Array.isArray(sellers) || !sellers.length) return [undefined];
        return sellers.map(seller => resolve(resolve(seller)?.commertialOffer)?.AvailableQuantity);
      }) : [];
      // The page can contain recommended products. Follow references from the current product only.
      if (quantities.length && quantities.every(quantity => quantity === 0)) return true;
    } catch {
      // If the public state is unavailable or malformed, the stock remains unresolved.
    }
  }
  return false;
}

export async function collectSitemapProducts(listing: URL, robots: string, loadXml: (url: URL) => Promise<string>, productPrefix?: string) {
  const sitemap = robots.split(/\r?\n/).flatMap(line => /^Sitemap:\s*(\S+)\s*$/i.exec(line)?.[1] ?? [])
    .map(href => sameOrigin(href, listing)).find(url => url?.pathname === '/sitemap.xml');
  if (!sitemap) throw new Error('Índice oficial de produtos ausente no robots.txt');
  const xml = load(await loadXml(sitemap), { xmlMode: true });
  if (productPrefix && xml('urlset').length) {
    const products = xml('url > loc').toArray().flatMap(element => {
      const url = sameOrigin(xml(element).text(), listing);
      return url?.pathname.startsWith(productPrefix) ? [url.href] : [];
    });
    if (!products.length) throw new Error('Sitemap sem URLs de produto da loja');
    return { products, documents: 1 };
  }
  const parts = xml('sitemap > loc').toArray().flatMap(element => {
    const url = sameOrigin(xml(element).text(), listing);
    return url && /^\/sitemap\/product-\d+\.xml$/.test(url.pathname) ? [url] : [];
  });
  if (!parts.length) throw new Error('Índice sem arquivos de produtos reconhecidos');
  const products: string[] = [];
  for (const part of parts) {
    const doc = load(await loadXml(part), { xmlMode: true });
    const urls = doc('url > loc').toArray().map(element => doc(element).text());
    if (!doc('urlset').length || !urls.length) throw new Error('Arquivo de produtos vazio ou inválido');
    products.push(...urls);
  }
  return { products, documents: parts.length + 1 };
}
