import 'reflect-metadata';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { container } from 'tsyringe';
import { NextFunction, Request, Response, Router } from 'express';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import verifyMiddleware from '../../middlewares/auth.middleware';
import { checkCatalogAccess, denyExhausted } from '../../middlewares/catalog-access.middleware';
import * as beersUseCases from './use-cases/index';

const router = Router();

// os.tmpdir() → /tmp on Vercel/Lambda Linux, system temp dir on Windows — always writable
const uploadDir = path.join(os.tmpdir(), 'beer-uploads');
fs.mkdirSync(uploadDir, { recursive: true });

const upload = multer({
  dest: uploadDir,
  limits: { fileSize: 10 * 1024 * 1024 },
});

const searchLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  message: 'Too many requests — try again in a minute',
});

// GET /api/beers/popular
router.get('/beers/popular', async (_req: Request, res: Response) => {
  console.log('[Route] GET /api/beers/popular - Request received');
  const startTime = Date.now();
  const result = await container.resolve(beersUseCases.GetPopularBeersUseCase).execute();
  console.log(`[Route] GET /api/beers/popular - Completed in ${Date.now() - startTime}ms, returned ${result.results.length} beers`);
  res.status(200).json(result);
});

// POST /api/beers/search
router.post(
  '/beers/search',
  searchLimiter,
  verifyMiddleware.optionalAuth,
  async (req: Request, res: Response, next: NextFunction) => {
    const quota = await checkCatalogAccess(req, true);
    if (denyExhausted(res, quota)) return;
    res.locals.catalogQuota = quota;
    next();
  },
  upload.single('image'),
  async (req: Request, res: Response) => {
    console.log('[Route] POST /api/beers/search - Request received', {
      hasImage: !!req.file,
      beers: req.body.beers,
      userId: req.userId,
    });
    const startTime = Date.now();
    const result = await container
      .resolve(beersUseCases.SearchBeersUseCase)
      .execute(req.body.beers, req.file, req.userId);
    console.log(`[Route] POST /api/beers/search - Completed in ${Date.now() - startTime}ms`, {
      source: result.source,
      beerCount: result.results.length,
    });
    res.status(200).json({ ...result, quota: res.locals.catalogQuota });
  },
);

// POST /api/beers/search-from-url
router.post(
  '/beers/search-from-url',
  searchLimiter,
  verifyMiddleware.optionalAuth,
  (_req: Request, res: Response) => {
    res.status(410).json({
      error: 'URL-based beer search is disabled until destination access can be safely restricted.',
      code: 'URL_SEARCH_DISABLED',
    });
  },
);

export default router;
