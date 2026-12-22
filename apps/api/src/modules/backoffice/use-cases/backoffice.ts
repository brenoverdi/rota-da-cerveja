import { currentPrice, currentStockState, latestPriceChange } from '../../../services/catalog/retail-history';
import { ratingCoverage, ratingCoverageByShop, ratingGap, ratingQueue } from './rating-coverage';
import { AppError } from '../../../middlewares/error.middleware';
import { currentRetailRating, readRetailCatalog, searchText } from '../../../services/catalog/retail-snapshot';
import { readPublicRetailCatalog, readRetailCatalogInputs } from '../../../services/catalog/public-retail-catalog';
import { untappdRatingSource } from '../../../services/catalog/retail-corrections';
import { listBackofficeChanges, listCatalogCorrections, saveCatalogCorrection } from '../../../services/db/catalog/catalog-corrections.db';
import { changeCatalogVisibility, listCatalogAuditEvents } from '../../../services/db/catalog/catalog-visibility.db';
import prisma from '../../../services/prisma';
import { recentStripeWebhooks } from '../../../services/db/billing/stripe-webhooks.db';
import type { BackofficeOfferFilters, CatalogCorrectionInput, VisibilityInput } from '../models/backoffice.model';

export function isBackofficeAdministrator(email: string) {
  const allowed = (process.env.ROTA_ADMIN_EMAILS ?? '').split(',').map(value => value.trim().toLowerCase()).filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

export async function assertBackofficeAccess(userId: number) {
  const accessSecret = process.env.JWT_ACCESS_SECRET ?? '';
  const refreshSecret = process.env.JWT_REFRESH_SECRET ?? '';
  if (accessSecret.length < 32 || refreshSecret.length < 32 || accessSecret === refreshSecret) {
    throw new AppError(503, 'Backoffice indisponível. Configure os segredos de sessão no servidor.');
  }
  if (!Number.isSafeInteger(userId) || userId < 1) throw new AppError(401, 'Sessão inválida.');
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } });
  if (!user?.emailVerified || !isBackofficeAdministrator(user.email)) {
    throw new AppError(403, 'Acesso ao backoffice restrito à administração.');
  }
}

export async function backofficeDashboard() {
  const now = Date.now();
  const inputs = readRetailCatalogInputs();
  const [catalog, { blocks }, audit, changes, accounts, verified, trials, linkedBillingAccounts, stripeEvents] = await Promise.all([
    inputs.then(({ blocks, corrections }) => readRetailCatalog(blocks, true, now, false, corrections, { inventory: true })),
    inputs,
    listCatalogAuditEvents(),
    listBackofficeChanges(),
    prisma.user.count(),
    prisma.user.count({ where: { emailVerified: true } }),
    prisma.user.count({ where: { emailVerified: true, premiumTrialEndsAt: { gt: new Date() } } }),
    prisma.user.count({ where: { stripeCustomerId: { not: null } } }),
    recentStripeWebhooks(),
  ]);
  const hiddenShops = new Set(blocks.filter(block => block.kind === 'shop').map(block => block.targetId));
  const ratingsByShop = ratingCoverageByShop(catalog.labels);
  const shops = catalog.storeReports.map(shop => ({
    ...shop, hidden: hiddenShops.has(shop.id), ratings: ratingsByShop.get(shop.id) ?? ratingCoverage([]),
  }));
  return {
    collectedAt: catalog.collectedAt,
    ratings: ratingCoverage(catalog.labels),
    shops,
    inventory: {
      labels: catalog.labels.length,
      offers: shops.reduce((sum, shop) => sum + shop.offers, 0),
      inStock: shops.reduce((sum, shop) => sum + shop.inStock, 0),
      measuredShops: shops.filter(shop => shop.coverage).length,
      candidates: shops.reduce((sum, shop) => sum + (shop.coverage?.candidates ?? 0), 0),
      checked: shops.reduce((sum, shop) => sum + (shop.coverage?.checked ?? 0), 0),
      shopsWithMorePages: shops.filter(shop => shop.coverage?.morePages).length,
      completeShops: shops.filter(shop => shop.coverage?.status === 'complete').length,
    },
    accounts: { total: accounts, verified, trials, linkedBillingAccounts, stripeEvents },
    blocks, audit, changes,
  };
}

