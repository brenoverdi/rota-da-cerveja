import { retailProductPhoto } from '../catalog/retail-product-photo';
import { repairRetailText } from './beer-metadata';
import { load, type CheerioAPI } from 'cheerio';
import { completeCatalogScopes, type CatalogSource } from './retailer-sources';
import { collectSitemapProducts, isVtexProductUnavailable, nextCatalogPage, vtexCategoryProducts, vtexClassicPagination,
  vtexClassicTotal, vtexTotal } from './catalog-discovery';
import { reviewedLabels } from './reviewed-labels';
import { isIndividualBeer, readBeerMetadata } from './beer-metadata';

const userAgent = 'RotaDaCervejaDemo';
const maxBytes = 4 * 1024 * 1024;
type Stock = 'in_stock' | 'out_of_stock' | 'unknown';
export interface CatalogProduct {
  sourceType?: 'affiliate_feed' | 'partner_api' | 'manual' | 'public_html';
  name: string;
  imageUrl?: string;
  productPhotoUrl?: string;
  price: number;
  stock: Stock;
  url: string;
  abv?: number;
  style?: string;
  brewery?: string;
  regularPrice?: number;
  saleStartsAt?: string;
  observedAt?: string;
}

export interface CatalogCoverage {
  listingPages: number;
  discoveryLinks: number;
  candidates: number;
  checked: number;
  offerLimit: number | null;
  pageLimit: number;
  morePages: boolean;
  status?: 'complete' | 'partial' | 'blocked';
  unavailable?: number;
  unresolved?: number;
  reportedTotal?: number;
  issueSamples?: { url: string; reason: string }[];
  retryAfter?: string;
  detail?: string;
}

export function allowsCatalogPath(robots: string, url: URL): boolean {
  const groups: { agents: string[]; rules: { allowed: boolean; path: string }[] }[] = [];
  let group: (typeof groups)[number] | undefined;
  let previousDirective = '';
  for (const line of robots.split(/\r?\n/)) {
    const field = /^(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i.exec(line.split('#', 1)[0].trim());
    if (!field) continue;
    const directive = field[1].toLowerCase();
    if (directive === 'user-agent') {
      if (!group || previousDirective !== 'user-agent') {
        group = { agents: [], rules: [] };
        groups.push(group);
      }
      group.agents.push(field[2].toLowerCase());
    } else if (group && (field[2].startsWith('/') || field[2].startsWith('*'))) {
      group.rules.push({ allowed: directive === 'allow', path: field[2] });
    }
    previousDirective = directive;
  }

  const specific = groups.filter(({ agents }) => agents.includes(userAgent.toLowerCase()));
  const applicable = specific.length ? specific : groups.filter(({ agents }) => agents.includes('*'));
  const path = url.pathname + url.search;
  const matches = applicable.flatMap(({ rules }) => rules).filter((rule) => {
    const end = rule.path.endsWith('$');
    const pattern = (end ? rule.path.slice(0, -1) : rule.path).split('*')
      .map((part) => part.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')).join('.*');
    return new RegExp('^' + pattern + (end ? '$' : '')).test(path);
  });
  const precedence = (rule: (typeof matches)[number]) => rule.path.replace(/\*|\$$/g, '').length;
  matches.sort((a, b) => precedence(b) - precedence(a) || Number(b.allowed) - Number(a.allowed));
  return matches[0]?.allowed ?? true;
}

class CatalogHttpError extends Error {
  constructor(readonly status: number, readonly retryAfter: string | null) {
    super('HTTP ' + status);
  }
}

async function download(url: URL, mode: 'html' | 'robots' | 'xml' | 'json' = 'html'): Promise<string> {
  const response = await fetch(url, {
    headers: { 'User-Agent': userAgent + '/1.0', 'Accept': {
      robots: 'text/plain', xml: 'application/xml, text/xml', html: 'text/html', json: 'application/json',
    }[mode] },
    redirect: 'error',
    signal: AbortSignal.timeout(12000),
  });
  if (mode === 'robots' && response.status === 404) {
    await response.body?.cancel();
    return '';
  }
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw new CatalogHttpError(response.status, response.headers.get('retry-after'));
  }
  const expectedType = { xml: /^(?:application|text)\/xml\b/i, html: /^text\/html\b/i, json: /^application\/json\b/i };
  if (mode !== 'robots' && !expectedType[mode].test(response.headers.get('content-type') ?? '')) {
    await response.body.cancel();
    throw new Error('Resposta sem ' + mode.toUpperCase());
  }
  const reader = response.body.getReader();
  const contentType = response.headers.get('content-type') ?? '';
  const decoder = new TextDecoder(/charset\s*=\s*["']?(?:iso-8859-1|windows-1252)\b/i.test(contentType)
    ? 'windows-1252' : 'utf-8');
  let size = 0;
  let content = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return content + decoder.decode();
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new Error('Resposta acima de 4 MiB');
    }
    content += decoder.decode(value, { stream: true });
  }
}

function sameOriginProductLink(href: string, base: URL): URL | undefined {
  try {
    const url = new URL(href, base);
    if (url.origin !== base.origin || url.username || url.password || url.pathname === '/') return;
    url.search = '';
    url.hash = '';
    return url;
  } catch {
    return;
  }
}

function stockFromSchema(value: string): Stock {
  const state = value.split('/').pop()?.toLowerCase();
  if (state === 'instock') return 'in_stock';
  if (state === 'outofstock' || state === 'soldout') return 'out_of_stock';
  return 'unknown';
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : {};
}

