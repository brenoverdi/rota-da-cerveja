import { injectable } from 'tsyringe';
import crypto from 'crypto';
import { AppError } from '../../../middlewares/error.middleware';
import * as authDb from '../../../services/db/auth/auth.db';
import { verifyRefreshToken, signAccessToken, signRefreshToken, refreshTTLms } from '../../../services/auth/jwt.service';
import { RefreshSchema, RefreshResponse } from '../auth.model';

@injectable()
export class RefreshUseCase {
  public async execute(body: unknown): Promise<RefreshResponse & { refreshToken: string }> {
    const { refreshToken } = RefreshSchema.parse(body);

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new AppError(401, 'Invalid or expired refresh token');
    }

    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const stored = await authDb.findActiveRefreshToken(tokenHash);
    if (!stored) throw new AppError(401, 'Refresh token revoked or not found');

    const user = await authDb.findUserById(payload.sub);
    if (!user || user.suspendedAt || (payload.ver ?? 0) !== user.authVersion) {
      throw new AppError(401, 'Sessão encerrada. Entre novamente.');
    }

    // Rotate: revoke old, issue new
    await authDb.revokeRefreshToken(stored.id);

    const newAccessToken = signAccessToken({ sub: user.id, email: user.email, username: user.username, ver: user.authVersion });
    const jti = crypto.randomUUID();
    const newRefreshToken = signRefreshToken({ sub: user.id, jti, ver: user.authVersion });
    const newHash = crypto.createHash('sha256').update(newRefreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + refreshTTLms());
    await authDb.createRefreshToken(user.id, newHash, expiresAt);


    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }
}
