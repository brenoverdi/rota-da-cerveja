import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type AccessPayload } from '../services/auth/jwt.service';
import { findSessionAccount } from '../services/db/auth/auth.db';
import { AppError } from './error.middleware';

// Extend Express Request
declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: number;
      userEmail?: string;
      userUsername?: string;
    }
  }
}

async function activeSession(req: Request): Promise<AccessPayload | undefined> {
  const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
  if (!match) return;
  let payload: AccessPayload;
  try {
    payload = verifyAccessToken(match[1]);
  } catch {
    return;
  }
  if (!Number.isSafeInteger(payload.sub) || payload.sub < 1) return;
  // Always read the current version so suspensions take effect across API instances.
  const account = await findSessionAccount(payload.sub);
  if (!account || account.suspendedAt || account.authVersion !== (payload.ver ?? 0)) return;
  return payload;
}

function applySession(req: Request, payload: AccessPayload) {
  req.userId = payload.sub;
  req.userEmail = payload.email;
  req.userUsername = payload.username;
}

export const verifyToken = async (req: Request, _res: Response, next: NextFunction) => {
  const payload = await activeSession(req);
  if (!payload) throw new AppError(401, 'Sessão inválida ou expirada.');
  applySession(req, payload);
  next();
};

export const optionalToken = async (req: Request, _res: Response, next: NextFunction) => {
  const payload = await activeSession(req);
  if (payload) applySession(req, payload);
  next();
};

export default {
  verifyAuth: [verifyToken],
  optionalAuth: [optionalToken],
};
