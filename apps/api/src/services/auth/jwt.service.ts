import jwt from 'jsonwebtoken';

import { AppError } from '../../middlewares/error.middleware';

const { JWT_ACCESS_TTL = '15m', JWT_REFRESH_TTL = '7d' } = process.env;

// Sem duas chaves independentes, nenhum token pode ser emitido ou aceito.
function sessionKey(kind: 'access' | 'refresh') {
  const { JWT_ACCESS_SECRET: access, JWT_REFRESH_SECRET: refresh } = process.env;
  if (!access || !refresh || access.trim().length < 32 || refresh.trim().length < 32 ||
      access.trim() === refresh.trim()) {
    throw new AppError(503, 'Autenticação indisponível. Verifique a configuração das sessões.');
  }
  return kind === 'access' ? access : refresh;
}

export interface AccessPayload {
  sub: number;
  ver?: number;
  email: string;
  username: string;
}

export interface RefreshPayload {
  sub: number;
  ver?: number;
  jti: string;          // token id — maps to DB row
}

export const signAccessToken = (payload: AccessPayload): string =>
  jwt.sign(payload, sessionKey('access'), { algorithm: 'HS256', expiresIn: JWT_ACCESS_TTL as jwt.SignOptions['expiresIn'] });

export const signRefreshToken = (payload: RefreshPayload): string =>
  jwt.sign(payload, sessionKey('refresh'), { algorithm: 'HS256', expiresIn: JWT_REFRESH_TTL as jwt.SignOptions['expiresIn'] });

export const verifyAccessToken = (token: string): AccessPayload =>
  jwt.verify(token, sessionKey('access'), { algorithms: ['HS256'] }) as unknown as AccessPayload;

export const verifyRefreshToken = (token: string): RefreshPayload =>
  jwt.verify(token, sessionKey('refresh'), { algorithms: ['HS256'] }) as unknown as RefreshPayload;

/** ms until expiry — used to store the refresh token in DB */
export const refreshTTLms = (): number => {
  const ttl = JWT_REFRESH_TTL;
  const unit = ttl.slice(-1);
  const val = Number(ttl.slice(0, -1));
  const multipliers: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return val * (multipliers[unit] ?? 86_400_000);
};
