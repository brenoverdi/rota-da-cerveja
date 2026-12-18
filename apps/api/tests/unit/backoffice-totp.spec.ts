import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decryptTotp, encryptTotp, hasAdminProof, issueAdminProof, verifyTotp } from '../../src/services/auth/backoffice-totp';

describe('backoffice second factor', () => {
  beforeEach(() => {
    vi.stubEnv('ROTA_BACKOFFICE_MFA_KEY', 'a4'.repeat(32));
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('checks the RFC 6238 SHA1 vector reduced to six digits', () => {
    const secret = Buffer.from('12345678901234567890');
    expect(verifyTotp(secret, '287082', 59_000)).toBe(1);
    expect(verifyTotp(secret, '287082', 92_000)).toBeUndefined();
  });

  it('binds the encrypted secret to the account', () => {
    const secret = Buffer.from('12345678901234567890');
    const encrypted = encryptTotp(10, secret);
    expect(decryptTotp(10, encrypted)).toEqual(secret);
    expect(() => decryptTotp(11, encrypted)).toThrow();
  });

  it('rejects expired proof and proof copied from another access token or factor', () => {
    const now = 1_798_000_000_000;
    const proof = issueAdminProof('Bearer one', 'factor one', now);
    expect(hasAdminProof(proof, 'Bearer one', 'factor one', now)).toBe(true);
    expect(hasAdminProof(proof, 'Bearer two', 'factor one', now)).toBe(false);
    expect(hasAdminProof(proof, 'Bearer one', 'factor two', now)).toBe(false);
    expect(hasAdminProof(proof, 'Bearer one', 'factor one', now + 15 * 60_000)).toBe(false);
  });
});
