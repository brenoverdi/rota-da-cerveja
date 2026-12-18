import { z } from 'zod';
import { correctionKinds, correctionValue } from '../../../services/catalog/retail-corrections';

const moderation = {
  hidden: z.boolean(),
  reason: z.string().trim().min(5).max(350),
};

export const visibilityInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('shop'), targetId: z.string().regex(/^[a-z0-9-]{1,50}$/), ...moderation }),
  z.object({ kind: z.literal('offer'), targetId: z.string().regex(/^[a-f0-9]{24}$/), ...moderation }),
  z.object({ kind: z.literal('rating'), targetId: z.string().regex(/^[1-9]\d{0,14}$/), ...moderation }),
]);

export const backofficeOfferFilters = z.object({
  shopId: z.string().regex(/^[a-z0-9-]{1,50}$/).optional(),
  q: z.string().trim().max(100).default(''),
  mode: z.enum(['all', 'hidden', 'unrated', 'stock-pending', 'price-pending']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export const backofficeOfferId = z.string().regex(/^[a-f0-9]{24}$/);
const correctionTarget = { fingerprint: z.string().regex(/^[a-f0-9]{64}$/), reason: moderation.reason };

export const catalogCorrectionInput = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('save'), ...correctionTarget, change: correctionValue }),
  z.strictObject({ action: z.literal('reset'), ...correctionTarget, kind: z.enum(correctionKinds) }),
]);

export const backofficeUserFilters = z.object({
  q: z.string().trim().max(100).default(''),
  mode: z.enum(['all', 'active', 'suspended']).default('all'),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});
export const backofficeUserId = z.coerce.number().int().positive();
export const backofficeAccountAccess = z.strictObject({ suspended: z.boolean(), reason: moderation.reason });

export type CatalogCorrectionInput = z.infer<typeof catalogCorrectionInput>;
export type BackofficeUserFilters = z.infer<typeof backofficeUserFilters>;
export type BackofficeAccountAccess = z.infer<typeof backofficeAccountAccess>;

export type VisibilityInput = z.infer<typeof visibilityInput>;
export type BackofficeOfferFilters = z.infer<typeof backofficeOfferFilters>;
