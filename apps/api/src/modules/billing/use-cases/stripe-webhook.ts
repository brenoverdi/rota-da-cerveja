import Stripe from 'stripe';
import { AppError } from '../../../middlewares/error.middleware';
import { sandboxEvent, stripeKeyMode } from '../../../services/billing/stripe';
import { recordStripeWebhook } from '../../../services/db/billing/stripe-webhooks.db';

function receiptDetails(event: Stripe.Event) {
  switch (event.type) {
  case 'checkout.session.completed': {
    const session = event.data.object;
    if (session.object === 'checkout.session' && session.mode === 'subscription') {
      return { customer: session.customer, status: session.payment_status, cancelAtPeriodEnd: null };
    }
    return;
  }
  case 'customer.subscription.created':
  case 'customer.subscription.updated':
  case 'customer.subscription.deleted': {
    const subscription = event.data.object;
    if (subscription.object === 'subscription') {
      return { customer: subscription.customer, status: subscription.status, cancelAtPeriodEnd: subscription.cancel_at_period_end };
    }
    return;
  }
  case 'invoice.paid':
  case 'invoice.payment_failed': {
    const invoice = event.data.object;
    if (invoice.object === 'invoice' && invoice.billing_reason?.startsWith('subscription')) {
      return { customer: invoice.customer, status: invoice.status, cancelAtPeriodEnd: null };
    }
    return;
  }
  }
}

export async function acceptStripeWebhook(body: unknown, signature?: string) {
  const apiKey = process.env.ROTA_STRIPE_SECRET_KEY;
  const webhookSecret = process.env.ROTA_STRIPE_WEBHOOK_SECRET;
  const mode = stripeKeyMode(apiKey);
  if (!apiKey || !mode || !webhookSecret?.startsWith('whsec_') || webhookSecret.length <= 6) {
    throw new AppError(503, 'A recepção de webhooks do Stripe ainda não está configurada.');
  }
  if (!Buffer.isBuffer(body) || !signature) throw new AppError(400, 'Entrega do Stripe inválida.');

  let event: Stripe.Event;
  try {
    event = new Stripe(apiKey).webhooks.constructEvent(body, signature, webhookSecret);
  } catch {
    // Stripe library errors can include the signed payload. Return only a generic failure.
    throw new AppError(400, 'Assinatura ou payload do Stripe inválido.');
  }
  if (event.livemode !== (mode === 'live') || event.object !== 'event' ||
      !/^evt_[a-zA-Z0-9_]{1,250}$/.test(event.id) || !Number.isSafeInteger(event.created) || event.created <= 0 ||
      !event.data?.object) {
    throw new AppError(400, 'Evento incompatível com esta integração.');
  }

  if (mode === 'test' && receiptDetails(event)) {
    const original = await sandboxEvent(apiKey, event.id);
    if (original.id !== event.id || original.livemode !== false || original.type !== event.type ||
        original.object !== 'event' || !original.data?.object) {
      throw new AppError(400, 'Evento divergente no sandbox.');
    }
    // Dados do cliente e da assinatura sempre vêm da API autenticada no sandbox.
    event = original;
  }
  const details = receiptDetails(event);
  const customerId = typeof details?.customer === 'string' ? details.customer : details?.customer?.id;
  if (!details || !customerId || !/^cus_[a-zA-Z0-9]{1,251}$/.test(customerId)) return;

  // Provider delivery order does not control Premium. Access still reads the current Stripe subscription.
  await recordStripeWebhook(customerId, {
    id: event.id, type: event.type, livemode: event.livemode, status: details.status ?? null,
    cancelAtPeriodEnd: details.cancelAtPeriodEnd ?? null, occurredAt: new Date(event.created * 1000),
  });
}