function normalizedName(name: string): string {
  return name.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function isBeerOffer(product: CatalogProduct): boolean {
  const title = normalizedName(product.name);
  if (/^(?:vinho|espumante|cachaca|licor|vodka|whisk(?:y|ey)|gin|energetico|refrigerante|sidra|lupulo|malte|fermento)\b/.test(title)) {
    return false;
  }
  return Boolean(product.style) || /\b(?:cerveja|chopp?|biere|bier|beer)\b/.test(title);
}

function matchesOfferPage(offerUrl: unknown, url: URL): boolean {
  if (typeof offerUrl !== 'string') return false;
  const target = sameOriginProductLink(offerUrl, url);
  return target?.pathname.replace(/\/$/, '') === url.pathname.replace(/\/$/, '');
}

function trayCategoryProducts($: CheerioAPI) {
  const products = new Map<string, Record<string, unknown>>();
  for (const script of $('script').toArray()) {
    const assignment = /^\s*dataLayer\s*=\s*(\[[\s\S]*\])\s*;?\s*$/.exec($(script).text());
    if (!assignment) continue;
    try {
      for (const entry of (JSON.parse(assignment[1]) as unknown[]).map(object)) {
        if (!Array.isArray(entry.listProducts)) continue;
        for (const item of entry.listProducts.map(object)) {
          if (typeof item.urlProduct === 'string') products.set(item.urlProduct, item);
        }
      }
    } catch { /* An unreadable listing falls back to the product pages. */ }
  }
  return products;
}

function readTrayCategoryOffer($: CheerioAPI, cardLink: Parameters<CheerioAPI>[0], item: Record<string, unknown>, url: URL): CatalogProduct | undefined {
  const link = $(cardLink);
  const name = link.find('.product-name').text().trim();
  const price = reais(link.find('.current-price').first().text());
  const button = link.closest('.product').find('a.product-button').first();
  if (!name || item.nameProduct !== name || item.availability !== 'YES' ||
      !matchesOfferPage(item.urlProduct, url) || !matchesOfferPage(button.attr('href'), url) ||
      normalizedName(button.text()) !== 'comprar' || !Number.isFinite(price) || price <= 0 ||
      price !== Number(item.sellPrice) || !isIndividualBeer(name)) return;
  const regularPrice = Number(item.price);
  return {
    name, price, url: url.href, stock: 'in_stock',
    ...(Number.isFinite(regularPrice) && regularPrice > price && { regularPrice }),
    ...(typeof item.brand === 'string' && item.brand.trim() && { brewery: item.brand.trim() }),
    ...(typeof item.urlImage === 'string' && item.urlImage.startsWith('https://images.tcdn.com.br/') && { imageUrl: item.urlImage }),
    ...readBeerMetadata(name, typeof item.category === 'string' ? 'Estilo: ' + item.category : ''),
  };
}

function reais(text: string): number {
  const match = /^\s*R\$\s*((?:\d{1,3}(?:\.\d{3})+|\d+),\d{2})(?:\s+por unidade)?\s*$/i.exec(text);
  return match ? Number(match[1].replace(/\./g, '').replace(',', '.')) : NaN;
}

function unitOffers(value: unknown): Record<string, unknown>[] {
  return [value].flat().map(object).flatMap(offer => {
    if (offer['@type'] !== 'AggregateOffer') return [offer];
    const offers = Array.isArray(offer.offers) ? offer.offers.map(object) : [object(offer.offers)];
    // Several prices can represent variants, packs or different merchants. A single child offer is attributable.
    if (Number(offer.offerCount) !== 1 || offers.length !== 1 || Number(offer.lowPrice) !== Number(offer.highPrice)) return [];
    return [{
      ...offers[0],
      url: offers[0].url ?? offer.url,
      eligibleQuantity: offers[0].eligibleQuantity ?? offer.eligibleQuantity,
    }];
  });
}

export function readVtexCategoryOffer(node: Record<string, unknown>, url: URL): CatalogProduct | undefined {
  if (!matchesOfferPage(node['@id'], url) || typeof node.name !== 'string') return;
  const name = node.name.replace(/\s+/g, ' ').trim();
  if (!name || !isIndividualBeer(name)) return;
  const [offer, ...variants] = unitOffers(node.offers);
  if (!offer || variants.length || (offer.url && !matchesOfferPage(offer.url, url))) return;
  const quantity = object(offer.eligibleQuantity);
  const price = Number(offer.price);
  const stock = stockFromSchema(String(offer.availability ?? ''));
  if (offer.priceCurrency !== 'BRL' || !Number.isFinite(price) || price <= 0 ||
    Number(quantity.minValue ?? quantity.value) > 1 || stock === 'unknown') return;
  const details = readBeerMetadata(name, typeof node.description === 'string' ? node.description : '');
  const brandName = object(node.brand).name;
  const brewery = typeof brandName === 'string' ? brandName.trim() : '';
  const [image] = [node.image].flat();
  const imageUrl = typeof image === 'string' ? httpsPhoto(image, url) : undefined;
  return { name, price, stock, url: url.href, ...details, ...(brewery && { brewery }), ...(imageUrl && { imageUrl }) };
}

function httpsPhoto(value: string, page: URL) {
  try {
    const resolved = new URL(value, page);
    if (resolved.protocol === 'https:' && !resolved.username && !resolved.password) return resolved.href;
  } catch {
    // The product remains useful when the storefront publishes an invalid image URL.
  }
}

function readProductNodes($: CheerioAPI) {
  return $('script[type="application/ld+json"]').toArray().flatMap((element) => {
    try {
      const data: unknown = JSON.parse($(element).text());
      const nodes = object(data)['@graph'];
      const candidates = Array.isArray(data) ? data : Array.isArray(nodes) ? nodes : [data];
      return candidates.map(object).filter((node) => [node['@type']].flat().includes('Product'));
    } catch {
      return [];
    }
  });
}

function exactStructuredProduct(nodes: Record<string, unknown>[], url: URL) {
  return nodes.find(node => typeof node.name === 'string' && unitOffers(node.offers)
    .some(offer => matchesOfferPage(offer.url, url)));
}

export function readCatalogProduct(html: string, url: URL, format?: CatalogSource['format']): CatalogProduct | undefined {
  const $ = load(html);
  const isCanonicalProduct = matchesOfferPage($('head link[rel="canonical"]').attr('href'), url);
  const productNodes = readProductNodes($);
  const verifiedStructuredTitle = format === 'structured-product' && isCanonicalProduct
    ? exactStructuredProduct(productNodes, url)?.name : undefined;
  const title = ($('h1').first().text() ||
    (format === 'bierbrau' ? $('h2').first().text() : '') ||
    (format === 'vtex-classic' && isCanonicalProduct ? $('.productName').first().text() : '') ||
    (typeof verifiedStructuredTitle === 'string' ? verifiedStructuredTitle : '')).replace(/\s+/g, ' ').trim();
  if (!title || !isIndividualBeer(title)) return;

  // Some pages embed recommendations ahead of the actual product. Use only offers for this page.
  const productMatch = productNodes.flatMap((node) => unitOffers(node.offers).filter((offer) => {
    if (offer.url) return matchesOfferPage(offer.url, url);
    if (typeof node['@id'] === 'string') return matchesOfferPage(node['@id'], url);
    return typeof node.name !== 'string' || normalizedName(node.name) === normalizedName(title);
  }).map(offer => ({ node, offer }))).find(({ offer }) => offer.priceCurrency === 'BRL' && Number(offer.price) > 0);
  const productOffer = productMatch?.offer;
  if (format === 'bierbrau' && (!productMatch || !matchesOfferPage(productOffer?.url, url) ||
    unitOffers(productMatch.node.offers).length !== 1 || typeof productMatch.node.name !== 'string' ||
    normalizedName(productMatch.node.name) !== normalizedName(title) ||
    stockFromSchema(String(productOffer?.availability ?? '')) === 'unknown' ||
    !/\b\d+(?:[.,]\d+)?\s*(?:ml|l)\b/i.test(title))) return;

  const quantity = object(productOffer?.eligibleQuantity);
  if (Number(quantity.minValue ?? quantity.value) > 1) return;

  const isNuvemshopProduct = matchesOfferPage($('head meta[property="og:url"]').attr('content'), url);
  const nuvemshopPrice = isNuvemshopProduct ? $('head meta[property="nuvemshop:price"]').attr('content') : undefined;
  let visiblePrice: number | undefined;
  let visibleRegularPrice: number | undefined;
  let visibleStock: Stock = 'unknown';
  let visibleBrewery: string | undefined;
  if (isCanonicalProduct && (format === 'cervejabox' || format === 'vtex-classic')) {
    // The main offer exposes the regular consumer price separately from member and installment prices.
    const mainOffer = $(format === 'cervejabox' ? '.wrapper.preco' : '.plugin-preco')
      .filter((_, element) => $(element).find('.valor-por .skuBestPrice').length > 0).first();
    visiblePrice = reais(mainOffer.find('.valor-por .skuBestPrice').first().text());
    visibleRegularPrice = reais(mainOffer.find('.valor-de .skuListPrice').first().text());
    const listedBrand = $('.wrapper.marca .brandName').first().text().trim();
    if (listedBrand && normalizedName(listedBrand) !== 'cervejabox') visibleBrewery = listedBrand;
    const isShown = (selector: string) => $(selector).toArray().some(element =>
      /^display:\s*block;?$/i.test(($(element).attr('style') ?? '').trim()));
    if (isShown('a.buy-button.buy-button-ref')) visibleStock = 'in_stock';
    else if (isShown('.unavailable-button')) visibleStock = 'out_of_stock';
  } else if (isCanonicalProduct && format === 'imigrantes') {
    const mainOffer = $('.productPage__priceBox').first();
    visiblePrice = reais(mainOffer.find('.productPage__price').first().text());
    visibleRegularPrice = reais(mainOffer.find('.productPage__priceFrom').first().text());
    if (Number.isFinite(visiblePrice) && $('button.productPage__buy:not([disabled]):not([aria-disabled="true"])').length) {
      visibleStock = 'in_stock';
    }
  }
  const price = Number(productOffer?.price ?? nuvemshopPrice ?? visiblePrice ?? $('[itemprop="price"]').first().attr('content'));
  if (!Number.isFinite(price) || price <= 0) return;
  const availability = $('[itemprop="availability"]').first();
  let stock = stockFromSchema(String(productOffer?.availability ?? availability.attr('content') ?? availability.attr('href') ?? ''));
  if (stock === 'unknown') stock = visibleStock;
  const nuvemshopStock = isNuvemshopProduct ? $('head meta[property="nuvemshop:stock"]').attr('content') : undefined;
  if (stock === 'unknown' && nuvemshopStock && /^\d+$/.test(nuvemshopStock)) {
    stock = Number(nuvemshopStock) > 0 ? 'in_stock' : 'out_of_stock';
  }
  // Keep the source's HTTPS product photo URL; missing metadata must not remove the offer.
  const schemaImageCandidate = [productMatch?.node.image].flat()[0];
  const schemaImage = typeof schemaImageCandidate === 'string' ? schemaImageCandidate : object(schemaImageCandidate).url;
  const image = $('meta[property="og:image:secure_url"]').first().attr('content')
    ?? $('meta[property="og:image"], meta[itemprop="image"]').first().attr('content')
    ?? (isCanonicalProduct && (format === 'cervejabox' || format === 'vtex-classic') ? $('#image-main').attr('src') : undefined)
    ?? (typeof schemaImage === 'string' ? schemaImage : undefined);
  const imageUrl = image ? httpsPhoto(image, url) : undefined;
  // Some pages provide a storefront logo before the product's actual image.
  // Keep the original value separate so prior evidence for this offer stays comparable.
  const gallery = url.hostname === 'www.gratcellars.com.br'
    ? $('meta[property="og:image"][content]').map((_, tag) => $(tag).attr('content')).get()
      .filter(candidate => candidate.startsWith('https://assets.betalabs.net/production/gratcellars/item-images/'))
    : [];
  const selectedPhoto = [imageUrl, schemaImage, ...(new Set(gallery).size === 1 ? gallery : [])]
    .flatMap(candidate => typeof candidate === 'string' ? [retailProductPhoto(httpsPhoto(candidate, url))] : [])
    .find(Boolean);
  const productPhotoUrl = selectedPhoto && selectedPhoto !== imageUrl ? selectedPhoto : undefined;
  // Read only the current product's description. Related cards often carry different ABVs and prices.
  const specification = $('[itemprop="description"], #descricao, #descricao-produto, .js-product-description, .product__description, .product-description, .productDescription, .productPage__short-description').first();
  const specificationText = specification.find('script, style').remove().end()
    .find('br, p, li, tr, dt, dd').prepend('\n').end().text().split('\n').map(line => line.trim()).join('\n');
  const properties = [productMatch?.node.additionalProperty].flat().map(object)
    .filter(property => typeof property.name === 'string' && ['string', 'number'].includes(typeof property.value))
    .map(property => property.name + ': ' + property.value).join('\n');
  const schemaDescription = typeof productMatch?.node.description === 'string' ? productMatch.node.description : '';
  const characteristics = isCanonicalProduct ? $('#caracteristicas li').map((_, element) => $(element).text().trim()).get() : [];
  const facts = format === 'bierbrau' ? $('div.bg-secondary').toArray().flatMap(element => {
    const [label, value] = $(element).children('div, span, p').map((_, child) => $(child).text().trim()).get();
    if (label === 'Tipo' && value) return ['Estilo: ' + value];
    // The storefront uses 0% as a placeholder when the alcoholic strength is missing.
    if (label === 'ABV' && value && !/^0(?:[.,]0+)?%$/.test(value)) return ['ABV: ' + value];
    return [];
  }) : [];
  const name = format === 'bierbrau' ? title.replace(/\b(LT|GF)\s+(?=\d+(?:[.,]\d+)?\s*(?:ml|l)\b)/i,
    (_, unit: string) => unit.toUpperCase() === 'LT' ? 'Lata ' : 'Garrafa ') : title;
  const details = readBeerMetadata(name, [...facts, specificationText, properties, ...characteristics, schemaDescription].join('\n'));
  // This storefront uses the brand field for sellers and catalog suppliers.
  const brandValue = format === 'structured-product' ? undefined : productMatch?.node.brand;
  const brand = typeof brandValue === 'string' ? brandValue : object(brandValue).name;
  const storefrontBrand = $('.principal [itemprop="brand"]').first().text().trim().replace(/^Marca:\s*/i, '').trim();
  const titleBrewery = format === 'nuvemshop-brand-prefix' && / - /.test(title) ? title.split(' - ', 1)[0].trim() : undefined;
  const characteristicBrewery = characteristics.map(entry => /^Cervejaria\s*:\s*(.+)$/i.exec(entry)?.[1]).find(Boolean);
  const declaredBrand = typeof brand === 'string' ? brand.trim() : '';
  const brewery = declaredBrand && (format !== 'bierbrau' || normalizedName(declaredBrand) !== 'a definir')
    ? declaredBrand : visibleBrewery || storefrontBrand || characteristicBrewery || titleBrewery;
  const priceSpecs = [productOffer?.priceSpecification].flat().map(object);
  const regularPrice = Number(priceSpecs.find(item => item.priceType === 'https://schema.org/StrikethroughPrice' &&
    (item.priceCurrency ?? productOffer?.priceCurrency) === 'BRL')?.price ?? visibleRegularPrice);
  const start = productOffer?.validFrom;
  const saleStartsAt = typeof start === 'string' && /^\d{4}-\d{2}-\d{2}/.test(start) && Number.isFinite(Date.parse(start))
    ? new Date(start).toISOString() : undefined;
  return {
    name, price, stock, url: url.href, ...details,
    ...(imageUrl && { imageUrl }), ...(productPhotoUrl && { productPhotoUrl }), ...(brewery && { brewery }),
    ...(Number.isFinite(regularPrice) && regularPrice > price && { regularPrice }),
    ...(saleStartsAt && { saleStartsAt }),
  };
}

export function readPublicBeerMenu(payload: unknown, listing: URL, robots: string) {
  const body = object(payload);
  const data = object(body.data);
  if (body.sucesso !== true || !Array.isArray(data.produtos) || !Array.isArray(data.categorias) ||
    !data.categorias.some(category => object(category).nome === 'Cervas')) throw new Error('Cardápio sem a categoria pública de cervejas');
  const beerSections = new Set(['Cervas', 'Linha Fixa', 'Novidades', 'Promo']);
  const offers: CatalogProduct[] = [];
  const problems: { url: string; reason: string }[] = [];
  const candidates = new Set<number>();
  const observedAt = new Date().toISOString();
  for (const raw of data.produtos) {
    const item = object(raw);
    if (typeof item.nome !== 'string' || typeof item.id !== 'number' || !Number.isSafeInteger(item.id) || item.id < 1 ||
      !beerSections.has(String(object(item.categoria).nome)) || candidates.has(item.id) ||
      item.removido !== false || item.brinde === true || item.tipoDeVenda !== 'Unidade' ||
      item.qtdeMinima !== 1 || !isIndividualBeer(item.nome) || !/\b\d+(?:[.,]\d+)?\s*(?:ml|l)\b/i.test(item.nome)) continue;
    const url = new URL('/', listing);
    url.searchParams.set('c', String(item.id));
    candidates.add(item.id);
    const description = typeof item.descricao === 'string' ? load(item.descricao).text() : '';
    const brewery = /\bCervejarias?\s*:?\s+([^.<\r\n]+?)(?=\s+[-–]|[.\r\n]|$)/i.exec(description)?.[1]?.trim();
    const price = item.preco;
    if (!allowsCatalogPath(robots, url) || !brewery || item.exibirPrecoNoCardapio !== true ||
      typeof price !== 'number' || !Number.isFinite(price) || price <= 0 ||
      typeof item.temEstoque !== 'boolean' || typeof item.disponivelParaDelivery !== 'boolean') {
      problems.push({ url: url.href, reason: 'Identidade, estoque ou preço individual sem confirmação no cardápio' });
      continue;
    }
    // Product inventory and the store's opening hours are separate fields in the public menu.
    const stock: Stock = item.temEstoque && item.disponivelParaDelivery ? 'in_stock' : 'out_of_stock';
    const firstImage = Array.isArray(item.imagens) ? object(item.imagens[0]).linkImagem : undefined;
    const imageUrl = typeof firstImage === 'string' && /^[a-z0-9._-]+\.(?:png|webp|jpe?g)$/i.test(firstImage)
      ? new URL('/images/empresa/' + firstImage, listing).href : undefined;
    const regularPrice = typeof item.precoAntigo === 'number' && item.precoAntigo > price ? item.precoAntigo : undefined;
    offers.push({ name: item.nome, brewery, price, stock, url: url.href, observedAt, imageUrl, regularPrice,
      ...readBeerMetadata(item.nome, description.replace(/\bTeor\s+(?=\d)/i, 'ABV: ')) });
  }
  return { candidates: candidates.size, offers, problems };
}

export function readInfinitePayPage(payload: unknown, listing: URL, category: string, today: string) {
  const body = object(payload);
  if (body.success !== true || !Array.isArray(body.data) || !Array.isArray(body.categories) ||
    !body.categories.some(entry => object(entry).slug === category && object(entry).name === 'Cervejas')) {
    throw new Error('A resposta da loja não confirma a categoria de cervejas solicitada');
  }
  const producers = body.categories.map(object).map(entry => entry.name)
    .filter((name): name is string => typeof name === 'string' &&
      !/^(?:todos|copos|abridores|lan[cç]amentos|cervejas|categoria|para[ií]so cervejeiro)\b/i.test(name))
    .sort((a, b) => b.length - a.length);
  const products = body.data.map(raw => {
    const entry = object(raw);
    const product = object(object(entry.info).sales_product);
    if (typeof product.slug !== 'string' || !/^[a-z0-9][a-z0-9-]*$/.test(product.slug) ||
      entry.path !== listing.pathname + '/' + product.slug) {
      return { reason: 'Link do produto fora da loja ou sem identificação' };
    }
    const url = new URL(entry.path, listing).href;
    if (product.product_type !== 'physical' || typeof product.name !== 'string') return { url, skipped: true };
    const name = product.name.trim();
    const display = normalizedName(name);
    const brewery = producers.find(producer => display.startsWith(normalizedName(producer) + ' '));
    const label = brewery ? display.slice(normalizedName(brewery).length).trim() : display;
    if (!isIndividualBeer(name) || !isIndividualBeer(label)) return { url, skipped: true };
    const variants = Array.isArray(product.variations) ? product.variations : [];
    const variant = object(variants[0]);
    const description = typeof variant.description === 'string' ? variant.description : '';
    // The seller publishes an expiry date in the variation details for some batches.
    const expiry = /(?:^|\n)\s*validade\s*:\s*(\d{1,2})[ ./-]+(\d{1,2})[ ./-]+(20\d{2})\b/i.exec(description);
    if (expiry) {
      const date = expiry[3] + '-' + expiry[2].padStart(2, '0') + '-' + expiry[1].padStart(2, '0');
      if (new Date(date + 'T00:00:00Z').toJSON()?.slice(0, 10) === date && date < today) return { url, skipped: true };
    }
    const price = variant.price;
    const quantity = variant.quantity;
    if (!brewery || variants.length !== 1 || variant.stock_control !== true ||
      typeof price !== 'number' || !Number.isSafeInteger(price) || price <= 0 ||
      typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 0 ||
      variant.down_payment_price !== 0) return { url, reason: 'Fabricante, oferta individual, preço integral ou estoque sem confirmação' };
    const promo = variant.promotional_price;
    const discounted = typeof promo === 'number' && Number.isSafeInteger(promo) && promo > 0 && promo < price;
    const imageUrl = typeof product.photo === 'string' ? httpsPhoto(product.photo, listing) : undefined;
    const offer: CatalogProduct = {
      name, brewery, url, imageUrl, price: (discounted ? promo : price) / 100,
      stock: quantity > 0 ? 'in_stock' : 'out_of_stock', ...(discounted && { regularPrice: price / 100 }),
      ...readBeerMetadata(name, 'Estilo: ' + description),
    };
    return { url, offer };
  });
  return { products, meta: object(body.meta) };
}

export async function collectPublicCatalog(source: CatalogSource, resumeOffers: CatalogProduct[] = []) {
  const startedAt = new Date().toISOString();
  const listing = new URL(source.listing);
  const scope = completeCatalogScopes[source.id];
  const offers: CatalogProduct[] = [];
  const links = new Map<string, URL>();
  const discoveryLinks = new Set<string>();
  const unavailable = new Set<string>();
  const categoryOffers = new Map<string, CatalogProduct>();
  const categoryConflicts = new Set<string>();
  const excludedProducts = new Set<string>();
  const notes = new Set<string>();
  const resumed = new Map(resumeOffers.map(offer => [offer.url, offer]));
  const coverage: CatalogCoverage & { unavailable: number; unresolved: number } = {
    listingPages: 0, discoveryLinks: 0, candidates: 0, checked: 0,
    offerLimit: null, pageLimit: 100, morePages: false,
    status: 'partial', unavailable: 0, unresolved: 0,
  };
  let skipped = 0;
  let error: string | null = null;
  let blocked = false;
  const issueSamples: NonNullable<CatalogCoverage['issueSamples']> = [];
  function reportIssue(url: URL, reason: string) {
    coverage.unresolved++;
    if (issueSamples.length < 10) issueSamples.push({ url: url.href, reason });
  }
  function recordThrottle(issue: unknown) {
    if (!(issue instanceof CatalogHttpError) || issue.status !== 429) return;
    const now = Date.now();
    const delay = issue.retryAfter && /^\d+$/.test(issue.retryAfter)
      ? now + Number(issue.retryAfter) * 1000 : Date.parse(issue.retryAfter ?? '');
    // The host may enforce a shared quota across HTML and robots.txt.
    const retryAt = Number.isFinite(delay) ? Math.max(now + 120_000, delay) : now + 3_600_000;
    coverage.retryAfter = new Date(retryAt).toISOString();
  }
  const pause = (milliseconds = 600) => new Promise(resolve => setTimeout(resolve, milliseconds));
  try {
    const robots = await download(new URL('/robots.txt', listing), 'robots');
    if (!allowsCatalogPath(robots, listing)) throw new Error('Vitrine excluída pelo robots.txt');
    if (source.id === 'mamae-bebidas') {
      // The beer category provides prices and a purchase link per card. Other categories include spirits.
      let last = 1;
      const seen = new Set<string>();
      for (let n = 1; n <= Math.min(last, coverage.pageLimit); n++) {
        const page = new URL(listing);
        if (n > 1) page.searchParams.set('page_number', String(n));
        if (!allowsCatalogPath(robots, page)) { reportIssue(page, 'Página excluída'); break; }
        await pause();
        let html: string;
        try {
          html = await download(page);
        } catch (issue) {
          if (!(issue instanceof Error) || issue.name !== 'TimeoutError') throw issue;
          await pause(2000);
          html = await download(page);
        }
        const $ = load(html);
        coverage.listingPages++;
        const previous = seen.size;
        for (const link of $('a[href^="?page_number="]').toArray()) {
          const value = Number(new URL($(link).attr('href')!, page).searchParams.get('page_number'));
          if (Number.isSafeInteger(value)) last = Math.max(last, value);
        }
        for (const link of $(source.productLinks).toArray()) {
          const card = $(link).closest('.item');
          const url = new URL($(link).attr('href') || '', listing);
          if (url.origin !== listing.origin || !url.pathname.startsWith('/produtos/') || seen.has(url.href)) continue;
          seen.add(url.href);
          const name = card.find('img').first().attr('alt')?.trim() || '';
          if (/(?:^|[\s-])(?:cx|caixa|c[/-]0?\d{1,2})(?:[\s-]|$)/i.test(name + ' ' + url.pathname) ||
              !allowsCatalogPath(robots,url) || !isIndividualBeer(name) || !isIndividualBeer(url.pathname.split('/').pop()!.replace(/-/g,' ')) ||
              !/\d\s*ml\b/i.test(name) || /\b(?:barril|chope|chopp|hidromel|vinho|sidra)\b/i.test(name)) { skipped++; continue; }
          coverage.candidates++;
          const buy = card.find('a.theme-btn').filter((_, el) => /^comprar$/i.test($(el).text().trim()) && $(el).attr('href') === url.href);
          const amount = card.find('.price .value').last().text().trim().match(/^R\$\s*([\d.]+,\d{2})$/);
          if (/produto indisponível/i.test(card.text())) {
            // A confirmed sell-out must supersede the prior price even on a partial scan.
            coverage.unavailable++;
            coverage.checked++;
            const priorPrice = Number(amount?.[1].replace(/\./g,'').replace(',','.'));
            if (priorPrice > 0) offers.push({name, price:priorPrice, stock:'out_of_stock', url:url.href,
              sourceType:'public_html', observedAt:new Date().toISOString()});
            continue;
          }
          if (!buy.length || !amount) { reportIssue(url, 'Sem compra ou preço confirmado'); continue; }
          const price = Number(amount[1].replace(/\./g,'').replace(',','.'));
          if (!(price > 0)) { reportIssue(url, 'Preço inválido'); continue; }
          const imageUrl = card.find('img').first().attr('src');
          offers.push({name, price, stock:'in_stock', url:url.href, sourceType:'public_html',
            observedAt:new Date().toISOString(), ...readBeerMetadata(name, ''),
            ...(imageUrl?.startsWith('https://cdn.izap.com.br/') && {imageUrl})});
          coverage.checked++;
        }
        if (previous === seen.size) { reportIssue(page, 'Página vazia ou repetida'); break; }
      }
      coverage.issueSamples = issueSamples;
      coverage.discoveryLinks = seen.size;
      coverage.morePages = last > coverage.listingPages;
      if (last > 1 && !coverage.morePages && !coverage.unresolved && offers.length) coverage.status = 'complete';
      return { name:source.name, listing:source.listing, offers, skipped, coverage, error, startedAt, checkedAt:new Date().toISOString() };
    }
    if (source.id === 'cellars') notes.add('A vitrine não informa o total de cervejas por categoria');
    if (source.infinitePayCategory) {
      if (listing.origin !== 'https://loja.infinitepay.io' || !/^\/[a-z0-9-]+$/.test(listing.pathname)) {
        throw new Error('Identificação inválida da vitrine InfinitePay');
      }
      // This feed is the public read route used when the storefront loads another product page.
      const feed = new URL('/social_commerce/store' + listing.pathname,
        'https://infinitepay-invoice-api.services.production.infinitepay.io');
      const feedRobots = await download(new URL('/robots.txt', feed), 'robots');
      const observedAt = new Date().toISOString();
      const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo' }).format(new Date(observedAt));
      const seen = new Set<string>();
      feed.searchParams.set('per_page', '24');
      feed.searchParams.set('categories', source.infinitePayCategory);
      feed.searchParams.set('product_type', 'physical,service,digital');
      for (let page = 1; page <= coverage.pageLimit; page++) {
        feed.searchParams.set('page', String(page));
        if (!allowsCatalogPath(feedRobots, feed)) throw new Error('Feed excluído pelo robots.txt');
        let current;
        try {
          await pause();
          current = readInfinitePayPage(JSON.parse(await download(feed, 'json')), listing, source.infinitePayCategory, today);
        } catch (issue) {
          if (page === 1) throw issue;
          recordThrottle(issue);
          reportIssue(listing, issue instanceof Error ? issue.message : 'Falha ao carregar página do feed');
          coverage.morePages = true;
          break;
        }
        const { products, meta } = current;
        coverage.listingPages++;
        if (typeof meta.total_count === 'number' && Number.isSafeInteger(meta.total_count) && meta.total_count >= 0) {
          coverage.reportedTotal ??= meta.total_count;
        }
        if (meta.current_page !== page || meta.total_count !== coverage.reportedTotal ||
          (page > 1 && products.length === 0)) {
          reportIssue(listing, 'A paginação ou o total publicado mudou durante a coleta');
          coverage.morePages = true;
          break;
        }
        for (const product of products) {
          if (product.url && !seen.has(product.url)) {
            seen.add(product.url);
            coverage.checked++;
            if (!allowsCatalogPath(robots, new URL(product.url))) reportIssue(listing, 'Ficha excluída pelo robots.txt');
            else if (product.offer) offers.push({ ...product.offer, observedAt });
            else if (product.skipped) skipped++;
            else if (product.reason) reportIssue(new URL(product.url), product.reason);
          } else reportIssue(listing, 'Ficha sem endereço estável ou repetida no feed');
        }
        if (meta.next_page === null) break;
        if (meta.next_page !== page + 1 || page === coverage.pageLimit) {
          reportIssue(listing, 'A continuação do feed não pôde ser confirmada');
          coverage.morePages = true;
          break;
        }
      }
      coverage.candidates = coverage.reportedTotal ?? seen.size;
      coverage.issueSamples = issueSamples;
      coverage.discoveryLinks = seen.size;
      coverage.unavailable = offers.filter(offer => offer.stock === 'out_of_stock').length;
      if (coverage.checked !== coverage.candidates || coverage.unresolved || !offers.length) {
        coverage.detail = 'Há fichas, estoque ou páginas sem confirmação no feed público';
      } else coverage.status = 'complete';
      if (issueSamples.length) coverage.issueSamples = issueSamples;
      return { name: source.name, listing: source.listing, offers, skipped, coverage, error,
        startedAt, checkedAt: new Date().toISOString() };
    }
    if (source.publicBeerMenu) {
      const menu = new URL('/api/produtos/venda/DELIVERY', listing);
      if (!allowsCatalogPath(robots, menu)) throw new Error('Cardápio excluído pelo robots.txt');
      const result = readPublicBeerMenu(JSON.parse(await download(menu, 'json')), listing, robots);
      const unresolved = result.problems.length;
      const status: NonNullable<CatalogCoverage['status']> = result.candidates && !unresolved ? 'complete' : 'partial';
      return {
        name: source.name, listing: source.listing, offers: result.offers, skipped: 0, error: null, startedAt,
        checkedAt: new Date().toISOString(),
        coverage: {
          ...coverage, listingPages: 1, discoveryLinks: result.candidates, candidates: result.candidates,
          checked: result.candidates, unresolved, unavailable: result.offers.filter(offer => offer.stock === 'out_of_stock').length,
          status,
          detail: unresolved ? 'Há itens sem dados suficientes no cardápio público'
            : result.candidates ? '' : 'Nenhuma cerveja individual encontrada no cardápio público',
          ...(unresolved ? { issueSamples: result.problems.slice(0, 10) } : {}),
        },
      };
    }
    let restrictedLinks = 0;
    function register(href: string, page: URL, discovered: boolean) {
      const url = sameOriginProductLink(href, page);
      if (!url) return;
      if (!allowsCatalogPath(robots, url)) {
        if (discovered) restrictedLinks++;
        return;
      }
      if (discovered) discoveryLinks.add(url.href);
      links.set(url.href, url);
      return url.href;
    }

    const pinnedLinks = [
      ...reviewedLabels.flatMap(({ offers }) => offers.map(offer => offer.url)),
      ...(source.productPages ?? []),
    ];
    for (const href of pinnedLinks) register(href, listing, false);
    let sitemapLinks: string[] = [];
    if (scope?.productSitemap) {
      try {
        const index = await collectSitemapProducts(listing, robots, async url => {
          if (!allowsCatalogPath(robots, url)) throw new Error('Índice excluído pelo robots.txt');
          await pause();
          return download(url, 'xml');
        }, scope.sitemapProductPrefix);
        coverage.listingPages += index.documents;
        sitemapLinks = index.products;
      } catch (issue) {
        recordThrottle(issue);
        notes.add('O índice oficial de produtos não pôde ser lido por inteiro');
      }
    }
    for (const path of coverage.retryAfter ? [] : scope?.paths ?? [listing.href]) {
      let page = new URL(path, listing);
      const sectionLinks = new Set<string>();
      let reported: number | undefined;
      let storefrontPager: ReturnType<typeof vtexClassicPagination>;
      const pageSignatures = new Set<string>();
      for (let pageNumber = 1; pageNumber <= coverage.pageLimit; pageNumber++) {
        const trailingSlash = page.pathname === '/buscapagina' ? new URL('/buscapagina/' + page.search, page) : page;
        if (page.origin !== listing.origin || !allowsCatalogPath(robots, page) || !allowsCatalogPath(robots, trailingSlash)) {
          coverage.morePages = true;
          notes.add('Página de categoria excluída pelo robots.txt ou fora do domínio');
          break;
        }
        let $;
        try {
          await pause();
          $ = load(await download(page));
          coverage.listingPages++;
        } catch (issue) {
          recordThrottle(issue);
          notes.add(issue instanceof Error ? issue.message : 'Falha ao carregar página da categoria');
          break;
        }
        const pageLinks: string[] = [];
        const trayProducts = scope?.trayCategoryOffers ? trayCategoryProducts($) : undefined;
        for (const element of $(source.productLinks).toArray()) {
          const href = $(element).attr('href');
          const product = href && register(href, page, true);
          if (!product) continue;
          pageLinks.push(product);
          sectionLinks.add(product);
          const trayItem = trayProducts?.get(product);
          if (trayItem) {
            const title = $(element).find('.product-name').text().trim();
            if (title && trayItem.nameProduct === title && !isIndividualBeer(title)) {
              excludedProducts.add(product);
              continue;
            }
            const observation = readTrayCategoryOffer($, element, trayItem, new URL(product));
            if (observation && isBeerOffer(observation)) {
              const prior = categoryOffers.get(product);
              if (!prior || (prior.price === observation.price && prior.stock === observation.stock)) {
                categoryOffers.set(product, { ...observation, observedAt: new Date().toISOString() });
              } else {
                categoryOffers.delete(product);
                categoryConflicts.add(product);
              }
            }
          }
          // Loja Integrada renders the unavailable badge on the same product card.
          if (scope?.lojaIntegrada && $(element).closest('.listagem-item').find('.bandeira-indisponivel').length) unavailable.add(product);
          else unavailable.delete(product);
        }
        if (scope?.vtexCount) {
          // Some storefronts advertise more products in the category ItemList than in rendered cards.
          for (const [href, node] of vtexCategoryProducts($, page)) {
            const product = register(href, page, true);
            if (!product) continue;
            pageLinks.push(product);
            sectionLinks.add(product);
            if (node && typeof node.name === 'string' && matchesOfferPage(node['@id'], new URL(product)) &&
              !isIndividualBeer(node.name)) {
              excludedProducts.add(product);
              continue;
            }
            const structuredOffer = node && readVtexCategoryOffer(node, new URL(product));
            if (structuredOffer && (!source.verifyBeerCategory || isBeerOffer(structuredOffer))) {
              const prior = categoryOffers.get(product);
              if (!prior || (prior.price === structuredOffer.price && prior.stock === structuredOffer.stock)) {
                categoryOffers.set(product, { ...structuredOffer, observedAt: new Date().toISOString() });
              } else {
                // Inconsistent data across category pages requires reading the product itself.
                categoryOffers.delete(product);
                categoryConflicts.add(product);
              }
            }
          }
          const total = vtexTotal($);
          reported ??= total;
          if (reported !== total) notes.add('A contagem publicada variou durante a varredura');
        }
        if (scope?.vtexClassicPaging && pageNumber === 1) {
          reported = vtexClassicTotal($);
          storefrontPager = vtexClassicPagination($, page);
        }
        const signature = [...new Set(pageLinks)].sort().join('\n');
        let { advertised, next } = nextCatalogPage($, page, pageNumber, scope);
        if (storefrontPager && pageNumber < storefrontPager.pages) {
          next = new URL(storefrontPager.endpoint);
          next.searchParams.set('PageNumber', String(pageNumber + 1));
          advertised = true;
        }
        if (!signature || pageSignatures.has(signature)) {
          if (reported !== 0) notes.add(signature ? 'A paginação repetiu os mesmos produtos' : 'Página sem fichas reconhecíveis');
          coverage.morePages ||= advertised;
          break;
        }
        pageSignatures.add(signature);
        if (!advertised) break;
        if (!next || pageNumber === coverage.pageLimit) {
          notes.add('A loja anunciou uma próxima página sem continuação confirmada');
          coverage.morePages = true;
          break;
        }
        page = next;
      }
      if (reported !== undefined) {
        coverage.reportedTotal = reported;
        if (reported !== sectionLinks.size) notes.add('A contagem de fichas divergiu do total informado pela loja');
      } else if (scope?.vtexCount || scope?.vtexClassicPaging) notes.add('A loja não apresentou um total verificável');
    }
    // Visit active storefront listings first. The sitemap then fills in items outside the storefront.
    for (const href of sitemapLinks) register(href, listing, true);
    if (restrictedLinks) notes.add('A fonte exclui fichas descobertas do robots.txt');
    coverage.unavailable = unavailable.size;
    coverage.checked = unavailable.size;
    for (const url of links.values()) {
      if (coverage.retryAfter) break;
      if (unavailable.has(url.href)) continue;
      if (excludedProducts.has(url.href) && !categoryOffers.has(url.href)) {
        coverage.checked++;
        skipped++;
        continue;
      }
      const recent = (!categoryConflicts.has(url.href) ? categoryOffers.get(url.href) : undefined) ?? resumed.get(url.href);
      if (recent) {
        coverage.checked++;
        offers.push(recent);
        if (recent.stock === 'out_of_stock') coverage.unavailable++;
        continue;
      }
      await pause(source.id === 'grab-beer' || source.id === 'delibeery' ? 2300 : 600);
      try {
        const html = await download(url);
        coverage.checked++;
        const product = readCatalogProduct(html, url, source.format);
        if (product && (!source.verifyBeerCategory || isBeerOffer(product))) {
          if (product.brewery === source.name) delete product.brewery;
          offers.push({ ...product, sourceType: 'public_html', observedAt: new Date().toISOString() });
          if (product.stock === 'out_of_stock') coverage.unavailable++;
          if (product.stock === 'unknown') reportIssue(url, 'Estoque sem confirmação na ficha');
          continue;
        }
        skipped++;
        if (product) continue;
        const $ = load(html);
        const canonical = matchesOfferPage($('head link[rel="canonical"]').attr('href'), url);
        const structured = canonical && source.format === 'structured-product'
          ? exactStructuredProduct(readProductNodes($), url) : undefined;
        const title = ($('h1').first().text() ||
          (source.format === 'bierbrau' ? $('h2').first().text() : '') ||
          (canonical && source.format === 'vtex-classic' ? $('.productName').first().text() : '') ||
          (typeof structured?.name === 'string' ? structured.name : '')).trim();
        if (title && !isIndividualBeer(title)) continue;
        const explicitNoStock = $('.principal .acoes-produto.indisponivel, .principal [itemprop="availability"][content$="/OutOfStock"]').length ||
          (scope?.vtexCount && isVtexProductUnavailable($, url)) ||
          (structured && unitOffers(structured.offers).every(offer => matchesOfferPage(offer.url, url) &&
            stockFromSchema(String(offer.availability ?? '')) === 'out_of_stock'));
        if (explicitNoStock && canonical) {
          coverage.unavailable++;
          continue;
        }
        reportIssue(url, 'Sem oferta individual confirmada na ficha');
      } catch (issue) {
        skipped++;
        reportIssue(url, issue instanceof Error ? issue.message : 'Falha ao ler a ficha');
        if (issue instanceof CatalogHttpError && [401, 403, 429].includes(issue.status)) {
          notes.add('A loja interrompeu o acesso às fichas durante a rodada');
          recordThrottle(issue);
          break;
        }
      }
    }
  } catch (issue) {
    recordThrottle(issue);
    blocked = true;
    error = issue instanceof Error ? issue.message : 'Falha ao carregar vitrine';
  }
  coverage.candidates = links.size;
  coverage.discoveryLinks = discoveryLinks.size;
  if (issueSamples.length) coverage.issueSamples = issueSamples;
  if (!scope) notes.add('A fonte disponível ainda não demonstra a cobertura da loja inteira');
  if (coverage.unresolved) notes.add('Há fichas ou estoques que precisam de confirmação');
  if (coverage.checked < coverage.candidates) notes.add('Há fichas que ficaram sem verificação');
  if (coverage.retryAfter) notes.add('A fonte limitou a frequência de acesso (HTTP 429)');
  if (!discoveryLinks.size) notes.add('Nenhuma ficha encontrada na categoria pública');
  if (error) notes.add(error);
  coverage.status = blocked ? 'blocked' : notes.size === 0 ? 'complete' : 'partial';
  coverage.detail = [...notes].join('. ');
  return {
    name: source.name, listing: source.listing, offers, skipped, coverage, error,
    startedAt, checkedAt: new Date().toISOString(),
  };
}


// The category already verifies offers. The detail page has no h1 and its product image
// uses the card's original CDN path plus resize parameters. Never import related items.
function mamaeMetadata(html: string, url: URL): Pick<CatalogProduct, 'name' | 'imageUrl' | 'brewery' | 'abv' | 'style'> | undefined {
  const $ = load(html);
  const canonical = $('head link[rel="canonical"]');
  const title = $('.show-product-details .show-product-name[itemprop="name"]');
  const images = $('.show-product-images img.show-product-image[src]');
  const detail = $('[id="show-product-description-0"] .show-product-description');
  if (canonical.length !== 1 || canonical.attr('href') !== url.href ||
      title.length !== 1 || images.length !== 1 || detail.length !== 1) return;
  const name = repairRetailText(title.text().replace(/\s+/g, ' ').trim());
  if (!name || !isIndividualBeer(name) || !/\d\s*ml\b/i.test(name)) return;
  const photo = images.attr('src') ?? '';
  const path = /^(https:\/\/cdn\.izap\.com\.br\/mamaebebidas\.com\.br\/plus\/images\?src=[^&#]+)(?:&(?:mode=max|width=\d+|height=\d+))*&?$/.exec(photo);
  if (!path) return;
  const imageUrl = path[1] + '&';

  const lines = detail.find('p').map((_, p) => $(p).text().replace(/\s+/g, ' ').trim()).get();
  const strengths = lines.filter(line => /^ABV\b/i.test(line));
  const styles = lines.filter(line => /^ESTILO\b/i.test(line));
  if (strengths.length > 1 || styles.length > 1) return;
  const value = /^ABV\s*:\s*(\d{1,2}(?:[.,]\d+)?)\s*%$/i.exec(strengths[0] ?? '')?.[1];
  const abv = value === undefined ? undefined : Number(value.replace(',', '.'));
  const declared = /^ESTILO\s*:\s*([\p{L}][\p{L}\d /'&().+-]{1,69})$/iu.exec(styles[0] ?? '')?.[1];
  const fromTitle = readBeerMetadata(name, '');
  if (abv !== undefined && (abv > 25 || (fromTitle.abv !== undefined && fromTitle.abv !== abv))) return;
  const style = fromTitle.style ?? readBeerMetadata('', styles[0] ?? '').style ?? declared;
  if (abv === undefined && !style) return;
  return { name, imageUrl, abv, style };
}

export function createProductMetadataLookup() {
  const policies = new Map<string, Promise<string>>();
  const paused = new Set<string>();
  const lastRead = new Map<string, number>();
  return async (source: CatalogSource, href: string) => {
    const url = new URL(href);
    if (url.protocol !== 'https:' || url.origin !== new URL(source.listing).origin ||
        url.username || url.password || url.hash || paused.has(url.origin)) return;
    if (!policies.has(url.origin)) policies.set(url.origin, download(new URL('/robots.txt', url), 'robots'));
    try {
      if (!allowsCatalogPath(await policies.get(url.origin)!, url)) return;
      const slot = Math.max(lastRead.get(url.origin) ?? 0, Date.now());
      lastRead.set(url.origin, slot + 650);
      const delay = slot - Date.now();
      if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
      if (paused.has(url.origin)) return;
      if (source.id === 'mamae-bebidas') {
        if (url.search || !/^\/produtos\/(?:[^/]+\/)+[^/]+-\d+$/.test(url.pathname)) return;
        return mamaeMetadata(await download(url), url);
      }
      const product = readCatalogProduct(await download(url), url, source.format);
      if (product && isBeerOffer(product)) return {
        ...product, name: repairRetailText(product.name),
        brewery: product.brewery ? repairRetailText(product.brewery) : undefined,
      };
    } catch (issue) {
      // Drop this origin for the remainder of the run after an access or rate-limit response.
      if (issue instanceof CatalogHttpError && [401, 403, 429].includes(issue.status)) paused.add(url.origin);
    }
  };
}
