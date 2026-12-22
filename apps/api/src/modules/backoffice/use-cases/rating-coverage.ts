import type { RetailLabel } from '../../../services/catalog/retail-snapshot';

// Refreshes are tracked separately from missing matches. A stale score is still an observed score.
function missingFields(label: RetailLabel) {
  const evidence = label.presentations.flatMap(presentation => presentation.offers);
  return [!label.brewery && 'cervejaria', !label.style && 'estilo', label.abv == null && 'teor alcoólico',
    !evidence.some(offer => offer.imageUrl) && 'foto'].filter(Boolean);
}

export function ratingGap(label: RetailLabel) {
  if (label.rating?.needsReview || label.rating?.statusUntappd === 'revisao') return 'Nota em revisão';
  if (label.rating?.stale) return 'Revalidar nota';
  if (label.rating?.score != null) return null;
  if (label.rating?.beerId) return 'Revalidar nota';
  const fields = missingFields(label);
  if (fields.length) return 'Conferir ' + fields.join(', ');
  return label.presentations.some(p => p.offers.some(offer => !offer.discoveryExcluded && offer.imageUrl))
    ? 'Confirmar ficha e edição' : 'Revisar manualmente';
}

export function ratingCoverage(labels: RetailLabel[]) {
  const result = { total: labels.length, rated: 0, pending: 0, missingData: 0, refresh: 0, stale: 0 };
  for (const label of labels) {
    if (label.rating?.needsReview || label.rating?.statusUntappd === 'revisao') result.pending++;
    else if (label.rating?.score != null) {
      result.rated++;
      if (label.rating.stale) result.stale++;
    }
    else if (label.rating?.beerId) result.refresh++;
    else if (missingFields(label).length) result.missingData++;
    else result.pending++;
  }
  return result;
}

export function ratingCoverageByShop(labels: RetailLabel[]) {
  const byShop = new Map<string, RetailLabel[]>();
  for (const label of labels) {
    const shops = new Set(label.presentations.flatMap(presentation => presentation.offers.map(offer => offer.shopId)));
    for (const shop of shops) {
      const existing = byShop.get(shop);
      if (existing) existing.push(label);
      else byShop.set(shop, [label]);
    }
  }
  return new Map([...byShop].map(([shop, entries]) => [shop, ratingCoverage(entries)]));
}

// A unidade da fila é a edição pública. Embalagens e lojas são evidências, nunca novas notas.
export function ratingQueue(labels: RetailLabel[]) {
  return labels.filter(label => ratingGap(label) !== null).map(label => {
    const offers = label.presentations.flatMap(p => p.offers);
    const gap = ratingGap(label);
    const priority = label.rating?.beerId ? 1 : gap === 'Confirmar ficha e edição' ? 2 : 3;
    return {
      priority, gap, labelId: label.id, brewery: label.brewery, beer: label.name,
      edition: label.edition, abv: label.abv, style: label.style,
      beerId: label.rating?.beerId ?? null, source: label.rating?.source ?? null,
      query: [label.brewery, label.name, label.edition].filter(Boolean).join(' '),
      stores: new Set(offers.map(o => o.shopId)).size,
      evidence: offers.map(o => ({ shop: o.shop, name: o.name, url: o.url, photo: o.imageUrl ?? null })),
    };
  }).sort((a, b) => a.priority - b.priority || b.stores - a.stores || a.labelId.localeCompare(b.labelId));
}
