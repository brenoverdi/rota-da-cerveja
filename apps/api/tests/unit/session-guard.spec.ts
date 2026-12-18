import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signAccessToken, signRefreshToken, verifyAccessToken, verifyRefreshToken } from '../../src/services/auth/jwt.service';

const account = { sub: 8, username: 'test', email: 'test@example.com' };

describe('session signing keys', () => {
  beforeEach(() => {
    vi.stubEnv('JWT_ACCESS_SECRET', 'a'.repeat(48));
    vi.stubEnv('JWT_REFRESH_SECRET', 'b'.repeat(48));
  });
  afterEach(() => { vi.unstubAllEnvs(); });

  it('separates access and refresh tokens', () => {
    const access = signAccessToken(account);
    const refresh = signRefreshToken({ sub: 8, jti: 'local' });
    expect(verifyAccessToken(access).sub).toBe(8);
    expect(verifyRefreshToken(refresh).jti).toBe('local');
    expect(() => verifyAccessToken(refresh)).toThrow();
    expect(() => verifyRefreshToken(access)).toThrow();
  });

  it.each(['', 'short', 'b'.repeat(48), ' '.repeat(48)])('fails closed with an invalid access secret', value => {
    const access = signAccessToken(account);
    vi.stubEnv('JWT_ACCESS_SECRET', value);
    expect(() => signAccessToken(account)).toThrow();
    expect(() => verifyAccessToken(access)).toThrow();
    expect(() => signRefreshToken({ sub: 8, jti: 'local' })).toThrow();
  });
});
