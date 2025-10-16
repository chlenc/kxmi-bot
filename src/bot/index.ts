import TelegramBot from "node-telegram-bot-api";
import { config } from "../config";
import { userService } from "../services/userService";
import { SessionManager } from "../services/sessionManager";
import { renderWelcomeMessage } from "../services/messageRenderer";

// State management for username changes
const userStates = new Map<
  bigint,
  {
    state: string;
    data?: any;
    formMessageId?: number;
    inviteMessageId?: number;
    errorMessageId?: number;
  }
>();

export class Bot {
  private bot: TelegramBot;
  private sessionManager: SessionManager;

  constructor() {
    this.bot = new TelegramBot(config.telegram.botToken, { polling: true });
    this.sessionManager = new SessionManager(this.bot);
    this.setupHandlers();
  }

  private setupHandlers() {
    // Command: /start
    this.bot.onText(/\/start/, async (msg) => {
      await this.handleStart(msg);
    });

    // Command: /changename
    this.bot.onText(/\/changename/, async (msg) => {
      await this.handleChangeName(msg);
    });

    // Callback queries (inline buttons)
    this.bot.on("callback_query", async (query) => {
      console.log("🔘 Callback query received:", {
        from: query.from.id,
        data: query.data,
      });
      await this.handleCallbackQuery(query);
    });

    // Regular messages (for username input)
    this.bot.on("message", async (msg) => {
      console.log("📨 Message received:", {
        from: msg.from?.id,
        text: msg.text,
        chatId: msg.chat.id,
      });

      if (msg.text?.startsWith("/")) return; // Ignore commands

      const telegramId = BigInt(msg.from?.id || 0);
      const state = userStates.get(telegramId);

      if (state?.state === "awaiting_username") {
        await this.handleUsernameInput(msg);
      } else if (state?.state === "awaiting_new_username") {
        await this.handleNewUsernameInput(msg);
      }
    });

    // Web App Data (from Mini App)
    this.bot.on("web_app_data", async (msg) => {
      await this.handleWebAppData(msg);
    });

    // Error handling
    this.bot.on("polling_error", (error) => {
      console.error("Polling error:", error);
    });
  }

  /**
   * Handle /start command
   */
  private async handleStart(msg: TelegramBot.Message) {
    console.log("🎯 /start command received from user:", msg.from?.id);
    const telegramId = BigInt(msg.from?.id || 0);
    const chatId = BigInt(msg.chat.id);

    try {
      // Check if user exists
      let user = await userService.getOrCreateUser(telegramId, chatId);

      if (!user.username) {
        // New user - ask for username
        userStates.set(telegramId, { state: "awaiting_username" });

        const inviteMsg = await this.bot.sendMessage(
          chatId.toString(),
          `👋 *Welcome to the Clicker Game!*\n\nPlease enter a username to get started:`,
          { parse_mode: "Markdown" }
        );

        // Store invite message ID for later deletion
        userStates.set(telegramId, {
          state: "awaiting_username",
          inviteMessageId: inviteMsg.message_id,
        });
      } else {
        // Existing user - delete old message and send new one
        await this.deleteOldMessage(telegramId, chatId);

        // Activate session
        await this.sessionManager.activateUser(telegramId);

        // Send new welcome message
        await this.showWelcomeMessage(telegramId, chatId, true);
      }
    } catch (error) {
      console.error("Error in handleStart:", error);
      await this.bot.sendMessage(
        chatId.toString(),
        "❌ An error occurred. Please try again."
      );
    }
  }

