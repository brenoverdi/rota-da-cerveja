export function matchesCatalogOffer(offer, match) {
  // A shop may reuse a generic product URL for a new edition. A changed label or photo needs review.
  if (offer.abv != null && match?.abv != null && offer.abv !== match.abv) return false
  return Boolean(match?.offerImageUrl && offer.name === match.offerName && offer.imageUrl === match.offerImageUrl)
}

export function catalogRating(offer, entries, live, now) {
  const match = entries[offer.url]
  if (!matchesCatalogOffer(offer, match)) return undefined
  const fresh = live[match.beerId]
  if (!fresh || fresh.expiresAt <= now) {
    return Number.isFinite(match.score) && match.score > 0 && match.score <= 5 && match.count > 0 ? match : undefined
  }
  if (fresh.rejected) return undefined
  return { ...match, score: fresh.score, count: fresh.count, checkedOn: fresh.checkedOn }
}
