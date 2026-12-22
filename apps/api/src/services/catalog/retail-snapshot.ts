import { reviewedProductPhoto } from './reviewed-product-photos';
import { consolidateLabels, reviewedPunkStrength } from './consolidate-labels';
import { retailProductPhoto } from './retail-product-photo';
import { catalogDigest } from './catalog-release';
import { recoverSnapshot } from './snapshot-safety';
import { isIndividualBeer, readBeerMetadata, repairRetailText } from '../catalog-adapters/beer-metadata';
import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { publicCatalogSources } from '../catalog-adapters/retailer-sources';
import { reviewedLabels } from '../catalog-adapters/reviewed-labels';
import { currentStock, storeOfferCoverage, type IndexedOffer, type RetailSnapshot } from './retail-history';
import { identifyRetailBeer } from './beer-identity';
import { correctStock, correctionValue, retailOfferFingerprint, untappdRatingSource, type RetailCorrection } from './retail-corrections';

type Review = {
  offerName: string; offerImageUrl?: string; beerId: number; beerName: string; brewery: string;
  source: string; score: number | null; count: number | null; checkedOn: string;
  abv?: number; style?: string; verifiedAt?: number;
  statusUntappd?: 'confirmada' | 'revisao'; needsReview?: boolean; sourceAbv?: number; sourceStyle?: string;
};
type RatingUpdate = { verifiedAt?: number; score?: number; count?: number; checkedOn?: string };
export type RetailMetadataObservation = {
  source: string; fingerprint: string; checkedAt: string; brewery?: string; style?: string; abv?: number; references?: string[];
};

type DiscoveryData = { metadata?: Record<string, RetailMetadataObservation>; matches?: Record<string, Review>; updates?: Record<string, RatingUpdate> };
export type RetailOffer = IndexedOffer & { id: string; shopId: string; shop: string; shopLogoUrl: string; indexedAt: string; sourceFingerprint: string; discoveryExcluded?: boolean };
export type RetailLabel = {
  id: string;
  name: string;
  brewery: string | null;
  untappdQuery?: string | null;
  aliasIds?: string[];
  edition: string | null;
  style: string | null;
  abv: number | null;
  indexedAt: string;
  imageUrl?: string;
  rating?: Pick<Review, 'beerId' | 'source' | 'score' | 'count' | 'checkedOn' | 'verifiedAt' | 'statusUntappd' | 'needsReview'> & { stale?: boolean };
  presentations: { id: string; aliasIds?: string[]; volumeMl: number | null; container: string | null; offers: RetailOffer[] }[];
};

const dataDirectory = resolve(__dirname, '../../../../web/src/data');
const reviewedOffers = new Map(reviewedLabels.flatMap(label => label.offers.map(offer => [offer.url, { label, offer }] as const)));
const roles: Record<IndexedOffer['stock'], number> = { in_stock: 0, unknown: 1, out_of_stock: 2 };
const stableId = (value: string) => createHash('sha256').update(value).digest('hex').slice(0, 24);
export const retailOfferLabelId = (url: string) => stableId('offer:' + url);
export const retailOfferId = (url: string) => stableId(url);
export const searchText = (value: string) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();

function isStoreOffer(value: IndexedOffer, listing: string) {
  try {
    const url = new URL(value.url);
    return url.origin === new URL(listing).origin && !url.username && !url.password &&
      typeof value.name === 'string' && value.name.trim() !== '' &&
      Number.isFinite(value.price) && value.price > 0 && Object.hasOwn(roles, value.stock);
  } catch {
    return false;
  }
}

