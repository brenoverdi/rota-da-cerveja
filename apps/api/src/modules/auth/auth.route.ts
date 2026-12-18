import 'reflect-metadata';
import { container } from 'tsyringe';
import { Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import verifyMiddleware from '../../middlewares/auth.middleware';
import * as authUseCases from './use-cases/index';
import { resendEmailConfirmation } from './use-cases/email-confirmation';

const router = Router();
const confirmationLimiter = rateLimit({
  windowMs: 15 * 60_000, limit: 30,
  message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
});
router.use('/auth', (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// POST /api/auth/register
router.post('/auth/register', confirmationLimiter, async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.RegisterUseCase).execute(req.body);
  res.status(201).json(result);
});

// POST /api/auth/verify-email
router.post('/auth/verify-email', confirmationLimiter, async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.VerifyEmailUseCase).execute(req.body);
  res.status(200).json(result);
});

router.post('/auth/resend-code', confirmationLimiter, async (req: Request, res: Response) => {
  res.json(await resendEmailConfirmation(req.body));
});

// POST /api/auth/login
router.post('/auth/login', confirmationLimiter, async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.LoginUseCase).execute(req.body);
  res.status(200).json(result);
});

// POST /api/auth/refresh
router.post('/auth/refresh', async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.RefreshUseCase).execute(req.body);
  res.status(200).json(result);
});

// POST /api/auth/logout
router.post('/auth/logout', async (req: Request, res: Response) => {
  const result = await container
    .resolve(authUseCases.LogoutUseCase)
    .execute(req.body);
  res.status(200).json(result);
});

// POST /api/auth/google
router.post('/auth/google', confirmationLimiter, async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.GoogleAuthUseCase).execute(req.body);
  res.status(200).json(result);
});

// GET /api/auth/me
router.get('/auth/me', verifyMiddleware.verifyAuth, async (req: Request, res: Response) => {
  const result = await container.resolve(authUseCases.MeUseCase).execute(req.userId!);
  res.status(200).json(result);
});

export default router;
