import TelegramBot from "node-telegram-bot-api";
import { userService } from "./userService";
import { globalRateLimiter, chatThrottler } from "./rateLimiter";
import { renderWelcomeMessage } from "./messageRenderer";
import { config } from "../config";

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
    console.log("🚀 Starting Session Manager...");

    // Update loop - process dirty active users
    this.updateLoopInterval = setInterval(async () => {
      await this.processUpdates();
    }, 1000); // Check every second

    // Cleanup loop - deactivate expired sessions
    this.cleanupInterval = setInterval(async () => {
      await this.cleanupExpiredSessions();
    }, config.session.cleanupIntervalMs);

    console.log("✅ Session Manager started");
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
    console.log("Session Manager stopped");
  }

  /**
   * Process updates for dirty active users
   */
  private async processUpdates() {
    try {
      // Get active user count for throttling adjustment
      const activeUsers = await userService.getActiveUsers();
      const activeCount = activeUsers.length;

      // Calculate optimal update interval based on active sessions
      const optimalInterval = this.calculateOptimalInterval(activeCount);
      chatThrottler.setMinInterval(optimalInterval);

      // Calculate how many users we can update this second
      const availableTokens = globalRateLimiter.getAvailableTokens();
      const batchSize = Math.min(
        Math.floor(availableTokens),
        Math.max(10, Math.floor(30 * 0.8)) // Use 80% of capacity, min 10
      );

      // Get dirty users that need updates
      const dirtyUsers = await userService.getDirtyActiveUsers(batchSize);

      if (dirtyUsers.length === 0) return;

      // Get global stats once
      const globalStats = await userService.getGlobalStats();
      const leaderboard = await userService.getLeaderboard();
      const leaderboardHash = userService.hashLeaderboard(leaderboard);

      let updatedCount = 0;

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
          console.log(
            `⚠️ Rate limit hit, processed ${updatedCount} updates this cycle`
          );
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

        updatedCount++;

        // Dynamic delay based on load
        const delayMs = activeCount > 1000 ? 50 : 10;
        await this.sleep(delayMs);
      }

      // Log performance metrics periodically
      if (updatedCount > 0 && Math.random() < 0.1) {
        console.log(
          `📊 Updated ${updatedCount} users | Active: ${activeCount} | Interval: ${optimalInterval}ms | Tokens: ${Math.floor(globalRateLimiter.getAvailableTokens())}`
        );
      }
    } catch (error) {
      console.error("Error in processUpdates:", error);
    }
  }

  /**
   * Calculate optimal update interval based on active users
   * Goal: Use all available 30 msg/sec without hitting limits
   */
  private calculateOptimalInterval(activeUserCount: number): number {
    // Available capacity: 30 messages per second
    const maxMessagesPerSecond = config.rateLimit.globalMessagesPerSecond;

    // Reserve 20% for bot commands and other operations
    const availableForUpdates = maxMessagesPerSecond * 0.8; // 24 msg/sec

    if (activeUserCount === 0) {
      return config.rateLimit.perChatMinIntervalMs; // 2000ms default
    }

    // Calculate: how often can we update each user?
    // If we have 24 msg/sec and 100 active users:
    // Each user can be updated every: 100 / 24 = 4.16 seconds
    const optimalInterval = Math.ceil(
      (activeUserCount / availableForUpdates) * 1000
    );

    // Clamp between min and max
    const minInterval = config.session.minUpdateIntervalMs; // 2000ms
    const maxInterval = config.session.maxUpdateIntervalMs; // 10000ms

    return Math.max(minInterval, Math.min(maxInterval, optimalInterval));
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

      const message = renderWelcomeMessage(
        user,
        globalTotal,
        leaderboard,
        true
      );

      await this.bot.editMessageText(message.text, {
        chat_id: user.chatId.toString(),
        message_id: user.messageId,
        parse_mode: "Markdown",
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
        await this.sendNewWelcomeMessage(
          user,
          globalTotal,
          leaderboard,
          leaderboardHash
        );
      } else {
        console.error(
          `Error updating message for user ${user.telegramId}:`,
          error.message
        );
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
        console.log(
          `User ${user.telegramId} already has message, skipping new message`
        );
        return;
      }

      const message = renderWelcomeMessage(
        user,
        globalTotal,
        leaderboard,
        true
      );

      const sent = await this.bot.sendMessage(
        user.chatId.toString(),
        message.text,
        {
          parse_mode: "Markdown",
          reply_markup: message.keyboard,
        }
      );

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
      console.error(
        `Error sending new message for user ${user.telegramId}:`,
        error
      );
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
        await this.deactivateUserSession(
          user,
          globalStats.totalClicks,
          leaderboard
        );
        await this.sleep(50); // Small delay
      }

      // Cleanup throttler memory
      const activeUsers = await userService.getActiveUsers();
      const activeChatIds = new Set(activeUsers.map((u) => u.chatId));
      chatThrottler.cleanup(activeChatIds);
    } catch (error) {
      console.error("Error in cleanupExpiredSessions:", error);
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

      const message = renderWelcomeMessage(
        user,
        globalTotal,
        leaderboard,
        false
      ); // inactive

      await this.bot.editMessageText(message.text, {
        chat_id: user.chatId.toString(),
        message_id: user.messageId,
        parse_mode: "Markdown",
        reply_markup: message.keyboard,
      });

      console.log(`⏸️ Deactivated session for user ${user.telegramId}`);
    } catch (error: any) {
      if (error.response?.body?.error_code !== 400) {
        console.error(
          `Error deactivating session for user ${user.telegramId}:`,
          error.message
        );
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
