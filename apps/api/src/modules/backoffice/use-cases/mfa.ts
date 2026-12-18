import bcrypt from 'bcryptjs';
import { AppError } from '../../../middlewares/error.middleware';
import { findFactor, storePendingFactor, reserveTotpAttempt, consumeTotp } from '../../../services/db/auth/backoffice-mfa.db';
import { findUserByEmail } from '../../../services/db/auth/auth.db';
import { decryptTotp, encryptTotp, hasAdminProof, issueAdminProof, newTotpSecret, verifyTotp } from '../../../services/auth/backoffice-totp';

export async function adminMfaStatus(userId: number, proof: string, authorization: string) {
  const factor = await findFactor(userId);
  if (!factor || factor.enrollUntil !== null) return { enrolled: false, verified: false };
  return { enrolled: true, verified: hasAdminProof(proof, authorization, factor.secret, Date.now()) };
}

export async function beginAdminMfa(userId: number, email: string, password: string) {
  const user = await findUserByEmail(email);
  if (!user?.password || user.id !== userId || !await bcrypt.compare(password, user.password)) {
    throw new AppError(403, 'Senha da conta incorreta ou indisponível.');
  }
  const { bytes, seed } = newTotpSecret();
  if (!await storePendingFactor(userId, encryptTotp(userId, bytes), new Date())) {
    throw new AppError(409, 'O segundo fator já está cadastrado.');
  }
  return { seed, account: 'Rota da Cerveja:' + user.email };
}

export async function confirmAdminMfa(userId: number, code: string, authorization: string) {
  const now = new Date();
  const factor = await findFactor(userId);
  if (!factor || (factor.enrollUntil && factor.enrollUntil <= now)) {
    throw new AppError(409, 'Inicie novamente o cadastro do autenticador.');
  }
  if (!await reserveTotpAttempt(userId, now)) {
    throw new AppError(429, 'Muitas tentativas. Aguarde até cinco minutos.');
  }
  const step = verifyTotp(decryptTotp(userId, factor.secret), code, now.getTime());
  if (step === undefined || !await consumeTotp(userId, factor.secret, step, now)) {
    throw new AppError(403, 'Código inválido ou usado. Tente o próximo código.');
  }
  return { proof: issueAdminProof(authorization, factor.secret, now.getTime()) };
}
