import { AppError } from '../../../middlewares/error.middleware';
import { chooseBundleWithAI } from '../../../services/catalog/bundle-ai';
import type { RetailLabel } from '../../../services/catalog/retail-snapshot';
import { readPublicRetailCatalog } from '../../../services/catalog/public-retail-catalog';

type Priority = 'price' | 'variety' | 'rating';
type Item = { labelId: string; presentationId?: string };
const subtotal = (items: { cents: number }[]) => items.reduce((total, item) => total + item.cents, 0);

function offersFor(label: RetailLabel, shopId?: string, presentationId?: string) {
  return label.presentations.filter(item => !presentationId || item.id === presentationId || item.aliasIds?.includes(presentationId))
    .flatMap(presentation => presentation.offers.filter(offer => offer.stock === 'in_stock' && (!shopId || offer.shopId === shopId))
      .map(offer => ({
        labelId: label.id, name: label.name, brewery: label.brewery, style: label.style,
        rating: label.rating?.stale ? null : label.rating?.score ?? null, presentationId: presentation.id, volumeMl: presentation.volumeMl,
        shopId: offer.shopId, shop: offer.shop, cents: Math.round(offer.price * 100),
      }))).sort((a, b) => a.cents - b.cents || a.shopId.localeCompare(b.shopId));
}

type Line = ReturnType<typeof offersFor>[number];

export function optimizePurchase(labels: RetailLabel[], requested: Item[]) {
  const chosen = new Map<string, Line[]>();
  const unavailable: string[] = [];
  for (const { labelId, presentationId } of requested) {
    const label = labels.find(item => item.id === labelId || item.aliasIds?.includes(labelId));
    const offers = label && offersFor(label, undefined, presentationId);
    if (!label || !offers?.length) {
      unavailable.push(label?.name ?? 'Rótulo indisponível');
      continue;
    }
    // Compare the same package in both baskets. If the user selected only a label, anchor to its cheapest in-stock package.
    chosen.set(label.id, offers.filter(offer => offer.presentationId === offers[0].presentationId));
  }
  const available = [...chosen.values()];
  const split = available.map(offers => offers[0]);
  const allShops = [...new Set(available.flatMap(offers => offers.map(offer => offer.shopId)))];
  const oneStore = allShops.flatMap(shopId => {
    const rows = available.flatMap(offers => offers.find(offer => offer.shopId === shopId) ?? []);
    return rows.length === available.length ? [{ rows, cents: subtotal(rows) }] : [];
  }).sort((a, b) => a.cents - b.cents)[0] ?? null;
  return { split: { rows: split, cents: subtotal(split) }, oneStore, unavailable };
}

export async function priceOptimization(items: Item[]) {
  const { labels } = await readPublicRetailCatalog();
  return optimizePurchase(labels, items);
}

export function selectBundle(lines: Line[], budget: number, count: number, priority: Priority) {
  const byPrice = [...lines].sort((a, b) => a.cents - b.cents);
  while (count > 0 && (byPrice.length < count || subtotal(byPrice.slice(0, count)) > budget)) count--;
  const selected: Line[] = [];
  const usedStyles = new Set<string | null>();
  const used = new Set<string>();
  let spent = 0;
  while (selected.length < count) {
    const remaining = byPrice.filter(row => !used.has(row.labelId));
    const slotsLeft = count - selected.length - 1;
    const feasible = remaining.filter(row =>
      spent + row.cents + subtotal(remaining.filter(other => other !== row).slice(0, slotsLeft)) <= budget);
    const best = priority === 'price' ? feasible[0] : feasible.sort((a, b) => {
      if (priority === 'variety') {
        const variety = Number(usedStyles.has(a.style)) - Number(usedStyles.has(b.style));
        if (variety) return variety;
      }
      return (b.rating ?? 0) - (a.rating ?? 0) || a.cents - b.cents;
    })[0];
    if (!best) break;
    selected.push(best);
    used.add(best.labelId);
    usedStyles.add(best.style);
    spent += best.cents;
  }
  return selected;
}

export async function assembleBundle(input: { shopId: string; budget: number; count: number; priority: Priority; style: string }) {
  const { labels, shops } = await readPublicRetailCatalog();
  if (!shops.some(shop => shop.id === input.shopId)) throw new AppError(404, 'Loja indisponível.');
  const lines = labels.flatMap(label => !input.style || label.style === input.style ? offersFor(label, input.shopId).slice(0, 1) : []);
  const local = selectBundle(lines, input.budget, input.count, input.priority);
  if (!local.length) return { rows: local, cents: 0, mode: 'catalog' };
  const pool = new Map([...local, ...lines.sort((a, b) => a.cents - b.cents).slice(0, 24)].map(row => [row.labelId, row]));
  const choices = [...pool].map(([id, { style, rating, cents }]) => ({ id, style, rating, cents }));
  const ids = await chooseBundleWithAI(choices, local.length, input.budget, input.priority);
  const proposal = (ids ?? []).flatMap(id => pool.get(id) ?? []);
  // The model only proposes IDs. The server decides stock, exact price, uniqueness and budget.
  const accepted = ids?.length === local.length && new Set(ids).size === local.length && proposal.length === local.length &&
    subtotal(proposal) <= (input.priority === 'price' ? subtotal(local) : input.budget);
  const rows = accepted ? proposal : local;
  return { rows, cents: subtotal(rows), mode: accepted ? 'ai' : 'catalog' };
}
