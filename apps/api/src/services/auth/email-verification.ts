import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../../middlewares/error.middleware';

function secret(label: string) {
  const key = process.env.JWT_ACCESS_SECRET;
  if (!key || key.length < 32) throw new AppError(503, 'A verificação de e-mail está temporariamente indisponível.');
  return createHmac('sha256', key).update(label).digest();
}

export function issueEmailTicket(userId: number) {
  // A distinct signing key and audience keep pending registration tickets out of authenticated routes.
  return jwt.sign({ sub: String(userId) }, secret('rota/email-ticket'), {
    audience: 'rota-email-verification', expiresIn: '1h', algorithm: 'HS256',
  });
}

export function emailTicketUser(ticket: string) {
  const key = secret('rota/email-ticket');
  try {
    const data = jwt.verify(ticket, key, { audience: 'rota-email-verification', algorithms: ['HS256'] });
    const id = typeof data === 'object' ? Number(data.sub) : NaN;
    if (Number.isSafeInteger(id) && id > 0) return id;
  } catch {
    // Both expired and malformed tickets can be recovered by signing in with the password again.
  }
  throw new AppError(401, 'Sua sessão de verificação venceu. Entre com sua senha para continuar.');
}

export const generateEmailCode = () => String(randomInt(1_000_000)).padStart(6, '0');
export const emailCodeHash = (userId: number, code: string) =>
  createHmac('sha256', secret('rota/email-code')).update(userId + ':' + code).digest('hex');

export function codesMatch(a: string, b: string) {
  const expected = Buffer.from(a);
  const provided = Buffer.from(b);
  return expected.length === provided.length && timingSafeEqual(expected, provided);
}
