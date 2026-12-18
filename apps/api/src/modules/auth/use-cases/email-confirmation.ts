import { AppError } from '../../../middlewares/error.middleware';
import { emailCodeHash, emailTicketUser, generateEmailCode, issueEmailTicket } from '../../../services/auth/email-verification';
import { cancelEmailVerification, issueEmailVerification } from '../../../services/db/auth/auth.db';
import { sendOtpEmail } from '../../../services/email/email.service';
import { ResendEmailSchema } from '../auth.model';

async function deliverCode(userId: number) {
  const code = generateEmailCode();
  const verification = await issueEmailVerification(userId, emailCodeHash(userId, code));
  if (!verification) throw new AppError(429, 'Aguarde antes de solicitar outro código. São permitidos até cinco envios por hora.');
  try {
    await sendOtpEmail(verification.email, code);
  } catch {
    await cancelEmailVerification(verification.id);
    throw new AppError(503, 'Não foi possível enviar o código. Tente reenviar em um minuto.');
  }
}

export async function pendingEmailConfirmation(user: { id: number; email: string }) {
  const ticket = issueEmailTicket(user.id);
  let sent = false;
  try {
    await deliverCode(user.id);
    sent = true;
  } catch (issue) {
    if (!(issue instanceof AppError) || ![429, 503].includes(issue.status)) throw issue;
  }
  return { verification: { ticket, email: user.email, sent } };
}

export async function resendEmailConfirmation(body: unknown) {
  const { ticket } = ResendEmailSchema.parse(body);
  await deliverCode(emailTicketUser(ticket));
  return { sent: true };
}
