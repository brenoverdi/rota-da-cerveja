import type { StripeWebhookEvent } from '@prisma/client';
import prisma from '../../prisma';

type StripeReceipt = Omit<StripeWebhookEvent, 'userId' | 'receivedAt'>;

export async function recordStripeWebhook(customerId: string, receipt: StripeReceipt) {
  const user = await prisma.user.findUnique({ where: { stripeCustomerId: customerId }, select: { id: true } });
  if (!user) return;
  // The provider retries and may redeliver concurrently. The database enforces one receipt per event.
  await prisma.stripeWebhookEvent.createMany({
    data: { ...receipt, userId: user.id },
    skipDuplicates: true,
  });
}

export function recentStripeWebhooks() {
  return prisma.stripeWebhookEvent.findMany({
    select: { id: true, type: true, livemode: true, status: true, cancelAtPeriodEnd: true, occurredAt: true, receivedAt: true },
    orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
    take: 10,
  });
}
