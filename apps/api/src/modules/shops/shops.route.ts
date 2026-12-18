import { Request, Response, Router } from 'express';
import { shops } from './shops.data';
import { listCatalogVisibilityBlocks } from '../../services/db/catalog/catalog-visibility.db';

const router = Router();

router.get('/shops', async (_req: Request, res: Response) => {
  const hidden = new Set((await listCatalogVisibilityBlocks()).filter(block => block.kind === 'shop').map(block => block.targetId));
  res.status(200).json({
    shops: shops.filter(shop => !hidden.has(shop.id)),
    inventoryStatus: 'not_checked',
    inventoryCheckedAt: null,
  });
});

export default router;
