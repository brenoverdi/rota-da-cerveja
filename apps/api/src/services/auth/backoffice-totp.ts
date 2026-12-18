import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AppError } from '../../middlewares/error.middleware';

const base32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const proofLifetime = 15 * 60_000;

function key(purpose: 'encryption' | 'proof') {
  const configured = process.env.ROTA_BACKOFFICE_MFA_KEY;
  if (!configured || !/^[0-9a-f]{64}$/i.test(configured)) {
    throw new AppError(503, 'Segundo fator do backoffice indisponível.');
  }
  return createHmac('sha256', Buffer.from(configured, 'hex')).update('rota-admin-v1/' + purpose).digest();
}

export function newTotpSecret() {
  const bytes = randomBytes(20);
  let bits = 0;
  let value = 0;
  let seed = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      seed += base32[(value >>> bits) & 31];
    }
  }
  return { bytes, seed };
}

export function encryptTotp(userId: number, bytes: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key('encryption'), iv);
  cipher.setAAD(Buffer.from(String(userId)));
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

export function decryptTotp(userId: number, encrypted: string) {
  const bytes = Buffer.from(encrypted, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key('encryption'), bytes.subarray(0, 12));
  decipher.setAAD(Buffer.from(String(userId)));
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
}

export function verifyTotp(secret: Buffer, code: string, now: number) {
  const current = Math.floor(now / 30_000);
  for (const step of [current, current - 1, current + 1]) {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(step));
    const hash = createHmac('sha1', secret).update(counter).digest();
    const offset = hash[hash.length - 1] & 15;
    const value = (hash.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
    const expected = Buffer.from(String(value).padStart(6, '0'));
    if (timingSafeEqual(expected, Buffer.from(code))) return step;
  }
}

function signature(authorization: string, expiresAt: number, factor: string) {
  return createHmac('sha256', key('proof')).update(JSON.stringify([authorization, expiresAt, factor])).digest();
}

export function issueAdminProof(authorization: string, factor: string, now: number) {
  const expiresAt = now + proofLifetime;
  return expiresAt + '.' + signature(authorization, expiresAt, factor).toString('base64url');
}

export function hasAdminProof(proof: string, authorization: string, factor: string, now: number) {
  const match = /^(\d{13})\.([A-Za-z0-9_-]{43})$/.exec(proof);
  if (!match) return false;
  const expiresAt = Number(match[1]);
  return expiresAt > now && expiresAt <= now + proofLifetime &&
    timingSafeEqual(signature(authorization, expiresAt, factor), Buffer.from(match[2], 'base64url'));
}
