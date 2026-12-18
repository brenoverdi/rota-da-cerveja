import { AppError } from '../../../middlewares/error.middleware';
import { createStripeCheckout, createStripeCustomer, createStripePortal, stripeHasPremium, stripePlan } from '../../../services/billing/stripe';
import { getPremiumAccount, getStripeCustomer, savePremiumTrial, saveStripeCustomer } from '../../../services/db/users/users.db';

const trialDays = 7;
const trialDuration = trialDays * 86_400_000;
const trialActive = (endsAt?: Date | null) => Boolean(endsAt && endsAt.getTime() > Date.now());

export async function hasCatalogPremium(userId?: number) {
  const account = userId ? await getPremiumAccount(userId) : null;
  if (!account?.emailVerified) return false;
  if (trialActive(account.premiumTrialEndsAt)) return true;
  return account.stripeCustomerId ? stripeHasPremium(account.stripeCustomerId) : false;
}

export async function getPremiumPlan(userId?: number) {
  const account = userId ? await getPremiumAccount(userId) : null;
  const endsAt = account?.premiumTrialEndsAt ?? null;
  const inTrial = Boolean(account?.emailVerified) && trialActive(endsAt);
  const customerId = account?.emailVerified ? account.stripeCustomerId : null;
  const [offer, subscribed] = await Promise.all([
    stripePlan().catch(() => null),
    customerId ? stripeHasPremium(customerId) : false,
  ]);
  return {
    offer, active: inTrial || subscribed, subscribed, canManage: Boolean(customerId),
    trial: { days: trialDays, active: inTrial, used: Boolean(endsAt), endsAt, eligible: Boolean(account?.emailVerified && !endsAt && !subscribed) },
  };
}

export async function activatePremiumTrial(userId: number) {
  const account = await getPremiumAccount(userId);
  if (!account?.emailVerified) throw new AppError(403, 'Confirme seu e-mail para iniciar o teste.');
  if (trialActive(account.premiumTrialEndsAt)) return getPremiumPlan(userId);
  if (account.premiumTrialEndsAt) throw new AppError(409, 'Esta conta já usou os sete dias de teste.');
  if (account.stripeCustomerId && await stripeHasPremium(account.stripeCustomerId)) {
    throw new AppError(409, 'Sua conta já tem assinatura ativa.');
  }
  // The conditional update gives concurrent clicks the same trial instead of extending its deadline.
  await savePremiumTrial(userId, new Date(Date.now() + trialDuration));
  return getPremiumPlan(userId);
}

export async function startPremiumCheckout(userId: number) {
  if (!await stripePlan()) throw new AppError(503, 'A assinatura ainda não está disponível.');
  const user = await getPremiumAccount(userId);
  if (!user?.emailVerified) throw new AppError(403, 'Confirme seu e-mail antes de assinar.');
  let customerId = user.stripeCustomerId;
  if (!customerId) {
    const created = await createStripeCustomer(userId);
    await saveStripeCustomer(userId, created);
    customerId = (await getStripeCustomer(userId))?.stripeCustomerId ?? null;
  }
  if (!customerId) throw new AppError(503, 'Não foi possível vincular a conta ao checkout.');
  return createStripeCheckout(customerId);
}

export async function openPremiumPortal(userId: number) {
  const customerId = (await getStripeCustomer(userId))?.stripeCustomerId;
  if (!customerId) throw new AppError(404, 'A conta ainda não tem cadastro de cobrança.');
  return createStripePortal(customerId);
}
