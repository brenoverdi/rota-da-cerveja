import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { activatePremiumTrial, getPremiumPlan, hasCatalogPremium } from '../../src/modules/users/use-cases/premium';
import { getPremiumAccount, savePremiumTrial } from '../../src/services/db/users/users.db';

vi.mock('../../src/services/db/users/users.db', () => ({ getPremiumAccount: vi.fn(), savePremiumTrial: vi.fn() }));
vi.mock('../../src/services/billing/stripe', () => ({ stripePlan: async () => null, stripeHasPremium: async () => false }));

let account: { emailVerified: boolean; premiumTrialEndsAt: Date | null; stripeCustomerId: string | null };
const startedAt = new Date('2026-12-17T10:00:00Z');

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(startedAt);
  account = { emailVerified: true, premiumTrialEndsAt: null, stripeCustomerId: null };
  vi.mocked(getPremiumAccount).mockImplementation(async () => ({ ...account }));
  vi.mocked(savePremiumTrial).mockImplementation(async (_id, endsAt) => {
    if (account.premiumTrialEndsAt || !account.emailVerified) return { count: 0 };
    account.premiumTrialEndsAt = endsAt;
    return { count: 1 };
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('Rota Premium trial', () => {
  it('grants seven days, preserves the deadline on retries and expires without Stripe', async () => {
    const [first, retry] = await Promise.all([activatePremiumTrial(3), activatePremiumTrial(3)]);
    const endsAt = first.trial.endsAt!;
    expect(endsAt.getTime() - startedAt.getTime()).toBe(7 * 86_400_000);
    expect(retry.trial.endsAt).toEqual(endsAt);
    expect(first.subscribed).toBe(false);
    expect(await hasCatalogPremium(3)).toBe(true);

    vi.setSystemTime(endsAt);
    expect(await hasCatalogPremium(3)).toBe(false);
    expect((await getPremiumPlan(3)).trial.eligible).toBe(false);
    await expect(activatePremiumTrial(3)).rejects.toMatchObject({ status: 409 });
  });

  it('requires a verified account', async () => {
    account.emailVerified = false;
    expect((await getPremiumPlan(3)).trial.eligible).toBe(false);
    await expect(activatePremiumTrial(3)).rejects.toMatchObject({ status: 403 });
    expect(savePremiumTrial).not.toHaveBeenCalled();
  });
});
