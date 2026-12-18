import type { Prisma } from '@prisma/client';
import { AppError } from '../../../middlewares/error.middleware';
import prisma from '../../../services/prisma';
import type { BackofficeAccountAccess, BackofficeUserFilters } from '../models/backoffice.model';
import { isBackofficeAdministrator } from './backoffice';

export async function backofficeUsers(filters: BackofficeUserFilters) {
  const where: Prisma.UserWhereInput = {};
  if (filters.q) {
    where.OR = [
      { email: { contains: filters.q, mode: 'insensitive' } },
      { username: { contains: filters.q, mode: 'insensitive' } },
    ];
  }
  if (filters.mode !== 'all') where.suspendedAt = filters.mode === 'active' ? null : { not: null };
  const pageSize = 25;
  const total = await prisma.user.count({ where });
  const page = Math.min(filters.page, Math.max(1, Math.ceil(total / pageSize)));
  const users = await prisma.user.findMany({
    where, skip: (page - 1) * pageSize, take: pageSize, orderBy: { id: 'desc' },
    select: { id: true, username: true, email: true, emailVerified: true, suspendedAt: true,
      createdAt: true, premiumTrialEndsAt: true, stripeCustomerId: true },
  });
  return { page, pageSize, total, users: users.map(({ stripeCustomerId, ...user }) => ({
    ...user, billingLinked: Boolean(stripeCustomerId), administrator: isBackofficeAdministrator(user.email),
  })) };
}

export async function setBackofficeAccountAccess(userId: number, input: BackofficeAccountAccess, actorId: number) {
  return prisma.$transaction(async tx => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) throw new AppError(404, 'Conta não encontrada.');
    if (userId === actorId || isBackofficeAdministrator(user.email)) {
      throw new AppError(409, 'Contas da administração são gerenciadas pela configuração do servidor.');
    }
    const now = new Date();
    const update = await tx.user.updateMany({
      where: { id: userId, suspendedAt: input.suspended ? null : { not: null } },
      data: input.suspended ? { suspendedAt: now, authVersion: { increment: 1 } } : { suspendedAt: null },
    });
    if (!update.count) return { changed: false };
    if (input.suspended) {
      await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: now } });
    }
    await tx.backofficeChangeEvent.create({ data: {
      area: 'account', targetId: String(userId), action: input.suspended ? 'suspend' : 'reactivate',
      reason: input.reason, actorId,
    } });
    return { changed: true };
  });
}
