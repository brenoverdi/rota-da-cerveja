import { injectable } from 'tsyringe';
import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { AppError } from '../../../middlewares/error.middleware';
import * as authDb from '../../../services/db/auth/auth.db';
import { signAccessToken, signRefreshToken, refreshTTLms } from '../../../services/auth/jwt.service';
import { GoogleSchema, LoginResponse } from '../auth.model';

const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const slugifyUsername = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .slice(0, 45);

@injectable()
export class GoogleAuthUseCase {
  public async execute(body: unknown): Promise<LoginResponse> {
    const { idToken } = GoogleSchema.parse(body);

    const audience = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!audience) throw new AppError(503, 'Login com Google indisponível.');
    const ticket = await client.verifyIdToken({
      idToken,
      audience,
    });

    const googlePayload = ticket.getPayload();
    if (!googlePayload?.email || !googlePayload?.sub || googlePayload.email_verified !== true) {
      throw new AppError(400, 'Invalid Google token payload');
    }

    const { sub: googleId, email, name } = googlePayload;
    const normalizedEmail = email.toLowerCase();

    // 1. Find by googleId
    let user = await authDb.findUserByGoogleId(googleId);

    if (!user) {
      // 2. Find by email (link if already registered)
      user = await authDb.findUserByEmail(normalizedEmail) ?? null;

      if (user) {
        if (user.suspendedAt) throw new AppError(403, 'Conta suspensa.');
        // Linking Google must never activate a password from an unverified registration.
        if (!user.emailVerified) throw new AppError(409, 'Confirme o e-mail do cadastro antes de vincular o Google.');
        if (user.googleId || (!normalizedEmail.endsWith('@gmail.com') && !googlePayload.hd)) {
          throw new AppError(409, 'Entre com o método que você já usa nesta conta.');
        }
        const linked = await authDb.updateUserGoogleId(user.id, googleId);
        if (!linked.count) throw new AppError(409, 'Entre com o método que você já usa nesta conta.');
      } else {
        // 3. Create new user
        const base = slugifyUsername(name ?? normalizedEmail.split('@')[0]);
        let username = base;
        // ensure uniqueness by appending a random suffix if needed
        const existing = await authDb.findUserByEmail(normalizedEmail);
        if (existing) {
          username = `${base}_${crypto.randomBytes(3).toString('hex')}`;
        }

        user = await authDb.createUser({
          username,
          email: normalizedEmail,
          googleId,
          emailVerified: true,
        });
      }
    }

    if (user.suspendedAt) throw new AppError(403, 'Conta suspensa.');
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
