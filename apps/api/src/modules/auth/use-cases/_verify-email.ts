import { injectable } from 'tsyringe';
import crypto from 'crypto';
import { AppError } from '../../../middlewares/error.middleware';
import * as authDb from '../../../services/db/auth/auth.db';
import { signAccessToken, signRefreshToken, refreshTTLms } from '../../../services/auth/jwt.service';
import { VerifyEmailSchema, LoginResponse } from '../auth.model';
import { emailCodeHash, emailTicketUser } from '../../../services/auth/email-verification';

@injectable()
export class VerifyEmailUseCase {
  public async execute(body: unknown): Promise<LoginResponse> {
    const { ticket, code } = VerifyEmailSchema.parse(body);
    const userId = emailTicketUser(ticket);
    const user = await authDb.consumeEmailVerification(userId, emailCodeHash(userId, code));
    if (!user) throw new AppError(400, 'Código inválido, expirado ou já usado. Se precisar, solicite um novo.');

    // Issue tokens
    const accessToken = signAccessToken({ sub: user.id, email: user.email, username: user.username, ver: user.authVersion });
    const jti = crypto.randomUUID();
    const refreshToken = signRefreshToken({ sub: user.id, jti, ver: user.authVersion });
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + refreshTTLms());
    await authDb.createRefreshToken(user.id, tokenHash, expiresAt);


    return {
      user: { id: user.id, username: user.username, email: user.email, emailVerified: true },
      accessToken,
      refreshToken,
    };
  }
}
