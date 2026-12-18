import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { json, Router, type Request, type Response, type NextFunction } from 'express';
import { AppError } from '../../middlewares/error.middleware';
import authMiddleware from '../../middlewares/auth.middleware';
import {
  backofficeAccountAccess, backofficeOfferFilters, backofficeOfferId, backofficeUserFilters, backofficeUserId,
  catalogCorrectionInput, visibilityInput,
} from './models/backoffice.model';
import { assertBackofficeAccess, backofficeDashboard, backofficeOffers, backofficeRatingQueue, setBackofficeCatalogCorrection, setBackofficeVisibility } from './use-cases/backoffice';

import { backofficeUsers, setBackofficeAccountAccess } from './use-cases/accounts';

import { adminMfaStatus, beginAdminMfa, confirmAdminMfa } from './use-cases/mfa';

const router = Router();
const authorization = (req: Request) => req.get('Authorization') ?? '';
const mfaStatus = (req: Request) => adminMfaStatus(req.userId!, req.get('X-Backoffice-MFA') ?? '', authorization(req));

router.use((_req: Request, res: Response, next: NextFunction) => {
  res.set('Cache-Control', 'no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
}, rateLimit({
  windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false,
  message: { error: 'Muitas consultas ao backoffice. Aguarde um minuto.' },
}), authMiddleware.verifyAuth, async (req: Request, _res: Response, next: NextFunction) => {
  await assertBackofficeAccess(req.userId!);
  next();
}, rateLimit({
  // Uma única cota por administrador para todas as alterações, mesmo ao trocar de IP.
  windowMs: 60_000, limit: 20, keyGenerator: req => String(req.userId),
  skip: req => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Limite de alterações atingido. Aguarde um minuto.' },
}), (req: Request, _res: Response, next: NextFunction) => {
  if (['PUT', 'POST'].includes(req.method) && !req.is('application/json')) {
    throw new AppError(415, 'Use JSON para alterações administrativas.');
  }
  next();
}, json({ limit: '16kb' }));

router.get('/mfa/status', async (req, res) => {
  res.json(await mfaStatus(req));
});

router.post('/mfa/enroll', async (req, res) => {
  const { password } = z.strictObject({ password: z.string().min(1).max(128) }).parse(req.body);
  res.json(await beginAdminMfa(req.userId!, req.userEmail!, password));
});

router.post('/mfa/verify', async (req, res) => {
  const { code } = z.strictObject({ code: z.string().regex(/^[0-9]{6}$/) }).parse(req.body);
  res.json(await confirmAdminMfa(req.userId!, code, authorization(req)));
});

// All operational routes below require a fresh proof bound to this access token.
router.use(async (req: Request, _res: Response, next: NextFunction) => {
  if (!(await mfaStatus(req)).verified) throw new AppError(428, 'Confirme o segundo fator do backoffice.');
  next();
});

router.get('/dashboard', async (_req, res) => {
  res.json(await backofficeDashboard());
});

router.get('/ratings/queue', async (_req, res) => {
  res.json(await backofficeRatingQueue());
});

router.get('/offers', async (req, res) => {
  res.json(await backofficeOffers(backofficeOfferFilters.parse(req.query)));
});

router.put('/visibility', async (req, res) => {
  res.json(await setBackofficeVisibility(visibilityInput.parse(req.body), req.userId!));
});

router.put('/offers/:offerId/correction', async (req, res) => {
  res.json(await setBackofficeCatalogCorrection(backofficeOfferId.parse(req.params.offerId),
    catalogCorrectionInput.parse(req.body), req.userId!));
});

router.get('/users', async (req, res) => {
  res.json(await backofficeUsers(backofficeUserFilters.parse(req.query)));
});

router.put('/users/:userId/access', async (req, res) => {
  res.json(await setBackofficeAccountAccess(backofficeUserId.parse(req.params.userId),
    backofficeAccountAccess.parse(req.body), req.userId!));
});

export default router;
