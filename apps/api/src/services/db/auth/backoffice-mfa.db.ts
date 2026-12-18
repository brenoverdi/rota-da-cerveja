import prisma from '../../prisma';

export const findFactor = (userId: number) => prisma.backofficeMfa.findUnique({ where: { userId } });

export function storePendingFactor(userId: number, secret: string, now: Date) {
  const enrollUntil = new Date(now.getTime() + 10 * 60_000);
  return prisma.$transaction(async tx => {
    await tx.backofficeMfa.createMany({
      data: { userId, secret, enrollUntil, attemptUntil: now },
      skipDuplicates: true,
    });
    const updated = await tx.backofficeMfa.updateMany({
      where: { userId, enrollUntil: { not: null } },
      data: { secret, enrollUntil },
    });
    return updated.count === 1;
  });
}

export function reserveTotpAttempt(userId: number, now: Date) {
  return prisma.$transaction(async tx => {
    // Update the shared row atomically so concurrent requests and replicas share one budget.
    await tx.backofficeMfa.updateMany({
      where: { userId, attemptUntil: { lte: now } },
      data: { attemptUntil: new Date(now.getTime() + 5 * 60_000), attempts: 0 },
    });
    const result = await tx.backofficeMfa.updateMany({
      where: { userId, attempts: { lt: 8 } },
      data: { attempts: { increment: 1 } },
    });
    return result.count === 1;
  });
}

export async function consumeTotp(userId: number, secret: string, step: number, now: Date) {
  const result = await prisma.backofficeMfa.updateMany({
    where: { userId, secret, lastStep: { lt: step }, OR: [{ enrollUntil: null }, { enrollUntil: { gt: now } }] },
    data: { lastStep: step, enrollUntil: null, attempts: 0 },
  });
  return result.count === 1;
}
