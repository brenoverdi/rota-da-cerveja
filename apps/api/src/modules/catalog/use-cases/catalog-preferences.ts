import { AppError } from '../../../middlewares/error.middleware';
import { readPublicRetailCatalog } from '../../../services/catalog/public-retail-catalog';
import { readCatalogItems, storeCatalogItem } from '../../../services/db/catalog/catalog-preferences.db';
import { retailArrivals } from './catalog-view';

export async function catalogPreferences(userId: number) {
  const [items, { labels, shops }] = await Promise.all([readCatalogItems(userId), readPublicRetailCatalog()]);
  const byId = new Map(labels.flatMap(label => [label.id, ...(label.aliasIds ?? [])].map(id => [id, label] as const)));
  const shopIds = new Set(shops.map(shop => shop.id));
  const wishlist = new Map<string, { id: string; name: string; imageUrl?: string }>();
  const following: Record<string, string> = {};
  for (const { kind, targetId, createdAt } of items) {
    if (kind === 'shop') {
      if (shopIds.has(targetId)) following[targetId] = createdAt.toISOString();
    } else {
      const label = byId.get(targetId);
      if (label) wishlist.set(label.id, { id: label.id, name: label.name, imageUrl: label.imageUrl });
      else wishlist.set(targetId, { id: targetId, name: 'Rótulo indisponível' });
    }
  }
  return { wishlist: [...wishlist.values()], following };
}

export async function updateCatalogItem(userId: number, kind: 'wishlist' | 'shop', targetId: string, saved: boolean) {
  const { labels, shops } = await readPublicRetailCatalog();
  const label = kind === 'wishlist' ? labels.find(item => item.id === targetId || item.aliasIds?.includes(targetId)) : undefined;
  if (saved && !(kind === 'wishlist' ? label : shops.some(shop => shop.id === targetId))) {
    throw new AppError(404, 'Este item não está disponível.');
  }
  await storeCatalogItem(userId, kind, label?.id ?? targetId, saved, label?.aliasIds);
  return catalogPreferences(userId);
}

export async function accountArrivals(userId: number) {
  const saved = (await readCatalogItems(userId)).filter(item => item.kind === 'shop');
  if (!saved.length) return { entries: [] };
  const following = new Map(saved.map(item => [item.targetId, item.createdAt.toISOString()]));
  return retailArrivals([...following.keys()], [...following.values()].sort()[0], following);
}
