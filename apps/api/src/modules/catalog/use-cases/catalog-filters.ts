import { z } from 'zod';

const sorts = [
  'featured', 'latest', 'sale-start', 'price', 'price-desc', 'name', 'brewery', 'shop', 'style',
  'untappd', 'discount', 'abv', 'abv-desc', 'rating-value', 'popularity', 'price-liter', 'price-drop',
] as const;

export const retailFilters = z.object({
  query: z.string().trim().max(120).default(''),
  shopId: z.string().max(50).default(''),
  brewery: z.string().max(100).default(''),
  style: z.string().max(75).default(''),
  stock: z.enum(['all', 'in_stock', 'out_of_stock', 'unknown']).default('all'),
  minPrice: z.number().min(0).optional(),
  maxPrice: z.number().min(0).optional(),
  minAbv: z.number().min(0).max(100).optional(),
  maxAbv: z.number().min(0).max(100).optional(),
  volumeMl: z.number().int().positive().optional(),
  ratingMin: z.number().min(0).max(5).optional(),
  addedDays: z.enum(['7', '30']).optional(),
  deals: z.boolean().default(false),
  sort: z.enum(sorts).default('featured'),
}).refine(value =>
  (value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice) &&
  (value.minAbv === undefined || value.maxAbv === undefined || value.minAbv <= value.maxAbv),
'O valor mínimo precisa ser menor ou igual ao máximo.');

export type RetailFilters = z.infer<typeof retailFilters>;
export const premiumRetailSort = (sort: RetailFilters['sort']) => sort === 'untappd' || sort === 'rating-value';
