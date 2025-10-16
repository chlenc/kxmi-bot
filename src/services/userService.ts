import { prisma } from '../db';
import crypto from 'crypto';
import { config } from '../config';

export class UserService {
  /**
   * Get or create user by telegram ID
   */
  async getOrCreateUser(telegramId: bigint, chatId: bigint, username?: string) {
    let user = await prisma.user.findUnique({
      where: { telegramId },
    });

    if (!user) {
      // Capitalize first letter for display if username provided
      const displayUsername = username 
        ? username.charAt(0).toUpperCase() + username.slice(1).toLowerCase()
        : undefined;

      user = await prisma.user.create({
        data: {
          telegramId,
          chatId,
          username: displayUsername,
          clicks: 0n,
        },
      });
    }

    return user;
  }

  /**
   * Update username and mark user as dirty
   */
  async updateUsername(telegramId: bigint, username: string) {
    // Normalize username: lowercase for uniqueness check, but store original
    const normalizedUsername = username.toLowerCase();
    
    // Check if username already exists for another user (case-insensitive)
    const existing = await prisma.user.findFirst({
      where: {
        username: {
          mode: 'insensitive',
          equals: normalizedUsername,
        },
        telegramId: { not: telegramId },
      },
    });

    if (existing) {
      throw new Error('Username already taken');
    }

    // Capitalize first letter for display
    const displayUsername = username.charAt(0).toUpperCase() + username.slice(1).toLowerCase();

    const user = await prisma.user.update({
      where: { telegramId },
      data: {
        username: displayUsername,
        isDirty: true,
      },
    });

    // Mark ALL active users as dirty so they see the updated leaderboard
    const now = new Date();
    await prisma.user.updateMany({
      where: {
        activeUntil: { gte: now },
        messageId: { not: null },
      },
      data: {
        isDirty: true,
      },
    });

    return user;
  }

  /**
   * Increment user clicks and mark as dirty
   */
  async incrementClicks(telegramId: bigint, amount: number = 1) {
    const user = await prisma.user.update({
      where: { telegramId },
      data: {
        clicks: { increment: BigInt(amount) },
        isDirty: true,
      },
    });

    // Mark ALL active users as dirty so they see the updated global total
    const now = new Date();
    await prisma.user.updateMany({
      where: {
        activeUntil: { gte: now },
        messageId: { not: null },
      },
      data: {
        isDirty: true,
      },
    });

    return user;
  }

  /**
   * Mark user as active (touch their session)
   */
  async touchUser(telegramId: bigint) {
    const now = new Date();
    const activeUntil = new Date(now.getTime() + config.session.activeDurationMs);

    return await prisma.user.update({
      where: { telegramId },
      data: {
        lastSeen: now,
        activeUntil,
        isDirty: true,
      },
    });
  }

  /**
   * Update message ID for user
   */
  async updateMessageId(telegramId: bigint, messageId: number) {
    return await prisma.user.update({
      where: { telegramId },
      data: { messageId },
    });
  }

  /**
   * Get active users (those whose activeUntil hasn't expired)
   */
  async getActiveUsers() {
    const now = new Date();
    return await prisma.user.findMany({
      where: {
        activeUntil: { gte: now },
      },
      orderBy: { lastSeen: 'desc' },
    });
  }

  /**
   * Get dirty active users (need update)
   */
  async getDirtyActiveUsers(limit: number = 100) {
    const now = new Date();
    return await prisma.user.findMany({
      where: {
        isDirty: true,
        activeUntil: { gte: now },
        messageId: { not: null },
      },
      orderBy: { lastSeen: 'desc' },
      take: limit,
    });
  }

  /**
   * Get global stats
   */
  async getGlobalStats() {
    const result = await prisma.user.aggregate({
      _sum: { clicks: true },
      _count: true,
    });

    return {
      totalClicks: result._sum.clicks || 0n,
      totalUsers: result._count,
    };
  }

  /**
   * Get top 20 users for leaderboard
   */
  async getLeaderboard(limit: number = 20) {
    return await prisma.user.findMany({
      where: {
        clicks: { gt: 0 },
        username: { not: null },
      },
      orderBy: { clicks: 'desc' },
      take: limit,
      select: {
        username: true,
        clicks: true,
      },
    });
  }

  /**
   * Calculate hash of leaderboard for change detection
   */
  hashLeaderboard(leaderboard: Array<{ username: string | null; clicks: bigint }>) {
    const data = leaderboard.map((u) => `${u.username}:${u.clicks}`).join('|');
    return crypto.createHash('md5').update(data).digest('hex');
  }

  /**
   * Mark user as clean (after successful update)
   */
  async markUserClean(
    telegramId: bigint,
    clicks: bigint,
    globalTotal: bigint,
    leaderboardHash: string
  ) {
    return await prisma.user.update({
      where: { telegramId },
      data: {
        isDirty: false,
        lastRenderedClicks: clicks,
        lastRenderedGlobalTotal: globalTotal,
        lastRenderedLeaderboardHash: leaderboardHash,
      },
    });
  }

  /**
   * Check if user needs update based on cached values
   */
  needsUpdate(
    user: any,
    currentClicks: bigint,
    globalTotal: bigint,
    leaderboardHash: string
  ): boolean {
    if (user.isDirty) return true;
    if (user.lastRenderedClicks !== currentClicks) return true;
    if (user.lastRenderedGlobalTotal !== globalTotal) return true;
    if (user.lastRenderedLeaderboardHash !== leaderboardHash) return true;
    return false;
  }

  /**
   * Get users whose sessions expired (for cleanup)
   */
  async getExpiredUsers() {
    const now = new Date();
    return await prisma.user.findMany({
      where: {
        activeUntil: { lt: now },
        messageId: { not: null },
      },
    });
  }
}

export const userService = new UserService();