  /**
   * Handle username input (first time)
   */
  private async handleUsernameInput(msg: TelegramBot.Message) {
    const telegramId = BigInt(msg.from?.id || 0);
    const chatId = BigInt(msg.chat.id);
    const username = msg.text?.trim();

    // Delete user's message with username
    try {
      await this.bot.deleteMessage(chatId.toString(), msg.message_id);
    } catch (error) {
      // Ignore if can't delete
    }

    // Delete invite message and error messages if exist
    const state = userStates.get(telegramId);
    if (state?.inviteMessageId) {
      try {
        await this.bot.deleteMessage(chatId.toString(), state.inviteMessageId);
      } catch (error) {
        // Ignore if can't delete
      }
    }
    if (state?.errorMessageId) {
      try {
        await this.bot.deleteMessage(chatId.toString(), state.errorMessageId);
      } catch (error) {
        // Ignore if can't delete
      }
    }

    if (!username || username.length < 3 || username.length > 20) {
      const validationErrorMsg = await this.bot.sendMessage(
        chatId.toString(),
        "❌ Username must be between 3 and 20 characters. Please try again:"
      );

      // Store validation error message ID for later deletion
      userStates.set(telegramId, {
        state: "awaiting_username",
        errorMessageId: validationErrorMsg.message_id,
      });
      return;
    }

    try {
      await userService.updateUsername(telegramId, username);
      userStates.delete(telegramId);

      await this.bot.sendMessage(
        chatId.toString(),
        `✅ Username set to: *${username}*`,
        {
          parse_mode: "Markdown",
        }
      );

      // Show welcome message
      await this.showWelcomeMessage(telegramId, chatId, true);
    } catch (error: any) {
      if (error.message.includes("already taken")) {
        const errorMsg = await this.bot.sendMessage(
          chatId.toString(),
          "❌ This username is already taken. Please choose another:"
        );

        // Store error message ID for later deletion
        userStates.set(telegramId, {
          state: "awaiting_username",
          errorMessageId: errorMsg.message_id,
        });
      } else {
        console.error("Error setting username:", error);
        const errorMsg = await this.bot.sendMessage(
          chatId.toString(),
          "❌ An error occurred. Please try again."
        );

        // Store error message ID for later deletion
        userStates.set(telegramId, {
          state: "awaiting_username",
          errorMessageId: errorMsg.message_id,
        });
      }
    }
  }

  /**
   * Handle /changename command
   */
  private async handleChangeName(msg: TelegramBot.Message) {
    const telegramId = BigInt(msg.from?.id || 0);
    const chatId = BigInt(msg.chat.id);

    // Delete old welcome message
    await this.deleteOldMessage(telegramId, chatId);

    userStates.set(telegramId, { state: "awaiting_new_username" });

    const formMsg = await this.bot.sendMessage(
      chatId.toString(),
      "📝 *Change Username*\n\nPlease enter your new username:",
      { parse_mode: "Markdown" }
    );

    // Store form message ID for later deletion
    userStates.set(telegramId, {
      state: "awaiting_new_username",
      formMessageId: formMsg.message_id,
    });
  }

  /**
   * Handle new username input
   */
  private async handleNewUsernameInput(msg: TelegramBot.Message) {
    const telegramId = BigInt(msg.from?.id || 0);
    const chatId = BigInt(msg.chat.id);
    const username = msg.text?.trim();

    // Delete user's message with new username
    try {
      await this.bot.deleteMessage(chatId.toString(), msg.message_id);
    } catch (error) {
      // Ignore if can't delete
    }

    // Delete form message if exists
    const state = userStates.get(telegramId);
    if (state?.formMessageId) {
      try {
        await this.bot.deleteMessage(chatId.toString(), state.formMessageId);
      } catch (error) {
        // Ignore if can't delete
      }
    }

    if (!username || username.length < 3 || username.length > 20) {
      await this.bot.sendMessage(
        chatId.toString(),
        "❌ Username must be between 3 and 20 characters. Please try again:"
      );
      return;
    }

    try {
      await userService.updateUsername(telegramId, username);
      userStates.delete(telegramId);

      // Send confirmation message
      await this.bot.sendMessage(
        chatId.toString(),
        `✅ Username changed to: *${username}*`,
        {
          parse_mode: "Markdown",
        }
      );

      // Delete old welcome message and send new one
      await this.deleteOldMessage(telegramId, chatId);

      // Activate session and mark dirty
      await this.sessionManager.activateUser(telegramId);

      // Send new welcome message with updated username
      await this.showWelcomeMessage(telegramId, chatId, true);
    } catch (error: any) {
      if (error.message.includes("already taken")) {
        await this.bot.sendMessage(
          chatId.toString(),
          "❌ This username is already taken. Please choose another:"
        );
      } else {
        console.error("Error changing username:", error);
        await this.bot.sendMessage(
          chatId.toString(),
          "❌ An error occurred. Please try again."
        );
      }
    }
  }

