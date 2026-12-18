import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStripeCheckout, stripeHasPremium, stripePlan } from '../../src/services/billing/stripe';

const reply = (value: unknown) => Promise.resolve(Response.json(value));
const monthly = { active: true, livemode: false, currency: 'brl', unit_amount: 799, recurring: { interval: 'month', interval_count: 1 } };

beforeEach(() => {
  vi.stubEnv('ROTA_STRIPE_SECRET_KEY', 'sk_test_local_fixture');
  vi.stubEnv('ROTA_STRIPE_PRICE_ID', 'price_catalog_test');
  vi.stubEnv('ROTA_PUBLIC_URL', 'https://rota.example');
  vi.stubEnv('ROTA_STRIPE_RETURN_URL', '');
  vi.stubEnv('JWT_ACCESS_SECRET', 'a-long-test-only-signing-secret-not-for-production');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Rota Premium billing', () => {
  it('only treats an active subscription to the configured catalog price as Premium', async () => {
    const fetch = vi.fn()
      .mockImplementationOnce(() => reply({ data: [{ items: { data: [{ price: { id: 'price_unrelated' } }] } }], has_more: false }))
      .mockImplementationOnce(() => reply({ data: [{ items: { data: [{ price: { id: 'price_catalog_test' } }] } }], has_more: false }));
    vi.stubGlobal('fetch', fetch);
    await expect(stripeHasPremium('cus_test')).resolves.toBe(false);
    await expect(stripeHasPremium('cus_test')).resolves.toBe(true);
    expect(fetch.mock.calls[0][0]).toContain('/subscriptions?customer=cus_test&status=active');
  });

  it('sends the configured monthly price to hosted Checkout and does not grant access on redirect', async () => {
    const fetch = vi.fn()
      .mockImplementationOnce(() => reply(monthly))
      .mockImplementationOnce(() => reply({ data: [], has_more: false }))
      .mockImplementationOnce(() => reply({ data: [], has_more: false }))
      .mockImplementationOnce(() => reply({ mode: 'subscription', currency: 'brl', adaptive_pricing: { enabled: false }, livemode: false, url: 'https://checkout.stripe.com/c/pay/test' }));
    vi.stubGlobal('fetch', fetch);
    await expect(createStripeCheckout('cus_test')).resolves.toMatch(/^https:\/\/checkout\.stripe\.com\//);
    const options = fetch.mock.calls[3][1] as RequestInit;
    const params = options.body as URLSearchParams;
    expect(params.get('mode')).toBe('subscription');
    expect(params.get('currency')).toBe('brl');
    expect(params.get('locale')).toBe('pt-BR');
    expect(params.get('adaptive_pricing[enabled]')).toBe('false');
    expect(params.get('customer')).toBe('cus_test');
    expect(params.get('line_items[0][price]')).toBe('price_catalog_test');
    expect(params.get('success_url')).toBe('https://rota.example/premium?payment=returned');
  });

  it('uses a loopback return URL only with sandbox credentials and a sandbox price', async () => {
    vi.stubEnv('ROTA_PUBLIC_URL', '');
    vi.stubEnv('ROTA_STRIPE_RETURN_URL', 'http://127.0.0.1:5187');
    const fetch = vi.fn().mockImplementationOnce(() => reply(monthly))
      .mockImplementationOnce(() => reply({ ...monthly, livemode: true }));
    vi.stubGlobal('fetch', fetch);
    await expect(stripePlan()).resolves.toMatchObject({ testMode: true });
    await expect(stripePlan()).resolves.toBeNull();
    vi.stubEnv('ROTA_STRIPE_SECRET_KEY', 'sk_live_local_fixture');
    await expect(stripePlan()).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('resumes only a session whose line items match this subscription price', async () => {
    const session = (price: string) => ({
      mode: 'subscription', currency: 'brl', adaptive_pricing: { enabled: false }, livemode: false, url: 'https://checkout.stripe.com/' + price,
      line_items: { has_more: false, data: [{ price: { id: price }, quantity: 1 }] },
    });
    const fetch = vi.fn()
      .mockImplementationOnce(() => reply(monthly))
      .mockImplementationOnce(() => reply({ data: [], has_more: false }))
      .mockImplementationOnce(() => reply({ data: [
        session('price_old'),
        { ...session('price_catalog_test'), url: 'old', adaptive_pricing: { enabled: true } },
        { ...session('price_catalog_test'), url: 'unknown', adaptive_pricing: undefined },
        { ...session('price_catalog_test'), url: 'converted', currency: 'eur' },
        session('price_catalog_test'),
      ], has_more: false }));
    vi.stubGlobal('fetch', fetch);
    await expect(createStripeCheckout('cus_test')).resolves.toBe('https://checkout.stripe.com/price_catalog_test');
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('returns an unavailable plan without calling Stripe when billing is unconfigured', async () => {
    vi.stubEnv('ROTA_STRIPE_SECRET_KEY', '');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(stripePlan()).resolves.toBeNull();
    await expect(stripeHasPremium('cus_test')).resolves.toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
});
