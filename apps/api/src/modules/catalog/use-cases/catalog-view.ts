import { createHash } from 'node:crypto';
import { AppError } from '../../../middlewares/error.middleware';
import { ratingRefreshWindow, readRetailCatalog, retailCatalogRevision, searchText, type RetailLabel, type RetailOffer } from '../../../services/catalog/retail-snapshot';
import { readPublicRetailCatalog, readRetailCatalogInputs } from '../../../services/catalog/public-retail-catalog';
import { cachedRetailSearch } from '../../../services/cache/catalog-cache';
import { stockLifetime } from '../../../services/catalog/retail-history';
import { nextCatalogMidnight } from '../../../services/catalog/catalog-clock';
import type { RetailFilters } from './catalog-filters';

export const freeOfferCount = 2;

// Rank once per label, before any filter can change the free selection.
export function freeOffers(label: RetailLabel) {
  return new Set(label.presentations.flatMap(item => item.offers)
    .sort((a, b) => b.price - a.price || a.id.localeCompare(b.id)).slice(0, freeOfferCount));
}
export const previewCount = 12;

const discount = (offer: RetailOffer) => offer.regularPrice && offer.regularPrice > offer.price
  ? Math.round((1 - offer.price / offer.regularPrice) * 100) : null;

function summary(label: RetailLabel, visible: RetailLabel['presentations']) {
  const offers = label.presentations.flatMap(presentation => presentation.offers);
  const matchingOffers = visible.flatMap(presentation => presentation.offers);
  const inStock = matchingOffers.filter(offer => offer.stock === 'in_stock');
  const forPrice = inStock.length ? inStock : matchingOffers;
  const cheapest = forPrice.reduce((best, item) => item.price < best.price ? item : best);
  const shops = [...new Map(offers.map(({ shopId, shop, shopLogoUrl }) => [shopId, { id: shopId, name: shop, logoUrl: shopLogoUrl }])).values()];
  const perLitre = visible.flatMap(({ volumeMl, offers }) => volumeMl
    ? offers.filter(offer => forPrice.includes(offer)).map(offer => offer.price * 1000 / volumeMl) : []);
  return {
    id: label.id, aliasIds: label.aliasIds, name: label.name, brewery: label.brewery, edition: label.edition, imageUrl: label.imageUrl, rating: label.rating,
    style: label.style, abv: label.abv, indexedAt: label.indexedAt,
    price: cheapest.price, lastCheckedAt: cheapest.observedAt ?? null,
    pricePerLitre: perLitre.length ? Math.min(...perLitre) : null,
    saleStartsAt: matchingOffers.flatMap(offer => offer.saleStartsAt ?? []).sort()[0] ?? null,
    lastPriceDropAt: matchingOffers.flatMap(offer => offer.lastPriceDropAt ?? []).sort().at(-1) ?? null,
    discountPercent: Math.max(0, ...forPrice.map(offer => discount(offer) ?? 0)),
    inStock: inStock.length > 0,
    shopCount: shops.length,
    shops,
    volumeMl: visible.length === 1 ? visible[0].volumeMl : null,
  };
}

type Summary = ReturnType<typeof summary>;
const optionalNumber = (a: number | null | undefined, b: number | null | undefined, direction = 1) =>
  a == null ? Number(b != null) : b == null ? -1 : (a - b) * direction;
const optionalText = (a: string | null | undefined, b: string | null | undefined, direction = 1) =>
  a == null ? Number(b != null) : b == null ? -1 : a.localeCompare(b, 'pt-BR') * direction;
const sorters: Record<RetailFilters['sort'], (a: Summary, b: Summary) => number> = {
  featured: (a, b) => b.shopCount - a.shopCount,
  latest: (a, b) => optionalText(a.indexedAt, b.indexedAt, -1),
  'sale-start': (a, b) => optionalText(a.saleStartsAt, b.saleStartsAt, -1),
  price: (a, b) => a.price - b.price,
  'price-desc': (a, b) => b.price - a.price,
  name: (a, b) => optionalText(a.name, b.name),
  brewery: (a, b) => optionalText(a.brewery, b.brewery),
  shop: (a, b) => optionalText(a.shops[0]?.name, b.shops[0]?.name),
  style: (a, b) => optionalText(a.style, b.style),
  untappd: (a, b) => optionalNumber(a.rating?.score, b.rating?.score, -1),
  discount: (a, b) => b.discountPercent - a.discountPercent,
  abv: (a, b) => optionalNumber(a.abv, b.abv),
  'abv-desc': (a, b) => optionalNumber(a.abv, b.abv, -1),
  'rating-value': (a, b) => optionalNumber(a.rating?.score ? a.rating.score / a.price : null, b.rating?.score ? b.rating.score / b.price : null, -1),
  popularity: (a, b) => optionalNumber(a.rating?.count, b.rating?.count, -1),
  'price-liter': (a, b) => optionalNumber(a.pricePerLitre, b.pricePerLitre),
  'price-drop': (a, b) => optionalText(a.lastPriceDropAt, b.lastPriceDropAt, -1),
};

