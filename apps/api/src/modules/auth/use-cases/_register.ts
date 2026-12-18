import { injectable } from 'tsyringe';
import bcrypt from 'bcryptjs';
import { AppError } from '../../../middlewares/error.middleware';
import * as authDb from '../../../services/db/auth/auth.db';
import { RegisterSchema, RegisterResponse } from '../auth.model';
import { pendingEmailConfirmation } from './email-confirmation';

@injectable()
export class RegisterUseCase {
  public async execute(body: unknown): Promise<RegisterResponse> {
    const { username, email, password, dateOfBirth, gender, country, bio, favoriteStyles } = RegisterSchema.parse(body);
    const existing = await authDb.findUserByEmail(email);
    if (existing) throw new AppError(409, 'Já existe uma conta para este e-mail. Entre com sua senha para continuar.');

    const hashed = await bcrypt.hash(password, 12);
    const user = await authDb.createUser({
      username, email, password: hashed, emailVerified: false,
      dateOfBirth: dateOfBirth ?? null,
      gender: gender ?? null,
      country: country ?? null,
      bio: bio ?? null,
      favoriteStyles: favoriteStyles ?? [],
    });
    return pendingEmailConfirmation(user);
  }
}