// Years, numbered batches and alcohol-free variants cannot inherit a generic page's score.
function editionKey(title: string) {
  const tokens = searchText(title).match(/\b(?:19|20)\d{2}\b|#\s*\d+|\b(?:batch|lote|safra|edicao|vintage|release)\s+\d+\b/g) ?? [];
  return tokens.map(x => x.replace(/^(?:safra|vintage|edicao)\s+(?=\d{4}$)/, '').replace(/\s/g, '')).sort().join('|');
}

function exactReview(offer: IndexedOffer, review?: Review) {
  if (!review) return;
  if (typeof review.beerName !== 'string' || editionKey(offer.name) !== editionKey(review.beerName)) return;
  if (/\b(?:sem alcool|zero alcool|alcohol free|non alcoholic)\b/.test(searchText(offer.name)) &&
      !/\b(?:sem alcool|zero alcool|alcohol free|non alcoholic|0[.,]0)\b/.test(searchText(review.beerName))) return;
  const importedStatus = review.statusUntappd === 'confirmada' || review.statusUntappd === 'revisao';
  const imageMatches = typeof review.offerImageUrl === 'string'
    ? review.offerImageUrl === offer.imageUrl
    : importedStatus && (review.offerImageUrl === null || review.offerImageUrl === undefined) &&
      (offer.imageUrl === null || offer.imageUrl === undefined);
  const scoreMissing = review.score === null || review.score === undefined;
  const countMissing = review.count === null || review.count === undefined;
  const validScore = scoreMissing ? !importedStatus :
    typeof review.score === 'number' && Number.isFinite(review.score) && review.score > 0 && review.score <= 5;
  const validCount = countMissing ? !importedStatus :
    typeof review.count === 'number' && Number.isSafeInteger(review.count) && review.count > 0;
  if (offer.abv != null && review.abv != null && offer.abv !== review.abv) return;
  if (review.offerName !== offer.name || !imageMatches ||
      typeof review.beerName !== 'string' || typeof review.brewery !== 'string' ||
      !Number.isSafeInteger(review.beerId) || review.beerId <= 0 ||
      !validScore || !validCount || !Number.isFinite(Date.parse(review.checkedOn))) return;
  try {
    const url = new URL(review.source);
    const canonicalId = /^\/b\/[^/]+\/(\d+)\/?$/.exec(url.pathname)?.[1];
    const sourceId = canonicalId ?? /^\/beer\/(\d+)\/?$/.exec(url.pathname)?.[1];
    if (url.protocol === 'https:' && url.hostname === 'untappd.com' && !url.username && !url.password && !url.port &&
        !url.search && !url.hash && Number(sourceId) === review.beerId) return review;
  } catch {
    return;
  }
}

function packaging(title: string) {
  const volume = /\b(\d+(?:[,.]\d+)?)\s*(ml|l)\b/i.exec(title);
  const volumeMl = volume ? Number(volume[1].replace(',', '.')) * (volume[2].toLowerCase() === 'l' ? 1000 : 1) : null;
  const type = /\b(lata|garrafa|long neck|growler)\b/i.exec(title)?.[1]?.toLowerCase();
  const container = type === 'lata' ? 'Lata' : type === 'growler' ? 'Growler' : type ? 'Garrafa' : null;
  return { volumeMl, container };
}

export function groupRetailOffers(snapshot: RetailSnapshot, reviews: Record<string, Review>, discovered: Record<string, Review> = {}, metadata: Record<string, RetailMetadataObservation> = {}) {
  const labels = new Map<string, RetailLabel>();
  const isolated = new Set<string>();
  const ratingIds = new Map<string, Set<number>>();
  if (snapshot.schemaVersion !== 2 || !Array.isArray(snapshot.stores) || !Number.isFinite(Date.parse(snapshot.collectedAt))) return [];
  for (const source of publicCatalogSources) {
    const store = snapshot.stores.find(item => item.listing === source.listing);
    if (!Array.isArray(store?.offers)) continue;
    for (const raw of store.offers) {
      // Archived snapshots can still contain cases even when the new collector omits them.
      if (source.id === 'mamae-bebidas' && /-(?:cx|caixa|c-0?\d{1,2})(?:-|$)/i.test(raw.url)) continue;
      if (!isStoreOffer(raw, source.listing) || !isIndividualBeer(raw.name)) continue;
      const { url, name, imageUrl } = raw;
      const reviewedPhoto = reviewedProductPhoto(url, name);
      const productImageUrl = retailProductPhoto(raw.productPhotoUrl) ?? reviewedPhoto ?? retailProductPhoto(imageUrl);
      const entry = reviewedOffers.get(url);
      const known = entry && !entry.offer.comparisonExcluded && name === entry.offer.name && imageUrl === entry.offer.imageUrl ? entry.label : undefined;
      // Check the independently observed strength before an imported match can supply its own ABV.
      const derived = readBeerMetadata(name, '');
      const observation = metadata[url];
      const details = observation?.source === url && observation.fingerprint === retailOfferFingerprint(raw) &&
        Number.isFinite(Date.parse(observation.checkedAt)) ? observation : undefined;
      const strength = typeof details?.abv === 'number' && details.abv >= 0 && details.abv <= 25 ? details.abv : undefined;
      const evidence = { ...raw, abv: raw.abv ?? derived.abv ?? strength ?? known?.abv ?? reviewedPunkStrength(raw) };
      const manual = exactReview(evidence, reviews[url]);
      const found = exactReview(evidence, discovered[url]);
      // Re-reading an unrelated ID does not validate its attachment to a particular shop.
      // A freshly verified edition may replace a provisional import, never a confirmed override.
      const candidate = entry?.offer.comparisonExcluded ? undefined :
        (manual?.needsReview || manual?.statusUntappd === 'revisao' ? found ?? manual : manual ?? found);
      // Multiple strengths share this name. A match cannot supply the evidence to select its own edition.
      const ambiguous = candidate && searchText(candidate.brewery) === 'brewdog' && searchText(candidate.beerName) === 'punk ipa' &&
        (evidence.abv == null || candidate.abv == null);
      const review = candidate && ambiguous ? { ...candidate, needsReview: true, statusUntappd: 'revisao' as const } : candidate;
      const identityReview = review && review.statusUntappd !== 'revisao' && !review.needsReview ? review : undefined;
      const id = stableId(known?.id ?? (identityReview ? 'untappd:' + identityReview.beerId : 'offer:' + url));
      // If the shop changed a reviewed photo or title, require a fresh binding before consolidation.
      if ((entry && !known) || (!review && (reviews[url] || discovered[url]))) isolated.add(id);
      const edition = (identityReview?.beerName ?? name).match(/\b(?:19|20)\d{2}\b/)?.[0] ?? null;
      const indexedAt = raw.indexedAt ?? snapshot.collectedAt;
      const textStyle = typeof details?.style === 'string' && details.style.length <= 70 ? details.style : undefined;
      const textBrewery = typeof details?.brewery === 'string' && details.brewery.length <= 100 ? details.brewery : undefined;
      const titleStyle = derived.style;
      const generic = ['IPA', 'Lager', 'Stout', 'Imperial Stout', 'Sour', 'West Coast IPA'];
      const specific = titleStyle && raw.style && generic.includes(raw.style) && titleStyle.endsWith(' ' + raw.style);
      const style = known?.style ?? identityReview?.style ?? (specific ? titleStyle : raw.style ?? titleStyle) ?? textStyle ?? null;
      const label: RetailLabel = labels.get(id) ?? {
        id,
        ...identifyRetailBeer(repairRetailText(identityReview?.beerName ?? known?.name ?? name),
          repairRetailText(identityReview?.brewery ?? known?.brewery ?? (raw.brewery === source.name ? undefined : raw.brewery) ?? textBrewery ?? '') || undefined, style),
        edition, imageUrl: productImageUrl, style,
        abv: known?.abv ?? identityReview?.abv ?? raw.abv ?? derived.abv ?? strength ?? null,
        indexedAt, presentations: [],
      };
      label.imageUrl ??= productImageUrl;
      if (!labels.has(id)) labels.set(id, label);
      const previousId = retailOfferLabelId(url);
      if (previousId !== id) {
        label.aliasIds ??= [];
        if (!label.aliasIds.includes(previousId)) label.aliasIds.push(previousId);
      }
      if (indexedAt < label.indexedAt) label.indexedAt = indexedAt;
      if (review) {
        const ids = ratingIds.get(id) ?? new Set<number>();
        ids.add(review.beerId);
        ratingIds.set(id, ids);
        if (!label.rating || review.checkedOn > label.rating.checkedOn) {
          const { beerId, source: ratingSource, score, count, checkedOn, verifiedAt, statusUntappd, needsReview } = review;
          label.rating = { beerId, source: ratingSource, score, count, checkedOn, verifiedAt,
            ...(statusUntappd && { statusUntappd }), ...(needsReview && { needsReview: true }) };
        }
      }

      const { volumeMl, container } = known ?? packaging(name);
      // Unknown packaging stays isolated, even if two offers link to the same Untappd beer.
      const presentationId = stableId(volumeMl && container ? id + ':' + volumeMl + ':' + container : url);
      const presentation = label.presentations.find(item => item.id === presentationId) ?? { id: presentationId, volumeMl, container, offers: [] };
      if (!presentation.offers.length) label.presentations.push(presentation);
      // A confirmed Untappd ID replaces the URL-based label ID. Saved packs still use the old pair.
      if (identityReview && !known && previousId !== id && volumeMl && container) {
        const previousPack = stableId(previousId + ':' + volumeMl + ':' + container);
        const aliases = (presentation.aliasIds ??= []);
        if (!aliases.includes(previousPack)) aliases.push(previousPack);
      }
      if (!presentation.offers.some(item => item.url === url)) {
        presentation.offers.push({ ...raw, sourceType: raw.sourceType ?? (source.id === 'clube-do-malte' ? 'public_html' : undefined), id: retailOfferId(url), shopId: source.id, shop: source.name, shopLogoUrl: source.logoUrl, indexedAt, sourceFingerprint: retailOfferFingerprint(raw),
          ...(entry?.offer.comparisonExcluded && { discoveryExcluded: true }) });
      }
    }
  }
  for (const label of labels.values()) {
    if ((ratingIds.get(label.id)?.size ?? 0) > 1) delete label.rating;
    for (const presentation of label.presentations) {
      presentation.offers.sort((a, b) => roles[a.stock] - roles[b.stock] || a.price - b.price);
    }
  }
  // Check membership by object identity, so losing one listing and duplicating another also fails.
  const input = [...labels.values()];
  const expected = new Set(input.flatMap(x => x.presentations.flatMap(p => p.offers)));
  const result = consolidateLabels(input, isolated);
  for (const label of result) {
    for (const pack of label.presentations) {
      for (const offer of pack.offers) {
        if (!expected.delete(offer)) throw new Error('Oferta duplicada na consolidação.');
      }
    }
  }
  if (expected.size) throw new Error('Oferta ausente após consolidação.');
  return result;
}

function catalogFiles() {
  const path = process.env.ROTA_CATALOG_SNAPSHOT_PATH || resolve(dataDirectory, 'catalog-retail-offers.snapshot.json');
  // The checked-in notes belong to the local demonstration. Deployments can supply reviewed, publishable data explicitly.
  const ratingsPath = process.env.ROTA_CATALOG_RATINGS_PATH ||
    (process.env.NODE_ENV === 'production' ? undefined : resolve(dataDirectory, 'catalog-untappd-ratings.json'));
  const discoveredPath = process.env.ROTA_CATALOG_DISCOVERED_RATINGS_PATH ||
    (process.env.NODE_ENV === 'production' ? undefined : resolve(dataDirectory, 'catalog-untappd-discovered.local.json'));
  const metadataPath = process.env.ROTA_CATALOG_REVIEWED_METADATA_PATH ||
    (process.env.NODE_ENV === 'production' ? undefined : resolve(dataDirectory, 'catalog-retail-metadata.local.json'));
  return { path, ratingsPath, discoveredPath, metadataPath };
}

// A new adapter can admit a store already present in the file. Separate cache entries
// across processes running different source registries, even for the same snapshot.
const sourceRevision = createHash('sha256').update(JSON.stringify(publicCatalogSources)).digest('hex');

export async function retailCatalogRevision() {
  const files = await Promise.all(Object.values(catalogFiles()).map(async file => {
    if (!file) return null;
    const info = await stat(file).catch(() => undefined);
    return info ? [info.ino, info.size, info.mtimeMs] : null;
  }));
  return { sources: sourceRevision, files, release: catalogDigest() };
}

export const ratingRefreshWindow = 72 * 3600000;

function observationTime(rating: { checkedOn: string; verifiedAt?: number }, now: number) {
  const date = Date.parse(rating.checkedOn);
  const time = rating.verifiedAt ?? date;
  return date <= now && Number.isFinite(time) && time > 0 && time <= now ? time : NaN;
}

export function currentRetailRating(rating: NonNullable<RetailLabel['rating']>, now: number) {
  return now - observationTime(rating, now) < ratingRefreshWindow;
}

type RetailData = [RetailSnapshot | undefined, Record<string, Review>, DiscoveryData, Record<string, RetailMetadataObservation>];

export async function readRetailCatalog(blocks: readonly { kind: string; targetId: string }[] = [], activeOnly = false, now = Date.now(), includeStaleRatings = false, corrections: readonly RetailCorrection[] = [], options: { data?: RetailData; inventory?: boolean } = {}) {
  const { path, ratingsPath, discoveredPath, metadataPath } = catalogFiles();
  const digest = catalogDigest();
  const emptyDiscovery: DiscoveryData = {};
  const [snapshot, reviews, discovered, reviewedMetadata]: RetailData = options.data ?? (digest
    ? await (await import('./catalog-release')).readCatalogRelease(digest)
    : await Promise.all([
    recoverSnapshot(path),
    ratingsPath ? readFile(ratingsPath, 'utf8').then(value => JSON.parse(value) as Record<string, Review>).catch(() => ({})) : {},
    discoveredPath ? readFile(discoveredPath, 'utf8')
      .then(value => (JSON.parse(value) as DiscoveryData | null) ?? emptyDiscovery)
      .catch(() => emptyDiscovery) : emptyDiscovery,
    metadataPath ? readFile(metadataPath, 'utf8').then(value => JSON.parse(value) as Record<string, RetailMetadataObservation>)
      .catch(() => ({})) : {},
  ]));
  // Only operational readers may inspect candidates held outside the published storefront.
  const pending = new Set(options.inventory ? snapshot?.stores.flatMap(store =>
    (store.pendingOffers ?? []).map(offer => retailOfferFingerprint(offer))) : []);
  const hiddenShops = new Set(blocks.filter(block => block.kind === 'shop').map(block => block.targetId));
  const hiddenListings = new Set(publicCatalogSources.filter(source => hiddenShops.has(source.id)).map(source => source.listing));
  const hiddenOffers = new Set(blocks.filter(block => block.kind === 'offer').map(block => block.targetId));
  const hiddenRatings = new Set(blocks.filter(block => block.kind === 'rating').map(block => block.targetId));
  const byOfferAndKind = new Map(corrections.map(row => [row.offerId + ':' + row.kind, row]));
  const stores = snapshot?.schemaVersion === 2 && Array.isArray(snapshot.stores) ? snapshot.stores.map(store => ({
    ...store,
    offers: (Array.isArray(store.offers) ? store.offers : []).concat(options.inventory ? store.pendingOffers ?? [] : [])
      .filter(offer => typeof offer?.url === 'string').map(offer =>
      correctStock(offer, byOfferAndKind.get(retailOfferId(offer.url) + ':stock'), now, store.checkedAt ?? snapshot.collectedAt)),
  })) : [];
  const visibleSnapshot = snapshot && {
    ...snapshot,
    stores: stores.filter(store => !hiddenListings.has(store.listing)).map(store => ({
      ...store,
      offers: store.offers.filter(offer => !hiddenOffers.has(retailOfferId(offer.url)) &&
        (!activeOnly || currentStock(offer, now, store.checkedAt ?? snapshot.collectedAt))),
    })),
  };
  // A brewery-only correction must not erase the ABV or style collected for this exact offer.
  const metadata = { ...discovered.metadata };
  for (const [url, entry] of Object.entries(reviewedMetadata)) {
    const previous = metadata[url];
    metadata[url] = previous && previous.fingerprint === entry.fingerprint ? { ...previous, ...entry } : entry;
  }
  const labels = visibleSnapshot ? groupRetailOffers(visibleSnapshot, reviews, discovered.matches, metadata) : [];
  const shopsWithOffers = new Set<string>();
  for (const label of labels) {
    const offers = label.presentations.flatMap(presentation => presentation.offers);
    for (const offer of offers) shopsWithOffers.add(offer.shopId);
    const latestCorrection = (kind: 'name' | 'rating') => offers
      .map(offer => {
        const correction = byOfferAndKind.get(offer.id + ':' + kind);
        return correction?.fingerprint === offer.sourceFingerprint ? correction : undefined;
      })
      .filter((row): row is RetailCorrection => Boolean(row))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.offerId.localeCompare(b.offerId))[0];
    const title = correctionValue.safeParse(latestCorrection('name')?.value);
    if (title.success && title.data.kind === 'name') label.name = title.data.name;
    const review = latestCorrection('rating');
    const manual = correctionValue.safeParse(review?.value);
    if (review && manual.success && manual.data.kind === 'rating') {
      const link = untappdRatingSource(manual.data.source);
      const verifiedAt = review.updatedAt.getTime();
      if (link && (!label.rating || link.beerId === label.rating.beerId &&
          verifiedAt >= (label.rating.verifiedAt ?? Date.parse(label.rating.checkedOn)))) {
        label.rating = { ...link, score: manual.data.score, count: manual.data.count,
          checkedOn: review.updatedAt.toISOString().slice(0, 10), verifiedAt };
      }
    }
    // A manually reviewed link never regroups labels. Hiding a rating leaves saved label IDs intact.
    if (!label.rating) continue;
    const key = String(label.rating.beerId);
    if (hiddenRatings.has(key) || (!options.inventory &&
      (label.rating.needsReview || label.rating.statusUntappd === 'revisao'))) {
      delete label.rating;
      continue;
    }
    const update = discovered.updates?.[key];
    if (update?.checkedOn && observationTime({ ...update, checkedOn: update.checkedOn }, now) >=
        (label.rating.verifiedAt ?? Date.parse(label.rating.checkedOn)) &&
        typeof update.score === 'number' && update.score > 0 && update.score <= 5 &&
        typeof update.count === 'number' && Number.isSafeInteger(update.count) && update.count >= Math.max(1, label.rating.count ?? 0)) {
      // Re-reading the official ID can change the score, while the match still belongs to the reviewed offer.
      label.rating = { ...label.rating, score: update.score, count: update.count, checkedOn: update.checkedOn, verifiedAt: update.verifiedAt };
    }
    if (!includeStaleRatings && !currentRetailRating(label.rating, now)) {
      // Refresh failures do not revoke a confirmed binding or advance its observation date.
      if (!Number.isFinite(observationTime(label.rating, now))) {
        label.rating = { ...label.rating, score: null, count: null };
      } else if (label.rating.score && label.rating.count && !label.rating.needsReview && label.rating.statusUntappd !== 'revisao') {
        label.rating.stale = true;
      }
    }
  }
  const history = Object.fromEntries(Object.entries(snapshot?.history ?? {}).filter(([key]) =>
    !hiddenOffers.has(retailOfferId(key.split('\n', 1)[0]))));
  return {
    collectedAt: snapshot?.collectedAt ?? null,
    pending,
    labels,
    history,
    shops: publicCatalogSources.filter(source => shopsWithOffers.has(source.id))
      .map(({ id, name, logoUrl, listing, websiteUrl }) => ({ id, name, logoUrl, websiteUrl: websiteUrl ?? new URL('/', listing).href })),
    storeReports: publicCatalogSources.filter(source => !source.candidate).map(source => {
      const store = stores.find(item => item.listing === source.listing);
      const offers = store?.offers.filter(offer => isStoreOffer(offer, source.listing) && isIndividualBeer(offer.name)) ?? [];
      const measurement = storeOfferCoverage(offers, snapshot?.history, now, store?.checkedAt ?? snapshot?.collectedAt);
      return {
        id: source.id, name: source.name, listing: source.listing, logoUrl: source.logoUrl,
        offers: offers.length, inStock: measurement.stock.inStock, ...measurement,
        error: store?.error ?? null, coverage: store?.coverage ?? null, checkedAt: store?.checkedAt ?? null,
      };
    }),
  };
}