  /**
   * Handle callback queries (inline buttons)
   */
  private async handleCallbackQuery(query: TelegramBot.CallbackQuery) {
    const telegramId = BigInt(query.from.id);
    const chatId = BigInt(query.message?.chat.id || 0);
    const data = query.data;

    try {
      if (data === "refresh") {
        // Reactivate session
        await this.sessionManager.activateUser(telegramId);
        await this.bot.answerCallbackQuery(query.id, {
          text: "✅ Session reactivated!",
        });
      } else if (data === "change_name") {
        // Start change name flow
        await this.deleteOldMessage(telegramId, chatId);

        userStates.set(telegramId, { state: "awaiting_new_username" });

        const formMsg = await this.bot.sendMessage(
          chatId.toString(),
          "📝 *Change Username*\n\nPlease enter your new username:",
          { parse_mode: "Markdown" }
        );

        // Store form message ID for later deletion
        userStates.set(telegramId, {
          state: "awaiting_new_username",
          formMessageId: formMsg.message_id,
        });

        await this.bot.answerCallbackQuery(query.id);
      }
    } catch (error) {
      console.error("Error in handleCallbackQuery:", error);
      await this.bot.answerCallbackQuery(query.id, {
        text: "❌ An error occurred",
      });
    }
  }

  /**
   * Handle Web App Data (clicks from Mini App)
   */
  private async handleWebAppData(msg: TelegramBot.Message) {
    const telegramId = BigInt(msg.from?.id || 0);

    try {
      const data = JSON.parse(msg.web_app_data?.data || "{}");
      const clicks = data.clicks || 1;

      // Increment clicks
      await userService.incrementClicks(telegramId, clicks);

      // Activate session
      await this.sessionManager.activateUser(telegramId);

      console.log(`User ${telegramId} clicked ${clicks} times`);
    } catch (error) {
      console.error("Error in handleWebAppData:", error);
    }
  }

  /**
   * Delete old welcome message
   */
  private async deleteOldMessage(telegramId: bigint, chatId: bigint) {
    try {
      const user = await userService.getOrCreateUser(telegramId, chatId);

      if (user.messageId) {
        console.log(
          `🗑️ Deleting old message ${user.messageId} for user ${telegramId}`
        );

        await this.bot.deleteMessage(chatId.toString(), user.messageId);

        // Clear message ID from database
        await userService.updateMessageId(telegramId, null);
      }
    } catch (error: any) {
      // Message might already be deleted or inaccessible - that's ok
      console.log(
        `Could not delete message for user ${telegramId}:`,
        error.message
      );
    }
  }

  /**
   * Show welcome message to user
   */
  private async showWelcomeMessage(
    telegramId: bigint,
    chatId: bigint,
    forceNew: boolean = false
  ) {
    try {
      // Get user data
      const user = await userService.getOrCreateUser(telegramId, chatId);

      // Check if user already has a message (unless forced to send new)
      if (user.messageId && !forceNew) {
        console.log(
          `User ${telegramId} already has message ${user.messageId}, skipping new message`
        );
        // Just activate session
        await this.sessionManager.activateUser(telegramId);
        return;
      }

      // Get global stats
      const globalStats = await userService.getGlobalStats();
      const leaderboard = await userService.getLeaderboard();

      // Render message
      const message = renderWelcomeMessage(
        user,
        globalStats.totalClicks,
        leaderboard,
        true
      );

      // Send message
      const sent = await this.bot.sendMessage(chatId.toString(), message.text, {
        parse_mode: "Markdown",
        reply_markup: message.keyboard,
      });

      // Save message ID
      await userService.updateMessageId(telegramId, sent.message_id);

      // Activate session
      await this.sessionManager.activateUser(telegramId);
    } catch (error) {
      console.error("Error showing welcome message:", error);
    }
  }

  /**
   * Start the bot
   */
  async start() {
    console.log("🤖 Bot started!");
    this.sessionManager.start();
  }

  /**
   * Stop the bot
   */
  async stop() {
    this.sessionManager.stop();
    await this.bot.stopPolling();
    console.log("🛑 Bot stopped");
  }

  getBot() {
    return this.bot;
  }
}
