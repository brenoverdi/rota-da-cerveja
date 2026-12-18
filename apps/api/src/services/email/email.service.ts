import { Resend } from 'resend';

export async function sendOtpEmail(to: string, code: string) {
  const subject = 'Confirme seu e-mail na Rota da Cerveja';
  const text = 'Seu código de confirmação é ' + code + '. Ele vence em 10 minutos. Se você não criou uma conta, ignore esta mensagem.';
  const { RESEND_API_KEY, EMAIL_FROM, ROTA_MAILPIT_URL } = process.env;

  if (process.env.NODE_ENV !== 'production' && ROTA_MAILPIT_URL) {
    const url = new URL(ROTA_MAILPIT_URL);
    if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1') throw new Error('O Mailpit precisa estar no laboratório local.');
    const result = await fetch(new URL('/api/v1/send', url), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify({ From: { Email: 'conta@rota.test', Name: 'Rota da Cerveja' }, To: [{ Email: to }], Subject: subject, Text: text }),
    });
    if (result.ok) return;
  } else if (RESEND_API_KEY && EMAIL_FROM) {
    const { error } = await new Resend(RESEND_API_KEY).emails.send({ from: EMAIL_FROM, to, subject, text });
    if (!error) return;
  }
  throw new Error('Não foi possível enviar o código de confirmação.');
}
