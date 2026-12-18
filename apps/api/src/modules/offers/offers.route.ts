import { Request, Response, Router } from 'express';

const router = Router();

router.get('/offers/search', (_req: Request, res: Response) => {
  res.status(200).json({
    offers: [],
    status: 'no_verified_offers',
    verifiedOfferCount: 0,
    checkedAt: null,
    message:
      'Nenhuma oferta foi verificada. Uma oferta só será listada após confirmar SKU/apresentação, estoque recente e fonte com horário de verificação.',
  });
});

export default router;
