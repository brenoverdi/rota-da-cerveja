import type { RetailSnapshot, RetailStore } from './retail-history';
import { retailOfferFingerprint } from './retail-corrections';
import { currentRetailRating, type RetailLabel } from './retail-snapshot';

export function exactCurrentScore(label: RetailLabel, now: number) {
  const rating = label.rating;
  if (!rating || rating.needsReview || rating.statusUntappd === 'revisao' || !currentRetailRating(rating, now)) return false;
  const id = /^https:\/\/untappd\.com\/(?:b\/[^/?#]+|beer)\/([1-9]\d*)\/?$/.exec(rating.source)?.[1];
  return Number.isSafeInteger(rating.beerId) && rating.beerId === Number(id) &&
    typeof rating.score === 'number' && rating.score > 0 && rating.score <= 5 &&
    typeof rating.count === 'number' && Number.isSafeInteger(rating.count) && rating.count > 0;
}

function members(label: RetailLabel) {
  return label.presentations.flatMap(p => p.offers.map(o => o.sourceFingerprint));
}

// Compare the same live offers under the same moderation rules. A new match elsewhere
// must not mask a lost rating, and a sold-out edition must not block an inventory update.
export function assertRatingContinuity(previous: RetailLabel[], next: RetailLabel[]) {
  const byOffer = new Map<string, RetailLabel>();
  for (const label of next) for (const key of members(label)) byOffer.set(key, label);
  for (const label of previous) {
    const rating = label.rating;
    if (!rating?.score || rating.needsReview || rating.statusUntappd === 'revisao') continue;
    const keys = members(label);
    const candidate = byOffer.get(keys[0]);
    if (!candidate || !keys.every(key => byOffer.get(key) === candidate)) continue;
    const current = candidate.rating;
    if (!current?.score || current.beerId !== rating.beerId || current.needsReview || current.statusUntappd === 'revisao' ||
        (current.verifiedAt ?? Date.parse(current.checkedOn)) < (rating.verifiedAt ?? Date.parse(rating.checkedOn))) {
      throw new Error('Rating regression ' + rating.beerId);
    }
  }
}

// Bootstrap only from the last public inventory. An empty ledger is meaningful.
// The key includes the original title, photo, producer, style and ABV, never just a reused retailer URL.
export function priorAdmissions(previous: RetailSnapshot | undefined, live: RetailLabel[]) {
  return new Set(previous?.admittedOffers ?? live.flatMap(members));
}

export function storeSize(store: RetailStore) {
  return store.offers.length + (store.pendingOffers?.length ?? 0);
}

// A release keeps the complete inventory. Even old storefronts and cached searches read only offers.
// The backoffice and the rating collector can inspect pendingOffers without granting public access.
export function preparePublication(raw: RetailSnapshot, eligible: RetailLabel[], previous: Set<string>, now: number) {
  const admitted = new Set(previous);
  let newLabels = 0, pendingLabels = 0;
  for (const label of eligible) {
    const keys = members(label);
    const known = keys.some(key => previous.has(key));
    if (!known && !exactCurrentScore(label, now)) {
      pendingLabels++;
      continue;
    }
    if (!known) newLabels++;
    for (const key of keys) admitted.add(key);
  }
  const stores = raw.stores.map(store => {
    const offers: RetailStore['offers'] = [];
    const pendingOffers: RetailStore['offers'] = [];
    for (const offer of store.offers) {
      (admitted.has(retailOfferFingerprint(offer)) ? offers : pendingOffers).push(offer);
    }
    return { ...store, offers, pendingOffers };
  });
  return { snapshot: { ...raw, stores, admittedOffers: [...admitted].sort() }, newLabels, pendingLabels };
}
