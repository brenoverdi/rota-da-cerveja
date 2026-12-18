import 'reflect-metadata';
import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import compression from 'compression';
import 'express-async-errors';

// ── Middlewares ───────────────────────────────────────────────────────────────
import { AppError, errorMiddleware } from './middlewares/error.middleware';
import { stripUntappdMetricsMiddleware } from './middlewares/strip-untappd-metrics.middleware';
import { getAllowedOrigins } from './config/cors-origins';

// ── Routes ────────────────────────────────────────────────────────────────────
import healthRouter from './modules/health/health.route';
import authRouter from './modules/auth/auth.route';
import beersRouter from './modules/beers/beers.route';
import usersRouter from './modules/users/users.route';
import listsRouter from './modules/lists/lists.route';
import festivalsRouter from './modules/festivals/festivals.route';
import beerOfTheDayRouter from './modules/beer-of-the-day/beer-of-the-day.route';
import breweriesRouter from './modules/breweries/breweries.route';
import activityRouter from './modules/activity/activity.route';
import shopsRouter from './modules/shops/shops.route';
import offersRouter from './modules/offers/offers.route';
import catalogRouter from './modules/catalog/catalog.route';
import backofficeRouter from './modules/backoffice/routes';
import billingRouter from './modules/billing/routes';
import seoRouter from './modules/seo/routes';

const api = express();

// Trust only the hosting proxy or addresses explicitly configured by the operator.
api.set('trust proxy', process.env.ROTA_TRUST_PROXY || (process.env.VERCEL === '1' ? 1 : false));

// ── Security & utility ────────────────────────────────────────────────────────
api.use(helmet());
api.use(compression());
// The backoffice search can contain personal data, so log only the path and timing.
const backofficeRequest = (req: express.Request) => /^\/api\/(admin|auth|users)(?:\/|$)/i.test(req.path);
morgan.token('backoffice-path', (req: express.Request) => req.path);
api.use(morgan('dev', { skip: backofficeRequest }));
api.use(morgan(':method :backoffice-path :status :response-time ms', { skip: req => !backofficeRequest(req) }));
api.use(stripUntappdMetricsMiddleware);

// ── CORS ──────────────────────────────────────────────────────────────────────
// FRONTEND_URL can be comma-separated for multiple origins:
//   https://beer-search-application.vercel.app,http://localhost:5173
const allowedOrigins = getAllowedOrigins();

api.use(
  cors({
    origin: (origin, callback) => {
      // allow server-to-server requests (no origin) and whitelisted origins
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new AppError(403, 'Origem não permitida.'));
      }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Backoffice-MFA'],
  }),
);

const base = '/api';
// The Stripe verifier needs the exact signed bytes before the global JSON parser.
api.use(base, billingRouter);

// As rotas administrativas só aceitam pequenos comandos JSON. O corpo só é lido após autenticar.
api.use(base + '/admin', backofficeRouter);

// ── Body parsing ──────────────────────────────────────────────────────────────
api.use(express.json({ limit: '10mb' }));
api.use(express.urlencoded({ extended: true }));

// ── API routes ────────────────────────────────────────────────────────────────
api.use(base, healthRouter);
api.use(base, authRouter);
api.use(base, beersRouter);
api.use(base, usersRouter);
api.use(base, listsRouter);
api.use(`${base}/festivals`, festivalsRouter);
api.use(`${base}/beer-of-the-day`, beerOfTheDayRouter);
api.use(`${base}/breweries`, breweriesRouter);
api.use(base, activityRouter);
api.use(base, shopsRouter);
api.use(base, offersRouter);
api.use(base, catalogRouter);
api.use(seoRouter);

// ── 404 ───────────────────────────────────────────────────────────────────────
api.use((_req: Request, res: Response) => {
  res.status(404).json({ error: 'Route not found' });
});

// ── Global error handler ──────────────────────────────────────────────────────
api.use((err: unknown, req: Request, res: Response, next: NextFunction) =>
  errorMiddleware(err, req, res, next),
);

export default api;
