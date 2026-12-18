import prisma from '../../prisma/index';
import type { Prisma, User } from '@prisma/client';
import { codesMatch } from '../../auth/email-verification';

// ── EmailVerification ────────────────────────────────────────────────────────

const lockPendingUser = async (db: Prisma.TransactionClient, userId: number) => {
  // Serialize issuing and consuming codes per account, including requests from different API instances.
  const [user] = await db.$queryRaw<{ email: string }[]>`
    SELECT email FROM users WHERE id = ${userId} AND email_verified = false AND suspended_at IS NULL FOR UPDATE
  `;
  return user;
};

export const issueEmailVerification = (userId: number, codeHash: string) => prisma.$transaction(async db => {
  const user = await lockPendingUser(db, userId);
  if (!user) return null;
  const now = new Date();
  const recent = await db.emailVerification.findMany({
    where: { userId, createdAt: { gt: new Date(now.getTime() - 3_600_000) } },
    select: { createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 5,
  });
  if (recent.length === 5 || (recent[0] && now.getTime() - recent[0].createdAt.getTime() < 60_000)) return null;

  await db.emailVerification.updateMany({ where: { userId, usedAt: null }, data: { usedAt: now } });
  const verification = await db.emailVerification.create({
    data: { userId, codeHash, expiresAt: new Date(now.getTime() + 600_000) },
  });
  return { id: verification.id, email: user.email };
});

export const cancelEmailVerification = (id: number) =>
  prisma.emailVerification.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } });

export const consumeEmailVerification = (userId: number, codeHash: string) => prisma.$transaction(async db => {
  if (!await lockPendingUser(db, userId)) return null;
  const now = new Date();
  const verification = await db.emailVerification.findFirst({
    where: { userId, usedAt: null, expiresAt: { gt: now }, failedAttempts: { lt: 5 } },
    orderBy: { createdAt: 'desc' },
  });
  if (!verification) return null;
  if (!codesMatch(verification.codeHash, codeHash)) {
    await db.emailVerification.update({ where: { id: verification.id }, data: { failedAttempts: { increment: 1 } } });
    return null;
  }
  await db.emailVerification.update({ where: { id: verification.id }, data: { usedAt: now } });
  return db.user.update({ where: { id: userId }, data: { emailVerified: true } });
});

// ── RefreshToken ──────────────────────────────────────────────────────────────

export const createRefreshToken = async (userId: number, tokenHash: string, expiresAt: Date) =>
  prisma.refreshToken.create({ data: { userId, tokenHash, expiresAt } });

export const findActiveRefreshToken = async (tokenHash: string) =>
  prisma.refreshToken.findFirst({
    where: { tokenHash, revokedAt: null, expiresAt: { gt: new Date() } },
  });

export const revokeRefreshToken = async (id: number) =>
  prisma.refreshToken.update({ where: { id }, data: { revokedAt: new Date() } });

export const revokeAllUserRefreshTokens = async (userId: number) =>
  prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

// ── User helpers used in auth flows ──────────────────────────────────────────

export const findUserById = async (id: number): Promise<User | null> =>
  prisma.user.findUnique({ where: { id } });

export const findSessionAccount = (id: number) =>
  prisma.user.findUnique({ where: { id }, select: { authVersion: true, suspendedAt: true } });

export const findUserByEmail = async (email: string): Promise<User | null> =>
  prisma.user.findUnique({ where: { email } });

export const findUserByGoogleId = async (googleId: string): Promise<User | null> =>
  prisma.user.findUnique({ where: { googleId } });

export const createUser = async (data: {
  username: string;
  email: string;
  password?: string | null;
  googleId?: string | null;
  emailVerified?: boolean;
  dateOfBirth?: Date | null;
  gender?: string | null;
  country?: string | null;
  bio?: string | null;
  favoriteStyles?: string[];
}): Promise<User> => prisma.user.create({ data });

export const updateUserGoogleId = (userId: number, googleId: string) =>
  prisma.user.updateMany({ where: { id: userId, googleId: null, emailVerified: true, suspendedAt: null }, data: { googleId } });
