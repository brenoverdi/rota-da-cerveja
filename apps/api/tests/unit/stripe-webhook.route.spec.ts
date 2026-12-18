import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import express from 'express';
import 'express-async-errors';
import Stripe from 'stripe';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sandboxEvent } from '../../src/services/billing/stripe';
import billingRouter from '../../src/modules/billing/routes';
import { errorMiddleware } from '../../src/middlewares/error.middleware';
import { recordStripeWebhook } from '../../src/services/db/billing/stripe-webhooks.db';

vi.mock('../../src/services/db/billing/stripe-webhooks.db', () => ({
  recordStripeWebhook: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('../../src/services/billing/stripe', async importOriginal => ({
  ...await importOriginal<typeof import('../../src/services/billing/stripe')>(),
  sandboxEvent: vi.fn(),
}));

const secret = 'whsec_local_webhook_fixture';
const stripe = new Stripe('sk_test_fixture');
const checkout = { object: 'checkout.session', mode: 'subscription', customer: 'cus_fixture78', payment_status: 'paid' };
const subscription = { object: 'subscription', customer: 'cus_fixture78', status: 'active', cancel_at_period_end: true };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('ROTA_STRIPE_SECRET_KEY', 'sk_test_fixture');
  vi.stubEnv('ROTA_STRIPE_WEBHOOK_SECRET', secret);
});
afterEach(() => vi.unstubAllEnvs());

function event(type: string, data: object, livemode = false) {
  return JSON.stringify({ id: 'evt_webhook_fixture', object: 'event', created: 1_798_000_000, type, livemode, data: { object: data } }, null, 2);
}

async function deliver(body: string, includeSignature = true, signedBody = body, timestamp?: number) {
  const app = express();
  app.use('/api', billingRouter);
  app.use(express.json());
  app.use(errorMiddleware);
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const authorization = includeSignature
      ? { 'Stripe-Signature': stripe.webhooks.generateTestHeaderString({ payload: signedBody, secret, timestamp }) }
      : {};
    const response = await fetch('http://127.0.0.1:' + (server.address() as AddressInfo).port + '/api/billing/stripe/webhook', {
      method: 'POST', headers: { 'Content-Type': 'application/json', ...authorization }, body,
    });
    await response.arrayBuffer();
    return response.status;
  } finally {
    server.close();
    server.closeAllConnections();
  }
}

describe('Stripe webhook route', () => {
  it.each([
    ['checkout.session.completed', checkout, 'paid', null],
    ['customer.subscription.updated', subscription, 'active', true],
    ['customer.subscription.deleted', { ...subscription, status: 'canceled', cancel_at_period_end: false }, 'canceled', false],
    ['invoice.paid', { object: 'invoice', customer: 'cus_fixture78', billing_reason: 'subscription_cycle', status: 'paid' }, 'paid', null],
    ['invoice.payment_failed', { object: 'invoice', customer: 'cus_fixture78', billing_reason: 'subscription_cycle', status: 'open' }, 'open', null],
  ])('receives a signed %s event and records only operational fields', async (type, data, status, cancelAtPeriodEnd) => {
    vi.mocked(sandboxEvent).mockResolvedValueOnce(JSON.parse(event(type, data)));
    expect(await deliver(event(type, data))).toBe(204);
    expect(recordStripeWebhook).toHaveBeenCalledExactlyOnceWith('cus_fixture78', {
      id: 'evt_webhook_fixture', type, status, cancelAtPeriodEnd, livemode: false, occurredAt: new Date(1_798_000_000_000),
    });
  });

  it('checks the sandbox event before writing and ignores unconfirmed fields', async () => {
    const body = event('checkout.session.completed', checkout);
    vi.mocked(sandboxEvent).mockResolvedValueOnce(JSON.parse(event('invoice.paid', {})));
    expect(await deliver(body)).toBe(400);
    expect(recordStripeWebhook).not.toHaveBeenCalled();
    vi.mocked(sandboxEvent).mockResolvedValueOnce(JSON.parse(body));
    expect(await deliver(event('checkout.session.completed', { ...checkout, payment_status: 'unpaid' }))).toBe(204);
    expect(recordStripeWebhook).toHaveBeenCalledWith('cus_fixture78', expect.objectContaining({ status: 'paid' }));
  });

  it('rejects missing, modified, expired or out-of-mode deliveries before recording them', async () => {
    const body = event('checkout.session.completed', checkout);
    expect(await deliver(body, false)).toBe(400);
    expect(await deliver(body + ' ', true, body)).toBe(400);
    expect(await deliver(body, true, body, Math.floor(Date.now() / 1000) - 600)).toBe(400);
    expect(await deliver(event('checkout.session.completed', checkout, true))).toBe(400);
    expect(recordStripeWebhook).not.toHaveBeenCalled();
  });

  it('acknowledges unrelated payments and fails closed before configuration', async () => {
    expect(await deliver(event('checkout.session.completed', { ...checkout, mode: 'payment' }))).toBe(204);
    expect(await deliver(event('invoice.paid', {
      object: 'invoice', customer: 'cus_fixture78', billing_reason: 'manual', status: 'paid',
    }))).toBe(204);
    vi.stubEnv('ROTA_STRIPE_WEBHOOK_SECRET', '');
    expect(await deliver(event('checkout.session.completed', checkout))).toBe(503);
    expect(recordStripeWebhook).not.toHaveBeenCalled();
  });
});