const distinctText = (values: (string | null)[]) =>
  [...new Set(values.filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

// Group only the visible search results, after filtering and before pagination.
// Each version keeps its own price, detail ID, rating, photo and wishlist action.
export function catalogCards<T extends Pick<RetailLabel, 'id' | 'name' | 'brewery'>>(labels: T[]) {
  const groups = new Map<string, T[]>();
  for (const label of labels) {
    const key = label.brewery?.trim() && label.name.trim()
      ? JSON.stringify([searchText(label.brewery), searchText(label.name)]) : label.id;
    const group = groups.get(key);
    if (group) group.push(label);
    else groups.set(key, [label]);
  }
  return Array.from(groups.values(), ([first, ...others]) => others.length ? { ...first, otherEditions: others } : first);
}

export async function listRetailLabels(filters: RetailFilters, page?: number, premium = false, cards = false) {
  if (!process.env.ROTA_CATALOG_REDIS_URL) return { results: await buildRetailList(filters, premium, page, cards), cache: 'BYPASS' as const };
  const [inputs, revision] = await Promise.all([readRetailCatalogInputs(), retailCatalogRevision()]);
  // The key changes when an import or moderation decision publishes, even during the midnight scan.
  const scope = inputs.blocks.map(({ kind, targetId }) => kind + ':' + targetId).sort();
  const query = searchText(filters.query).replace(/\s+/g, ' ');
  let deadline = Infinity;
  return cachedRetailSearch(["offers-v11-dated-ratings", premium, revision, scope, inputs.corrections, { ...filters, query }, page, cards],
    () => buildRetailList(filters, premium, page, cards, inputs, value => { deadline = value; }), () => deadline);
}

async function buildRetailList(filters: RetailFilters, premium: boolean, page?: number, cards = false, inputs?: Awaited<ReturnType<typeof readRetailCatalogInputs>>, expires?: (time: number) => void) {
  const { query, shopId, sort, brewery, style, stock, minPrice, maxPrice, minAbv, maxAbv, volumeMl, ratingMin, addedDays, deals } = filters;
  const { labels, shops, collectedAt } = await (inputs ? readRetailCatalog(inputs.blocks, true, Date.now(), false, inputs.corrections) : readPublicRetailCatalog());
  // The result count and facets also depend on offers beyond the current page.
  if (expires) {
    let earliest = Infinity;
    for (const label of labels) for (const item of label.presentations) for (const offer of item.offers) {
      earliest = Math.min(earliest, Date.parse(offer.stockObservedAt ?? offer.observedAt ?? collectedAt ?? '') + stockLifetime);
    }
    for (const { rating } of labels) if (rating?.score && !rating.stale) {
      earliest = Math.min(earliest, (rating.verifiedAt ?? Date.parse(rating.checkedOn)) + ratingRefreshWindow);
    }
    expires(earliest);
  }
  const queryTerms = searchText(query).split(/\s+/).filter(Boolean);
  const recentFrom = addedDays ? new Date(nextCatalogMidnight(Date.now()) - (Number(addedDays) + 1) * 86_400_000).toISOString() : '';
  const filtered = labels.flatMap(label => {
    if ((brewery && label.brewery !== brewery) || (style && label.style !== style) ||
      (minAbv !== undefined && (label.abv === null || label.abv < minAbv)) ||
      (maxAbv !== undefined && (label.abv === null || label.abv > maxAbv)) ||
      (ratingMin !== undefined && (label.rating?.score == null || label.rating.score < ratingMin))) return [];
    const allowed = premium ? null : freeOffers(label);
    const presentations = label.presentations.filter(item => volumeMl === undefined || item.volumeMl === volumeMl).map(item => ({
      ...item,
      offers: item.offers.filter(offer =>
        (!allowed || allowed.has(offer)) && (!shopId || offer.shopId === shopId) && (stock === 'all' || offer.stock === stock) &&
        (minPrice === undefined || offer.price >= minPrice) && (maxPrice === undefined || offer.price <= maxPrice) &&
        (!recentFrom || offer.indexedAt >= recentFrom) && (!deals || discount(offer) !== null)),
    })).filter(item => item.offers.length);
    if (!presentations.length) return [];
    const offerText = presentations.flatMap(item => item.offers.map(offer => offer.name + ' ' + offer.shop)).join(' ');
    const text = searchText([label.name, label.brewery, label.style, label.edition, offerText].join(' '));
    return queryTerms.every(term => text.includes(term)) ? [{...summary(label, presentations), limited: !!allowed && label.presentations.reduce((n, p) => n + p.offers.length, 0) > freeOfferCount}] : [];
  });
  filtered.sort((a, b) => sorters[sort](a, b) || a.id.localeCompare(b.id));
  const facets = {
    breweries: distinctText(labels.map(label => label.brewery)),
    styles: distinctText(labels.map(label => label.style)),
    volumes: [...new Set(labels.flatMap(label => label.presentations.flatMap(item => item.volumeMl ?? [])))].sort((a, b) => a - b),
  };
  const items = cards ? catalogCards(filtered) : filtered;
  const selectedPage = page === undefined ? undefined : Math.min(page, Math.max(1, Math.ceil(items.length / previewCount)));
  const start = selectedPage === undefined ? 0 : (selectedPage - 1) * previewCount;
  return { collectedAt, shops, facets, total: filtered.length, page: selectedPage, pageSize: previewCount,
    ...(cards && { cardCount: items.length }),
    labels: selectedPage === undefined ? items : items.slice(start, start + previewCount) };
}

export async function retailArrivals(shopIds: string[], since: string, following?: Map<string, string>) {
  const { labels, shops, collectedAt, history } = await readPublicRetailCatalog();
  const followed = shops.filter(shop => shopIds.includes(shop.id));
  const watched = new Set(followed.map(shop => shop.id));
  const entryKey = (url: string, time: string) => url + '\n' + time;
  type Arrival = { labelId: string | null; name: string; shopId: string; shop: string; imageUrl?: string; indexedAt: string };
  const entries = new Map<string, Arrival>();
  for (const label of labels) for (const offer of label.presentations.flatMap(item => item.offers)) {
    if (!watched.has(offer.shopId) || offer.indexedAt <= since) continue;
    entries.set(entryKey(offer.url, offer.indexedAt), {
      labelId: label.id, name: label.name, shopId: offer.shopId, shop: offer.shop,
      imageUrl: label.imageUrl, indexedAt: offer.indexedAt,
    });
  }
  // Keep the notification after removal from the current shelf so followers can catch up later.
  for (const [historyKey, observation] of Object.entries(history)) {
    if (!observation.title || observation.indexedAt <= since) continue;
    const url = historyKey.split('\n', 1)[0];
    const key = entryKey(url, observation.indexedAt);
    if (entries.has(key)) continue;
    const shop = followed.find(item => url.startsWith(item.websiteUrl));
    if (shop) entries.set(key, {
      labelId: null, name: observation.title, shopId: shop.id, shop: shop.name, indexedAt: observation.indexedAt,
    });
  }
  return {
    collectedAt,
    entries: [...entries].filter(([, entry]) => !following || entry.indexedAt > (following.get(entry.shopId) ?? since))
      .sort((a, b) => b[1].indexedAt.localeCompare(a[1].indexedAt)).slice(0, 100)
      .map(([key, entry]) => ({ ...entry, id: createHash('sha256').update(key).digest('hex').slice(0, 24) })),
  };
}
export async function findRetailLabel(id: string) {
  const { labels, collectedAt } = await readPublicRetailCatalog();
  const label = labels.find(item => item.id === id) ?? labels.find(item => item.aliasIds?.includes(id));
  if (!label) throw new AppError(404, 'Este rótulo está indisponível.');
  return { collectedAt, label };
}

export function labelDetails(label: RetailLabel, premium: boolean) {
  const allowed = premium ? null : freeOffers(label);
  return {
    ...label,
    presentations: label.presentations.map(presentation => {
      const visible = presentation.offers.filter(offer => !allowed || allowed.has(offer));
      return {
        ...presentation,
        hiddenOffers: presentation.offers.length - visible.length,
        offers: visible.map(({ id, shop, shopId, shopLogoUrl, price, stock, indexedAt, regularPrice, saleStartsAt, lastPriceDropAt, observedAt, sourceType }) =>
          ({ id, shop, shopId, shopLogoUrl, price, stock, indexedAt, regularPrice, saleStartsAt, lastPriceDropAt, lastCheckedAt: observedAt ?? null, sponsored: sourceType === 'affiliate_feed' })),
      };
    }),
  };
}

export function findRetailDestination(label: RetailLabel, offerId: string, premium: boolean) {
  const allowed = premium ? null : freeOffers(label);
  const offer = label.presentations.flatMap(item => item.offers)
    .find(item => item.id === offerId && (!allowed || allowed.has(item)));
  if (!offer) throw new AppError(404, 'Esta oferta está indisponível para o seu plano.');
  return offer.url;
}
