import type { CatalogCoverage, CatalogProduct } from '../catalog-adapters/public-catalog';

type Observation = { indexedAt: string; lastPrice: number; lastPriceDropAt?: string; title?: string; prices?: { at: string; cents: number }[] };
export type IndexedOffer = CatalogProduct & {
  missingSince?: string; indexedAt?: string; lastPriceDropAt?: string; stockObservedAt?: string; manualStock?: boolean;
};
export type RetailStore = {
  name: string; listing: string; offers: IndexedOffer[];
  pendingOffers?: IndexedOffer[];
  skipped?: number; error?: string | null; coverage?: CatalogCoverage; startedAt?: string; checkedAt?: string;
};
export type RetailSnapshot = {
  schemaVersion: number; collectedAt: string; stores: RetailStore[]; history?: Record<string, Observation>;
  admittedOffers?: string[];
};

export const stockLifetime = 36 * 3600000;
const priceChangeWindow = 7 * 24 * 3600000;

function observedWithin(value: string | undefined, now: number, window: number) {
  const age = now - Date.parse(value ?? '');
  return age >= 0 && age < window;
}

export function currentStockState(offer: IndexedOffer, now: number, fallback?: string) {
  return observedWithin(offer.stockObservedAt ?? offer.observedAt ?? fallback, now, stockLifetime) ? offer.stock : 'unknown';
}

export function currentStock(offer: IndexedOffer, now: number, fallback?: string) {
  return currentStockState(offer, now, fallback) === 'in_stock';
}

export function currentPrice(offer: IndexedOffer, now: number, fallback?: string) {
  return Number.isFinite(offer.price) && offer.price > 0 &&
    observedWithin(offer.observedAt ?? fallback, now, stockLifetime);
}

export function latestPriceChange(offer: IndexedOffer, history: RetailSnapshot['history'], now: number) {
  const points = history?.[offerKey(offer)]?.prices;
  const previous = points?.at(-2);
  const latest = points?.at(-1);
  // A repeated observation leaves price history intact. Count a change only when the latest price still matches.
  if (!previous || !latest || latest.cents !== Math.round(offer.price * 100) || latest.cents === previous.cents ||
      !observedWithin(latest.at, now, priceChangeWindow)) return null;
  return { beforeCents: previous.cents, afterCents: latest.cents, at: latest.at };
}

export function storeOfferCoverage(offers: readonly IndexedOffer[], history: RetailSnapshot['history'], now: number, fallback?: string) {
  const stock = { total: offers.length, confirmed: 0, inStock: 0, soldOut: 0, pending: 0 };
  const prices = { total: offers.length, confirmed: 0, pending: 0, increases: 0, decreases: 0 };
  for (const offer of offers) {
    const availability = currentStockState(offer, now, fallback);
    if (availability === 'in_stock') stock.inStock++;
    else if (availability === 'out_of_stock') stock.soldOut++;
    else stock.pending++;
    if (currentPrice(offer, now, fallback)) {
      prices.confirmed++;
      const change = latestPriceChange(offer, history, now);
      if (change) {
        if (change.afterCents > change.beforeCents) prices.increases++;
        else prices.decreases++;
      }
    } else prices.pending++;
  }
  stock.confirmed = stock.inStock + stock.soldOut;
  return { stock, prices };
}

