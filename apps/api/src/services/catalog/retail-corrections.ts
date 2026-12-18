import { createHash } from 'node:crypto';
import { z } from 'zod';
import { stockLifetime, type IndexedOffer } from './retail-history';

export const correctionKinds = ['name', 'rating', 'stock'] as const;
export type CorrectionKind = typeof correctionKinds[number];

export function untappdRatingSource(input: string) {
  try {
    const url = new URL(input);
    if (url.protocol !== 'https:' || !['untappd.com', 'www.untappd.com'].includes(url.host) || url.username || url.password) return;
    const match = /^\/b\/([a-z0-9-]+)\/([1-9]\d{0,14})\/?$/i.exec(url.pathname);
    if (!match) return;
    return { beerId: Number(match[2]), source: 'https://untappd.com/b/' + match[1] + '/' + match[2] };
  } catch {
    return;
  }
}

export const correctionValue = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('name'), name: z.string().trim().min(2).max(160) }),
  z.strictObject({
    kind: z.literal('rating'), source: z.string().trim().max(512)
      .refine(value => Boolean(untappdRatingSource(value)), 'Use a URL da ficha individual no Untappd.'),
    score: z.number().positive().max(5), count: z.number().int().positive().max(100_000_000),
    exactEdition: z.literal(true),
  }),
  z.strictObject({
    kind: z.literal('stock'), availability: z.enum(['in_stock', 'out_of_stock']),
    priceCents: z.number().int().positive().max(10_000_000).optional(),
  }),
]).refine(value => value.kind !== 'stock' || (value.availability === 'in_stock'
  ? value.priceCents !== undefined : value.priceCents === undefined),
'Informe o preço observado na loja ao confirmar que a oferta está em estoque.');

export type CorrectionValue = z.infer<typeof correctionValue>;
export type RetailCorrection = { offerId: string; kind: string; fingerprint: string; value: unknown; updatedAt: Date };

export function retailOfferFingerprint(offer: Pick<IndexedOffer, 'url' | 'name' | 'imageUrl' | 'brewery' | 'style' | 'abv'>) {
  return createHash('sha256').update(JSON.stringify([
    offer.url, offer.name, offer.imageUrl ?? null, offer.brewery ?? null, offer.style ?? null, offer.abv ?? null,
  ])).digest('hex');
}

export function correctStock(offer: IndexedOffer, row: RetailCorrection | undefined, now: number, fallback: string) {
  if (!row || row.fingerprint !== retailOfferFingerprint(offer)) return offer;
  const parsed = correctionValue.safeParse(row.value);
  const updatedAt = row.updatedAt.getTime();
  const latest = Math.max(Date.parse(offer.observedAt ?? fallback) || 0, Date.parse(offer.missingSince ?? '') || 0);
  // A later collection, including confirmed disappearance, supersedes the manual observation.
  if (!parsed.success || parsed.data.kind !== 'stock' || latest > updatedAt ||
      now < updatedAt || now - updatedAt >= stockLifetime) return offer;
  const stockObservedAt = row.updatedAt.toISOString();
  const observation = parsed.data.priceCents !== undefined ? {
    price: parsed.data.priceCents / 100, observedAt: stockObservedAt, regularPrice: undefined, saleStartsAt: undefined,
  } : {};
  return { ...offer, ...observation, stock: parsed.data.availability, stockObservedAt, manualStock: true };
}
