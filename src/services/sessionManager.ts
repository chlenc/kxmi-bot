import TelegramBot from 'node-telegram-bot-api';
import { userService } from './userService';
import { globalRateLimiter, chatThrottler } from './rateLimiter';
import { renderWelcomeMessage } from './messageRenderer';
import { config } from '../config';

/**
 * Session Manager handles active user sessions and auto-updates
 */
export class SessionManager {
  private bot: TelegramBot;
  private updateLoopInterval: NodeJS.Timeout | null = null;
  private cleanupInterval: NodeJS.Timeout | null = null;

  constructor(bot: TelegramBot) {
    this.bot = bot;
  }

  /**
   * Start the auto-update loop
   */
  start() {
    console.log('🚀 Starting Session Manager...');

    // Update loop - process dirty active users
    this.updateLoopInterval = setInterval(async () => {
      await this.processUpdates();
    }, 1000); // Check every second

    // Cleanup loop - deactivate expired sessions
    this.cleanupInterval = setInterval(async () => {
      await this.cleanupExpiredSessions();
    }, config.session.cleanupIntervalMs);

    console.log('✅ Session Manager started');
  }

  /**
   * Stop the session manager
   */
  stop() {
    if (this.updateLoopInterval) {
      clearInterval(this.updateLoopInterval);
      this.updateLoopInterval = null;
    }
    if (this.cleanupInterval) {
      clearInterval(this.cleanupInterval);
      this.cleanupInterval = null;
    }
    console.log('Session Manager stopped');
  }

  /**
   * Process updates for dirty active users
   */
  private async processUpdates() {
    try {
      // Get active user count for throttling adjustment
      const activeUsers = await userService.getActiveUsers();
      const activeCount = activeUsers.length;

      // Adjust throttling based on load
      chatThrottler.adjustInterval(activeCount);

      // Get dirty users that need updates
      const dirtyUsers = await userService.getDirtyActiveUsers(50); // Process in batches

      if (dirtyUsers.length === 0) return;

      // Get global stats once
      const globalStats = await userService.getGlobalStats();
      const leaderboard = await userService.getLeaderboard();
      const leaderboardHash = userService.hashLeaderboard(leaderboard);

      // Process each dirty user
      for (const user of dirtyUsers) {
        // Check if user actually needs update
        if (
          !userService.needsUpdate(
            user,
            user.clicks,
            globalStats.totalClicks,
            leaderboardHash
          )
        ) {
          // Mark clean without sending update
          await userService.markUserClean(
            user.telegramId,
            user.clicks,
            globalStats.totalClicks,
            leaderboardHash
          );
          continue;
        }

        // Check rate limits
        if (!globalRateLimiter.tryConsume()) {
          // Global rate limit hit, wait for next iteration
          break;
        }

        if (!chatThrottler.canUpdate(user.chatId)) {
          // This chat was updated too recently, skip for now
          continue;
        }

        // Send update
        await this.updateUserMessage(
          user,
          globalStats.totalClicks,
          leaderboard,
          leaderboardHash
        );

        // Small delay to avoid bursts
        await this.sleep(100);
      }
    } catch (error) {
      console.error('Error in processUpdates:', error);
    }
  }

  /**
   * Update a specific user's message
   */
  private async updateUserMessage(
    user: any,
    globalTotal: bigint,
    leaderboard: Array<{ username: string | null; clicks: bigint }>,
    leaderboardHash: string
  ) {
    try {
      if (!user.messageId) return;

      const message = renderWelcomeMessage(user, globalTotal, leaderboard, true);

      await this.bot.editMessageText(message.text, {
        chat_id: user.chatId.toString(),
        message_id: user.messageId,
        parse_mode: 'Markdown',
        reply_markup: message.keyboard,
      });

      // Mark chat as updated
      chatThrottler.markUpdated(user.chatId);

      // Mark user as clean
      await userService.markUserClean(
        user.telegramId,
        user.clicks,
        globalTotal,
        leaderboardHash
      );
    } catch (error: any) {
      // Handle common errors
      if (error.response?.body?.error_code === 400) {
        // Message not modified or deleted, send new one
        await this.sendNewWelcomeMessage(user, globalTotal, leaderboard, leaderboardHash);
      } else {
        console.error(`Error updating message for user ${user.telegramId}:`, error.message);
      }
    }
  }

  /**
   * Send a new welcome message (if old one is gone)
   */
  private async sendNewWelcomeMessage(
    user: any,
    globalTotal: bigint,
    leaderboard: Array<{ username: string | null; clicks: bigint }>,
    leaderboardHash: string
  ) {
    try {
      // Only send new message if user doesn't have one yet
      if (user.messageId) {
        console.log(`User ${user.telegramId} already has message, skipping new message`);
        return;
      }

      const message = renderWelcomeMessage(user, globalTotal, leaderboard, true);

      const sent = await this.bot.sendMessage(user.chatId.toString(), message.text, {
        parse_mode: 'Markdown',
        reply_markup: message.keyboard,
      });

      // Update message ID
      await userService.updateMessageId(user.telegramId, sent.message_id);

      // Mark as clean
      await userService.markUserClean(
        user.telegramId,
        user.clicks,
        globalTotal,
        leaderboardHash
      );
    } catch (error) {
      console.error(`Error sending new message for user ${user.telegramId}:`, error);
    }
  }

  /**
   * Cleanup expired sessions
   */
  private async cleanupExpiredSessions() {
    try {
      const expiredUsers = await userService.getExpiredUsers();

      if (expiredUsers.length === 0) return;

      console.log(`🧹 Cleaning up ${expiredUsers.length} expired sessions`);

      const globalStats = await userService.getGlobalStats();
      const leaderboard = await userService.getLeaderboard();

      for (const user of expiredUsers) {
        await this.deactivateUserSession(user, globalStats.totalClicks, leaderboard);
        await this.sleep(50); // Small delay
      }

      // Cleanup throttler memory
      const activeUsers = await userService.getActiveUsers();
      const activeChatIds = new Set(activeUsers.map((u) => u.chatId));
      chatThrottler.cleanup(activeChatIds);
    } catch (error) {
      console.error('Error in cleanupExpiredSessions:', error);
    }
  }

  /**
   * Deactivate a user session (add "Refresh" button)
   */
  private async deactivateUserSession(
    user: any,
    globalTotal: bigint,
    leaderboard: Array<{ username: string | null; clicks: bigint }>
  ) {
    try {
      if (!user.messageId) return;

      const message = renderWelcomeMessage(user, globalTotal, leaderboard, false); // inactive

      await this.bot.editMessageText(message.text, {
        chat_id: user.chatId.toString(),
        message_id: user.messageId,
        parse_mode: 'Markdown',
        reply_markup: message.keyboard,
      });

      console.log(`⏸️ Deactivated session for user ${user.telegramId}`);
    } catch (error: any) {
      if (error.response?.body?.error_code !== 400) {
        console.error(`Error deactivating session for user ${user.telegramId}:`, error.message);
      }
    }
  }

  /**
   * Activate user session (called when user interacts)
   */
  async activateUser(telegramId: bigint) {
    await userService.touchUser(telegramId);
  }

  /**
   * Helper to sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