// A partial crawl cannot prove absence. A replay of the same scan must not count twice.
export function reconcileOffers(old: RetailStore | undefined, incoming: IndexedOffer[], complete: boolean, startedAt: string) {
  const unseen = new Map(old?.offers.map(offer => [offer.url, offer]));
  const offers: IndexedOffer[] = incoming.map(offer => {
    const prior = unseen.get(offer.url);
    unseen.delete(offer.url);
    if (!prior) return offer;
    if (prior.observedAt && prior.observedAt > (offer.observedAt ?? startedAt)) return prior;
    if (prior.name !== offer.name) return offer;
    return { ...offer, abv: offer.abv ?? prior.abv, style: offer.style ?? prior.style,
      brewery: offer.brewery ?? prior.brewery, imageUrl: offer.imageUrl ?? prior.imageUrl,
      productPhotoUrl: offer.productPhotoUrl ?? prior.productPhotoUrl };
  });
  for (const prior of unseen.values()) {
    const retained = { ...prior, observedAt: prior.observedAt ?? old?.checkedAt ?? old?.startedAt };
    if (!complete) offers.push(retained);
    else if (!prior.missingSince || prior.missingSince >= startedAt) {
      offers.push({ ...retained, missingSince: startedAt, stock: 'unknown' });
    }
  }
  return offers;
}

function offerKey(offer: Pick<IndexedOffer, 'url' | 'name'>) {
  // A reused URL with a different label or edition receives a new indexing date.
  return offer.url + '\n' + offer.name.toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
}

export function nightlyStockChanges(previous: RetailSnapshot | undefined, current: RetailSnapshot, startedAt: string) {
  const previousOffers = new Map(previous?.stores.flatMap(store => store.offers.map(offer => [offerKey(offer), offer] as const)));
  let pricesChanged = 0;
  const summary = { inStock: 0, newlyIndexed: 0, backInStock: 0, noLongerInStock: 0, unconfirmed: 0 };
  for (const store of current.stores) for (const offer of store.offers) {
    const key = offerKey(offer);
    const before = previousOffers.get(key);
    previousOffers.delete(key);
    if (!offer.observedAt || offer.observedAt < startedAt || offer.stock === 'unknown') {
      summary.unconfirmed++;
    } else if (offer.stock === 'in_stock') {
      summary.inStock++;
      if (before && Math.round(before.price * 100) !== Math.round(offer.price * 100)) pricesChanged++;
      if (!before && !previous?.history?.[key]) summary.newlyIndexed++;
      else if (before?.stock === 'out_of_stock') summary.backInStock++;
    } else if (before?.stock === 'in_stock') {
      summary.noLongerInStock++;
    }
  }
  summary.unconfirmed += [...previousOffers.values()].filter(offer => offer.stock === 'in_stock').length;
  return { ...summary, pricesChanged };
}

export function indexRetailSnapshot(stores: RetailStore[], previous: RetailSnapshot | undefined, collectedAt: string): RetailSnapshot {
  const history = { ...previous?.history };
  if (previous) {
    for (const store of previous.stores) for (const offer of store.offers) {
      const key = offerKey(offer);
      history[key] = {
        prices: history[key]?.prices ?? [{ at: offer.observedAt ?? previous.collectedAt, cents: Math.round(offer.price * 100) }],
        indexedAt: history[key]?.indexedAt ?? offer.indexedAt ?? previous.collectedAt,
        lastPrice: history[key]?.lastPrice ?? offer.price,
        lastPriceDropAt: history[key]?.lastPriceDropAt ?? offer.lastPriceDropAt,
        title: offer.name,
      };
    }
  }
  const indexed = stores.map(store => ({
    ...store,
    offers: store.offers.map(offer => {
      const key = offerKey(offer);
      const prior = history[key];
      const indexedAt = prior?.indexedAt ?? collectedAt;
      const lastPriceDropAt = prior && offer.price < prior.lastPrice ? collectedAt : prior?.lastPriceDropAt;
      const prices = prior?.prices ?? [];
      const cents = Math.round(offer.price * 100);
      // A store is saved independently. Do not duplicate every other store's prices on each write.
      const next = prices.at(-1)?.cents === cents ? prices : [...prices, { at: offer.observedAt ?? collectedAt, cents }];
      history[key] = { indexedAt, lastPrice: offer.price, lastPriceDropAt, title: offer.name, prices: next };
      return { ...offer, indexedAt, lastPriceDropAt };
    }),
  }));
  return { schemaVersion: 2, collectedAt, stores: indexed, history };
}