export async function backofficeOffers(filters: BackofficeOfferFilters) {
  const { blocks, corrections } = await readRetailCatalogInputs();
  const byOffer = new Map<string, typeof corrections>();
  for (const row of corrections) {
    const rows = byOffer.get(row.offerId) ?? [];
    rows.push(row);
    byOffer.set(row.offerId, rows);
  }
  const now = Date.now();
  const catalog = filters.mode === 'unrated' ? await readRetailCatalog(blocks, true, now, false, corrections, { inventory: true })
    : await readRetailCatalog([], false, now, false, corrections, { inventory: true });
  const observationDates = new Map(catalog.storeReports.map(shop => [shop.id, shop.checkedAt ?? catalog.collectedAt ?? undefined]));
  const hidden = new Set(blocks.map(block => block.kind + ':' + block.targetId));
  const term = searchText(filters.q);
  const rows = catalog.labels.flatMap(label => label.presentations.flatMap(presentation =>
    presentation.offers.flatMap(offer => {
      if (filters.shopId && filters.shopId !== offer.shopId) return [];
      if (term && !searchText([label.name, label.brewery, offer.name, offer.shop].join(' ')).includes(term)) return [];
      const hiddenByShop = hidden.has('shop:' + offer.shopId);
      const hiddenOffer = hidden.has('offer:' + offer.id);
      const observedAt = offer.observedAt ?? observationDates.get(offer.shopId);
      const stock = currentStockState(offer, now, observedAt);
      const priceConfirmed = currentPrice(offer, now, observedAt);
      const rating = label.rating && !currentRetailRating(label.rating, now)
        ? { ...label.rating, score: null, count: null } : label.rating ?? null;
      const hiddenRating = Boolean(rating && hidden.has('rating:' + rating.beerId));
      const awaitingRating = catalog.pending?.has(offer.sourceFingerprint) ?? false;
      const publicOffer = stock === 'in_stock' && !hiddenByShop && !hiddenOffer && !awaitingRating;
      if (filters.mode === 'hidden' && publicOffer && !hiddenRating) return [];
      if (filters.mode === 'unrated' && !ratingGap(label) && !hiddenRating) return [];
      if (filters.mode === 'stock-pending' && stock !== 'unknown') return [];
      if (filters.mode === 'price-pending' && priceConfirmed) return [];
      const priceChange = priceConfirmed ? latestPriceChange(offer, catalog.history, now) : null;
      return [{
        id: offer.id, name: label.name, brewery: label.brewery, edition: label.edition, volumeMl: presentation.volumeMl,
        shop: offer.shop, shopId: offer.shopId, url: offer.url, price: offer.price, stock, rating,
        observedAt, priceConfirmed, priceChange, hiddenByShop, hiddenOffer, hiddenRating, publicOffer,
        fingerprint: offer.sourceFingerprint, stockObservedAt: offer.stockObservedAt, manualStock: offer.manualStock ?? false,
        correctionKinds: byOffer.get(offer.id)?.filter(row => row.fingerprint === offer.sourceFingerprint).map(row => row.kind) ?? [],
        ratingGap: hiddenRating ? 'Nota oculta' : awaitingRating ? 'Aguardando publicação com nota confirmada' : ratingGap({ ...label, rating: rating ?? undefined }),
      }];
    }),
  ));
  rows.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR') || a.shop.localeCompare(b.shop, 'pt-BR') || a.id.localeCompare(b.id));
  const pageSize = 25;
  const page = Math.min(filters.page, Math.max(1, Math.ceil(rows.length / pageSize)));
  return { page, pageSize, total: rows.length, rows: rows.slice((page - 1) * pageSize, page * pageSize) };
}

export async function setBackofficeVisibility(input: VisibilityInput, actorId: number) {
  if (input.hidden) {
    const catalog = await readRetailCatalog([], false, Date.now(), false, await listCatalogCorrections(), { inventory: true });
    const exists = input.kind === 'shop' ? catalog.shops.some(shop => shop.id === input.targetId)
      : input.kind === 'rating' ? catalog.labels.some(label => String(label.rating?.beerId) === input.targetId)
      : catalog.labels.some(label => label.presentations.some(p => p.offers.some(offer => offer.id === input.targetId)));
    if (!exists) throw new AppError(404, 'Este item não está no catálogo atual.');
  }
  return changeCatalogVisibility({ ...input, actorId });
}

export async function setBackofficeCatalogCorrection(offerId: string, input: CatalogCorrectionInput, actorId: number) {
  const { labels } = await readRetailCatalog([], false, Date.now(), false, [], { inventory: true });
  const label = labels.find(item => item.presentations.some(p => p.offers.some(offer => offer.id === offerId)));
  const offer = label?.presentations.flatMap(p => p.offers).find(item => item.id === offerId);
  if (!offer) throw new AppError(404, 'Esta oferta não está no catálogo atual.');
  if (offer.sourceFingerprint !== input.fingerprint) {
    throw new AppError(409, 'A oferta mudou após a consulta. Atualize a lista antes de salvar.');
  }

  const value = input.action === 'save' ? input.change : undefined;
  const kind = input.action === 'save' ? input.change.kind : input.kind;
  if (value?.kind === 'rating') {
    const source = untappdRatingSource(value.source);
    if (!source || (label?.rating && label.rating.beerId !== source.beerId)) {
      throw new AppError(409, 'A ficha informada aponta para outra edição. Confira a identidade do rótulo.');
    }
    value.source = source.source;
  }
  return saveCatalogCorrection({ offerId, fingerprint: input.fingerprint, kind, value, reason: input.reason, actorId });
}

export async function backofficeRatingQueue() {
  const { labels, collectedAt } = await readPublicRetailCatalog();
  return { collectedAt, ratings: ratingCoverage(labels), rows: ratingQueue(labels) };
}
