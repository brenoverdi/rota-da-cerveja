import rateLimit from 'express-rate-limit';
import 'reflect-metadata';
import { container } from 'tsyringe';
import { Request, Response, NextFunction, Router } from 'express';
import { AppError } from '../../middlewares/error.middleware';
import verifyMiddleware from '../../middlewares/auth.middleware';
import * as usersUseCases from './use-cases/index';
import { hasCatalogPremium, activatePremiumTrial, getPremiumPlan, openPremiumPortal, startPremiumCheckout } from './use-cases/premium';

const router = Router();
const billingLimit = rateLimit({
  windowMs: 60_000, limit: 10, keyGenerator: req => String(req.userId),
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Aguarde um minuto antes de tentar novamente.' },
});

// Helper — ensure requesting user matches :userId param
const assertSelf = (req: Request, userId: number): void => {
  if (req.userId !== userId) throw new AppError(403, 'Forbidden');
};

// GET /api/users/:userId/profile
router.get('/users/:userId/profile', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const userId = Number(req.params.userId);
  assertSelf(req, userId);
  const result = await container.resolve(usersUseCases.GetProfileUseCase).execute(userId);
  res.status(200).json(result);
});

router.use('/users/:userId/favorites', verifyMiddleware.verifyAuth, async (req: Request, res: Response, next: NextFunction) => {
  if (await hasCatalogPremium(req.userId)) next();
  else res.status(403).json({ error: 'Favoritos disponíveis no Premium.' });
});

// GET /api/users/:userId/favorites
router.get('/users/:userId/favorites', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const userId = Number(req.params.userId);
  assertSelf(req, userId);
  const result = await container.resolve(usersUseCases.GetFavoritesUseCase).execute(userId);
  res.status(200).json(result);
});

// POST /api/users/:userId/favorites
router.post('/users/:userId/favorites', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const userId = Number(req.params.userId);
  assertSelf(req, userId);
  const result = await container.resolve(usersUseCases.AddFavoriteUseCase).execute(userId, req.body);
  res.status(201).json(result);
});

// DELETE /api/users/:userId/favorites/:beerId
router.delete('/users/:userId/favorites/:beerId', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const userId = Number(req.params.userId);
  assertSelf(req, userId);
  const result = await container.resolve(usersUseCases.RemoveFavoriteUseCase).execute(userId, req.params.beerId as string);
  res.status(200).json(result);
});

// GET /api/users/:userId/history
router.get('/users/:userId/history', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const userId = Number(req.params.userId);
  assertSelf(req, userId);
  const result = await container.resolve(usersUseCases.GetHistoryUseCase).execute(userId);
  res.status(200).json(result);
});

router.get('/users/premium', verifyMiddleware.optionalAuth, async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store').json(await getPremiumPlan(req.userId));
});

router.post('/users/premium', verifyMiddleware.verifyAuth, billingLimit, async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store').json({ url: await startPremiumCheckout(Number(req.userId)) });
});

router.post('/users/premium/trial', verifyMiddleware.verifyAuth, billingLimit, async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store').json(await activatePremiumTrial(req.userId!));
});

router.post('/users/premium/portal', verifyMiddleware.verifyAuth, billingLimit, async (req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store').json({ url: await openPremiumPortal(Number(req.userId)) });
});

export default router;
