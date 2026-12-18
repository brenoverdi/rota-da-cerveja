import { injectable } from 'tsyringe';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { AppError } from '../../../middlewares/error.middleware';
import * as authDb from '../../../services/db/auth/auth.db';
import { signAccessToken, signRefreshToken, refreshTTLms } from '../../../services/auth/jwt.service';
import { LoginSchema, LoginResponse, type PendingVerification } from '../auth.model';
import { pendingEmailConfirmation } from './email-confirmation';

@injectable()
export class LoginUseCase {
  public async execute(body: unknown): Promise<LoginResponse | PendingVerification> {
    const { email, password } = LoginSchema.parse(body);

    const user = await authDb.findUserByEmail(email);
    if (!user?.password) throw new AppError(401, 'E-mail ou senha incorretos.');
    const valid = await bcrypt.compare(password, user.password);
    if (!valid || user.suspendedAt) throw new AppError(401, 'E-mail ou senha incorretos.');
    if (!user.emailVerified) return pendingEmailConfirmation(user);

    const accessToken = signAccessToken({ sub: user.id, email: user.email, username: user.username, ver: user.authVersion });
    const jti = crypto.randomUUID();
    const refreshToken = signRefreshToken({ sub: user.id, jti, ver: user.authVersion });
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const expiresAt = new Date(Date.now() + refreshTTLms());
    await authDb.createRefreshToken(user.id, tokenHash, expiresAt);


    return {
      user: { id: user.id, username: user.username, email: user.email, emailVerified: user.emailVerified },
      accessToken,
      refreshToken,
    };
  }
}
