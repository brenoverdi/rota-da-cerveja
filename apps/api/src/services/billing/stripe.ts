import type Stripe from 'stripe';
import { AppError } from '../../middlewares/error.middleware';

type StripePrice = {
  active: boolean; livemode: boolean; currency: string; unit_amount: number | null;
  recurring: { interval: string; interval_count: number } | null;
};
type CheckoutSession = {
  currency: string | null;
  adaptive_pricing?: { enabled: boolean } | null;
  mode: string; livemode: boolean; url: string | null;
  line_items?: { data: { price: { id: string } | null; quantity: number | null }[]; has_more: boolean };
};
type StripeSubscription = { status: string; items: { data: { price: { id: string } }[] } };
type StripePage<T> = { data: (T & { id: string })[]; has_more: boolean };
const managedStatuses = new Set(['active', 'trialing', 'past_due', 'unpaid', 'incomplete', 'paused']);

export function stripeKeyMode(key?: string) {
  return /^(sk|rk)_(test|live)_/.exec(key ?? '')?.[2];
}

function config() {
  const { ROTA_STRIPE_SECRET_KEY: secret, ROTA_STRIPE_PRICE_ID: price, ROTA_PUBLIC_URL, ROTA_STRIPE_RETURN_URL, JWT_ACCESS_SECRET: auth } = process.env;
  const base = ROTA_STRIPE_RETURN_URL || ROTA_PUBLIC_URL;
  const mode = stripeKeyMode(secret);
  if (!secret || !mode || !price?.startsWith('price_') || !base || !auth || auth.length < 32) return;
  const testMode = mode === 'test';
  try {
    const url = new URL(base);
    if (url.username || url.password) return;
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (loopback ? !testMode || !['http:', 'https:'].includes(url.protocol) : url.protocol !== 'https:') return;
    return { secret, price, origin: url.origin, testMode };
  } catch {
    return;
  }
}

async function stripeRequest<T>(settings: { secret: string }, path: string, body?: URLSearchParams, idempotencyKey?: string) {
  try {
    const response = await fetch('https://api.stripe.com/v1/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + settings.secret,
        ...(body && { 'Content-Type': 'application/x-www-form-urlencoded' }),
        ...(idempotencyKey && { 'Idempotency-Key': idempotencyKey }),
      },
      body,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (response.ok) return await response.json() as T;
  } catch {
    // Stripe responses can contain identifying information. Forward a generic service error.
  }
  throw new AppError(503, 'A cobrança está temporariamente indisponível.');
}

const requiredConfig = () => {
  const settings = config();
  if (!settings) throw new AppError(503, 'A assinatura ainda não está disponível.');
  return settings;
};

export async function stripePlan() {
  const settings = config();
  if (!settings) return null;
  const price = await stripeRequest<StripePrice>(settings, 'prices/' + encodeURIComponent(settings.price));
  if ((!settings.testMode && price.unit_amount !== 799) || price.livemode !== !settings.testMode || !price.active || price.currency !== 'brl' ||
      price.recurring?.interval !== 'month' || price.recurring.interval_count !== 1 ||
      !price.unit_amount || !Number.isSafeInteger(price.unit_amount) || price.unit_amount <= 0) return null;
  return { amount: price.unit_amount, currency: 'BRL', interval: 'month', testMode: settings.testMode };
}

async function hasSubscription(customerId: string, activeOnly: boolean) {
  const settings = config();
  if (!settings) return false;
  const params = new URLSearchParams({ customer: customerId, status: activeOnly ? 'active' : 'all', limit: '100' });
  do {
    const page = await stripeRequest<StripePage<StripeSubscription>>(settings, 'subscriptions?' + params);
    if (page.data.some(subscription => (activeOnly || managedStatuses.has(subscription.status)) &&
        subscription.items.data.some(item => item.price.id === settings.price))) return true;
    if (!page.has_more || !page.data.length) return false;
    params.set('starting_after', page.data[page.data.length - 1].id);
  } while (true);
}

export const stripeHasPremium = (customerId: string) => hasSubscription(customerId, true);

export async function createStripeCustomer(userId: number) {
  const settings = requiredConfig();
  const customer = await stripeRequest<{ id: string }>(settings, 'customers', new URLSearchParams({
    'metadata[rota_user_id]': String(userId),
  }), `rota-customer-${new URL(settings.origin).host}-${userId}`);
  return customer.id;
}

// A sessão antiga pode ter sido convertida mesmo quando o preço original é em reais.
function fixedBrl(session: CheckoutSession) {
  return session.currency === 'brl' && session.adaptive_pricing?.enabled === false;
}

export async function createStripeCheckout(customerId: string) {
  const settings = requiredConfig();
  if (!await stripePlan()) throw new AppError(503, 'O preço da assinatura ainda não está disponível.');
  if (await hasSubscription(customerId, false)) throw new AppError(409, 'Já existe uma assinatura para sua conta. Use o portal para gerenciá-la.');
  const open = await stripeRequest<StripePage<CheckoutSession>>(settings, 'checkout/sessions?' +
    new URLSearchParams({ customer: customerId, status: 'open', limit: '10', 'expand[]': 'data.line_items' }));
  // A checkout opened before a price change can still be payable. Only resume a session for this plan.
  const pending = open.data.find(session => fixedBrl(session) && session.mode === 'subscription' && session.url &&
    session.livemode === !settings.testMode && session.line_items?.has_more === false &&
    session.line_items.data.length === 1 && session.line_items.data[0].price?.id === settings.price &&
    session.line_items.data[0].quantity === 1);
  if (pending?.url) return pending.url;
  const session = await stripeRequest<CheckoutSession>(settings, 'checkout/sessions', new URLSearchParams({
    mode: 'subscription',
    currency: 'brl',
    locale: 'pt-BR',
    'adaptive_pricing[enabled]': 'false',
    customer: customerId,
    'line_items[0][price]': settings.price,
    'line_items[0][quantity]': '1',
    success_url: settings.origin + '/premium?payment=returned',
    cancel_url: settings.origin + '/premium',
  }), `rota-checkout-brl-v1-${customerId}-${settings.price}-${Math.floor(Date.now() / 300_000)}`);
  if (!session.url || !fixedBrl(session) || session.livemode !== !settings.testMode) throw new AppError(503, 'O checkout está temporariamente indisponível.');
  return session.url;
}

export async function createStripePortal(customerId: string) {
  const settings = requiredConfig();
  const session = await stripeRequest<{ url: string }>(settings, 'billing_portal/sessions', new URLSearchParams({
    customer: customerId,
    return_url: settings.origin + '/premium',
  }));
  return session.url;
}

// A chave de assinatura da CLI persiste entre execuções. Confira o evento na própria conta de teste.
export async function sandboxEvent(secret: string, id: string) {
  if (stripeKeyMode(secret) !== 'test' || !/^evt_[a-zA-Z0-9_]{1,250}$/.test(id)) {
    throw new AppError(400, 'Evento de teste inválido.');
  }
  return stripeRequest<Stripe.Event>({ secret }, 'events/' + id);
}
