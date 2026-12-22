import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import verifyMiddleware from '../../middlewares/auth.middleware';
import { checkCatalogAccess, denyExhausted } from '../../middlewares/catalog-access.middleware';
import { hasCatalogPremium } from '../users/use-cases/premium';
import { findRetailDestination, findRetailLabel, labelDetails, listRetailLabels } from './use-cases/catalog-view';
import { premiumRetailSort, retailFilters } from './use-cases/catalog-filters';
import { accountArrivals, catalogPreferences, updateCatalogItem } from './use-cases/catalog-preferences';
import { assembleBundle, priceOptimization } from './use-cases/catalog-purchase';

const router = Router();
const id = z.string().regex(/^[a-f0-9]{24}$/);
const pageNumber = z.coerce.number().int().min(1).max(10_000).default(1);
const savedItem = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('wishlist'), id, saved: z.boolean() }),
  z.object({ kind: z.literal('shop'), id: z.string().regex(/^[a-z0-9-]{1,50}$/), saved: z.boolean(), acceptedTerms: z.boolean().optional() }),
]);
const bundleInput = z.object({
  shopId: z.string().regex(/^[a-z0-9-]{1,50}$/), budget: z.number().int().min(100).max(500_000),
  count: z.number().int().min(2).max(8), priority: z.enum(['price', 'variety', 'rating']),
  style: z.string().max(75).default(''),
});
const optimizationInput = z.object({
  items: z.array(z.object({ labelId: id, presentationId: id.optional() })).min(1).max(8),
});
const bundleLimiter = rateLimit({
  windowMs: 3_600_000, limit: 6, keyGenerator: req => String(req.userId),
  message: { error: 'Limite de seis seleções por hora atingido. Tente novamente mais tarde.' },
});

async function requirePremium(req: Request, res: Response, next: NextFunction) {
  if (await hasCatalogPremium(req.userId)) next();
  else res.status(403).json({ code: 'PREMIUM_CATALOG_TOOL', error: 'Esta ferramenta está disponível no Rota Premium.' });
}

router.use('/catalog', verifyMiddleware.optionalAuth, (_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  next();
});

router.get('/catalog', async (req, res) => {
  const page = pageNumber.parse(req.query.page);
  const quota = await checkCatalogAccess(req, false);
  const { results, cache } = await listRetailLabels(retailFilters.parse({}), page, quota.premium, req.query.cards === '1');
  res.set('X-Catalog-Cache', cache);
  res.json({ ...results, quota });
});

router.post('/catalog/search', async (req, res) => {
  const input = retailFilters.parse(req.body);
  const ratingFilter = input.ratingMin !== undefined;
  if ((ratingFilter || premiumRetailSort(input.sort)) && !await hasCatalogPremium(req.userId)) {
    res.status(403).json(ratingFilter
      ? { code: 'PREMIUM_CATALOG_RATING_FILTER', error: 'O filtro de nota mínima está disponível no Rota Premium.' }
      : { code: 'PREMIUM_CATALOG_SORT', error: 'Esta ordenação está disponível no Rota Premium.' });
    return;
  }
  const quota = await checkCatalogAccess(req, true);
  if (denyExhausted(res, quota)) return;
  const { results, cache } = await listRetailLabels(input, undefined, quota.premium, req.query.cards === '1');
  res.set('X-Catalog-Cache', cache);
  res.json({ ...results, quota });
});

router.get('/catalog/arrivals', verifyMiddleware.verifyAuth, requirePremium, async (req: Request, res: Response) => {
  res.json(await accountArrivals(req.userId!));
});

router.get('/catalog/preferences', verifyMiddleware.verifyAuth, requirePremium, async (req: Request, res: Response) => {
  res.json(await catalogPreferences(req.userId!));
});

router.put('/catalog/preferences', verifyMiddleware.verifyAuth, requirePremium, async (req: Request, res: Response) => {
  const item = savedItem.parse(req.body);
  if (item.kind === 'shop' && item.saved && item.acceptedTerms !== true) {
    res.status(400).json({ error: 'Confirme os termos para acompanhar a loja.' });
    return;
  }
  res.json(await updateCatalogItem(req.userId!, item.kind, item.id, item.saved));
});

router.post('/catalog/optimize', verifyMiddleware.verifyAuth, requirePremium, async (req: Request, res: Response) => {
  res.json(await priceOptimization(optimizationInput.parse(req.body).items));
});

router.post('/catalog/bundle', verifyMiddleware.verifyAuth, requirePremium, bundleLimiter, async (req: Request, res: Response) => {
  res.json(await assembleBundle(bundleInput.parse(req.body)));
});

router.post('/catalog/labels/:id/open', async (req, res) => {
  const { collectedAt, label } = await findRetailLabel(id.parse(req.params.id));
  const quota = await checkCatalogAccess(req, true);
  if (denyExhausted(res, quota)) return;
  res.json({ collectedAt, label: labelDetails(label, quota.premium), quota });
});

router.post('/catalog/labels/:id/visit', async (req, res) => {
  const { label } = await findRetailLabel(id.parse(req.params.id));
  const access = await checkCatalogAccess(req, false);
  const url = findRetailDestination(label, id.parse(req.body?.offerId), access.premium);
  const quota = access.premium ? access : await checkCatalogAccess(req, true);
  if (denyExhausted(res, quota)) return;
  res.json({ url, quota });
});

export default router;
